import { createServiceClient } from "@/lib/supabase/service";
import { getAccessToken, createCalendarEvent } from "@/lib/google-calendar";
import { fallbackMeetingLink } from "@/lib/video-link";
import { notifyAppointmentConfirmed } from "@/lib/notifications/instant";
import { dispatch, emailOf } from "@/lib/notifications/engine";
import { googleCalendarReconnectNeeded } from "@/lib/notifications/emailTemplates";

// Lógica de "confirmar la cita y crear el evento real" — antes vivía solo
// dentro de confirmAppointment (dashboard/citas/actions.ts), disparada a
// mano por el terapeuta para CUALQUIER cita pendiente. A petición de
// Gustavo (2026-09-21): un pago con tarjeta YA ES la confirmación — pedirle
// al terapeuta un clic aparte para algo que el paciente ya pagó le quita
// eficiencia al proceso sin ninguna razón real (mismo principio que ya
// aplicamos antes con la disponibilidad de Google Calendar: cero fricción
// humana donde el sistema ya tiene toda la información para decidir solo).
//
// Por eso esto se separó a un módulo aparte, sin "use server" ni
// requireTherapist(): lo llaman dos caminos distintos —
// confirmAppointment (clic manual del terapeuta, solo para citas en
// efectivo) y el webhook de Stripe Connect (checkout.session.completed,
// automático en cuanto se cobra con tarjeta) — y el webhook no tiene ningún
// usuario autenticado de por medio, así que esto corre siempre con el
// cliente de servicio.
//
// `recover: true` (solo lo usa el admin, ver dashboard/admin/recover-appointment.ts) permite
// repetir el proceso en una cita que ya quedó "confirmada" pero sin evento de Google (por ejemplo,
// cuando se corrigió a mano en la base de datos): crea el evento con Meet y manda los avisos de
// confirmación normales a ambos. Nunca se aplica a una cita que ya tiene evento.
export async function confirmAppointmentAndCreateEvent(appointmentId: string, opts?: { recover?: boolean }): Promise<boolean> {
  const supabase = createServiceClient();
  const recover = opts?.recover === true;

  const { data: appointment } = await supabase
    .from("appointments")
    .select("id, therapist_id, patient_id, scheduled_at, duration_min, status, modality, google_calendar_event_id")
    .eq("id", appointmentId)
    .maybeSingle();

  if (!appointment) return false;
  const allowed = recover ? ["pending_payment", "confirmed"] : ["pending_payment"];
  if (!allowed.includes(appointment.status as string)) return false;
  if (recover && appointment.google_calendar_event_id) return false;

  const modality: "online" | "presencial" = appointment.modality === "presencial" ? "presencial" : "online";

  const { data: therapist } = await supabase
    .from("therapists")
    .select("display_name, address, google_calendar_connected")
    .eq("id", appointment.therapist_id)
    .maybeSingle();

  // Solo se lleva la dirección si la cita es presencial.
  const address = modality === "presencial" ? therapist?.address ?? null : null;

  const { data: refreshToken } = await supabase.rpc("get_google_refresh_token", {
    p_user_id: appointment.therapist_id,
  });

  const { data: therapistAuth } = await supabase.auth.admin.getUserById(appointment.therapist_id);
  const { data: patientAuth } = await supabase.auth.admin.getUserById(appointment.patient_id);
  const therapistEmail = therapistAuth?.user?.email;
  const patientEmail = patientAuth?.user?.email;

  if (!therapistEmail || !patientEmail) return false;

  const { data: patientProfile } = await supabase
    .from("profiles")
    .select("full_name")
    .eq("id", appointment.patient_id)
    .maybeSingle();

  const startIso = new Date(appointment.scheduled_at).toISOString();
  const endIso = new Date(
    new Date(appointment.scheduled_at).getTime() + appointment.duration_min * 60 * 1000
  ).toISOString();

  const therapistName = therapist?.display_name ?? "tu terapeuta";
  const patientName = patientProfile?.full_name ?? "tu paciente";

  let eventId: string | null = null;
  let meetingLink: string | null = null;
  const modalityLabel = modality === "online" ? "en línea" : "presencial";

  if (refreshToken) {
    try {
      const accessToken = await getAccessToken(refreshToken);
      const created = await createCalendarEvent({
        accessToken,
        summary: `Sesión Lemy (${modalityLabel}) — ${therapistName} y ${patientName}`,
        description:
          modality === "online"
            ? "Sesión en línea agendada a través de Lemy."
            : "Sesión presencial agendada a través de Lemy.",
        startIso,
        endIso,
        therapistEmail,
        patientEmail,
        modality,
        location: modality === "presencial" ? address : null,
      });
      eventId = created.eventId;
      meetingLink = created.meetingLink;
    } catch (err) {
      console.error("Error creando evento en Google Calendar, se usa la sala de respaldo:", err);
      await supabase.from("therapists").update({ google_calendar_connected: false }).eq("id", appointment.therapist_id);

      // Solo se avisa en la transición true → false (cuando de verdad se
      // acaba de romper), no en cada cita nueva mientras siga rota — si ya
      // estaba desconectada (false) o nunca se conectó (null), no hay nada
      // nuevo que avisar. A petición de Gustavo (2026-09-27): antes esto
      // solo se reflejaba en silencio en la base de datos.
      if (therapist?.google_calendar_connected === true) {
        try {
          const therapistEmailForNotice = await emailOf(supabase, appointment.therapist_id);
          const { subject, html } = googleCalendarReconnectNeeded({ name: therapistName });
          await dispatch({
            supabase,
            type: "google_calendar_reconnect_needed",
            relatedId: `${appointment.therapist_id}-${new Date().toISOString().slice(0, 7)}`,
            recipientId: appointment.therapist_id,
            email: therapistEmailForNotice,
            phone: null,
            subject,
            html,
            emailOnly: true,
          });
        } catch (notifyErr) {
          console.error("Error mandando aviso de reconexión de Google Calendar:", notifyErr);
        }
      }
    }
  }

  // La sala de respaldo (Jitsi) solo aplica a sesiones en línea.
  if (modality === "online" && !meetingLink) {
    meetingLink = fallbackMeetingLink(appointmentId);
  }

  const { error } = await supabase
    .from("appointments")
    .update({
      status: "confirmed",
      google_calendar_event_id: eventId,
      meeting_link: meetingLink,
      location_address: address,
      therapist_confirmation_expires_at: null,
    })
    .eq("id", appointmentId)
    .in("status", allowed);

  if (error) return false;

  await notifyAppointmentConfirmed({
    appointmentId,
    therapistId: appointment.therapist_id,
    patientId: appointment.patient_id,
    scheduledAtIso: appointment.scheduled_at,
    durationMin: appointment.duration_min,
    modality,
    meetingLink,
    address,
  });

  return true;
}
