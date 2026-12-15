"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { getAccessToken, updateCalendarEvent } from "@/lib/google-calendar";
import { confirmAppointmentAndCreateEvent } from "@/lib/appointment-confirm";
import { cancelAppointmentAsParticipant } from "@/lib/appointments";
import { maybeAutoRefundOnCancel } from "@/lib/auto-refund";
import { GRACE_DAYS } from "@/lib/subscription-grace";
import {
  notifyAppointmentCancelled,
  notifyAppointmentRescheduled,
  notifyAppointmentProposed,
  notifyAppointmentNoShow,
} from "@/lib/notifications/instant";

async function requireTherapist() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (profile?.role !== "therapist") redirect("/dashboard");

  return { supabase, user };
}

// El terapeuta confirma una cita EN EFECTIVO — a petición de Gustavo
// (2026-09-21), este botón manual ya solo aplica a ese caso: una cita
// pagada con tarjeta se confirma sola en cuanto Stripe avisa que se cobró
// (ver confirmAppointmentAndCreateEvent en lib/appointment-confirm.ts,
// disparado desde el webhook de Stripe Connect) — pedirle al terapeuta un
// clic aparte para algo que el paciente ya pagó no tiene ningún propósito
// real. La creación del evento de Google Calendar / sala de respaldo Jitsi
// vive ahora en esa función compartida, no aquí.
export async function confirmAppointment(formData: FormData) {
  const { supabase, user } = await requireTherapist();
  const appointmentId = String(formData.get("appointment_id") || "");
  if (!appointmentId) redirect("/dashboard?tab=citas&citas_error=1");

  const { data: appointment } = await supabase
    .from("appointments")
    .select("id, status, payment_status")
    .eq("id", appointmentId)
    .eq("therapist_id", user.id)
    .maybeSingle();

  if (!appointment || appointment.status !== "pending_payment" || appointment.payment_status !== "efectivo") {
    redirect("/dashboard?tab=citas&citas_error=1");
  }

  const ok = await confirmAppointmentAndCreateEvent(appointmentId);

  revalidatePath("/dashboard");
  redirect(ok ? "/dashboard?tab=citas&citas_confirmado=1" : "/dashboard?tab=citas&citas_error=1");
}

// El terapeuta cancela una cita propia (pendiente o ya confirmada). No borra
// el evento de Calendar automáticamente todavía — eso queda para cuando
// conectemos las notificaciones, por ahora solo se refleja en Lemy.
export async function cancelAppointmentTherapist(formData: FormData) {
  const { supabase, user } = await requireTherapist();
  const appointmentId = String(formData.get("appointment_id") || "");
  const reason = String(formData.get("reason") || "").trim() || null;

  const result = await cancelAppointmentAsParticipant(
    supabase,
    user.id,
    appointmentId,
    "therapist",
    reason
  );

  if (result.ok && result.appointment) {
    await notifyAppointmentCancelled({
      appointmentId,
      cancelledBy: "therapist",
      therapistId: result.appointment.therapist_id,
      patientId: result.appointment.patient_id,
      scheduledAtIso: result.appointment.scheduled_at,
    });
    // Si estaba pagada con tarjeta y aplica la política de Lemy, se reembolsa
    // completo y de forma automática (cancela el terapeuta).
    await maybeAutoRefundOnCancel({ appointmentId, cancelledBy: "therapist" });
  }

  revalidatePath("/dashboard");
  redirect(result.ok ? "/dashboard?tab=citas&citas_cancelado=1" : "/dashboard?tab=citas&citas_error=1");
}

// Marca una cita ya confirmada y pasada como "no asistió" — el terapeuta la
// dispara a mano desde la ficha del paciente, con confirmación previa en el
// cliente (ver MarkNoShowForm). El .eq("status", "confirmed") en el update
// evita que se pueda re-marcar una cita cancelada o ya marcada por otra vía
// (ej. doble click, formulario reenviado). Este conteo alimenta el aviso de
// "paciente con inasistencias recurrentes" que ve el terapeuta al revisar
// solicitudes pendientes (ver noShowCounts en therapist-citas-tab.tsx).
export async function markNoShowTherapist(formData: FormData) {
  const { supabase, user } = await requireTherapist();
  const appointmentId = String(formData.get("appointment_id") || "");
  const patientId = String(formData.get("patient_id") || "");
  if (!appointmentId) return;

  const { data: updated } = await supabase
    .from("appointments")
    .update({ status: "no_show" })
    .eq("id", appointmentId)
    .eq("therapist_id", user.id)
    .eq("status", "confirmed")
    .select("id, patient_id, scheduled_at")
    .maybeSingle();

  // Solo se avisa si el update de verdad aplicó (el .eq("status",
  // "confirmed") pudo no matchear nada — doble clic, ya cancelada, etc.).
  if (updated) {
    await notifyAppointmentNoShow({
      appointmentId: updated.id,
      therapistId: user.id,
      patientId: updated.patient_id,
      scheduledAtIso: updated.scheduled_at,
    });
  }

  revalidatePath("/dashboard");
  if (patientId) revalidatePath(`/dashboard/pacientes/${patientId}`);
}

// Marca una cita confirmada y ya pasada como "sí se llevó a cabo" — una de
// las 3 opciones del pop-up de confirmar asistencia (AttendanceGate, ver
// src/app/dashboard/layout.tsx y src/components/attendance-gate.tsx), a
// petición de Gustavo (2026-09-21) para tener estadísticas mensuales
// confiables. El .eq("status", "confirmed") evita re-marcar algo ya
// resuelto por otra vía (doble clic, formulario reenviado).
export async function markSessionCompleted(formData: FormData) {
  const { supabase, user } = await requireTherapist();
  const appointmentId = String(formData.get("appointment_id") || "");
  if (!appointmentId) redirect("/dashboard?tab=citas&citas_error=1");

  await supabase
    .from("appointments")
    .update({ status: "completed" })
    .eq("id", appointmentId)
    .eq("therapist_id", user.id)
    .eq("status", "confirmed");

  revalidatePath("/dashboard");
  redirect("/dashboard?tab=citas&citas_completada=1");
}

// El terapeuta agenda directo una cita con un paciente suyo desde su ficha
// (botón "Agendar consulta con este paciente", a petición de Gustavo
// 2026-09-21). A diferencia de una solicitud normal (paciente → terapeuta),
// aquí el sentido es al revés: la cita nace en "pending_patient_acceptance"
// con 24 horas para que el paciente la acepte (y pague, si aplica con
// tarjeta) o la rechace — ver acceptTherapistAppointment/
// declineTherapistAppointment en dashboard/mis-citas/actions.ts. El horario
// queda apartado desde el instante en que se crea: todas las consultas de
// "¿está libre este horario?" en el sitio (getAvailableSlots,
// requestAppointmentForUser, esta misma función) ya excluyen cualquier cita
// con status != "cancelled", así que un status nuevo como este no necesita
// ningún cambio adicional en ese código para bloquear el espacio.
export async function createAppointmentForPatient(formData: FormData) {
  const { supabase, user } = await requireTherapist();
  const patientId = String(formData.get("patient_id") || "");
  const scheduledAt = String(formData.get("scheduled_at") || "");
  const modality: "online" | "presencial" = formData.get("modality") === "presencial" ? "presencial" : "online";
  const therapistServiceId = String(formData.get("therapist_service_id") || "") || null;

  if (!patientId || !scheduledAt) redirect(`/dashboard/pacientes/${patientId}?agendar_error=1`);

  // Sin suscripción vigente (ni prueba/gracia) no se agendan consultas NUEVAS;
  // las que ya existen no se tocan. Mismos criterios que la visibilidad del
  // perfil (pago atrasado con GRACE_DAYS de gracia, ver lib/subscription-grace.ts).
  {
    const { data: me } = await supabase
      .from("therapists")
      .select("subscription_status, subscription_past_due_since, trial_ends_at, visible_until")
      .eq("id", user.id)
      .maybeSingle();
    const nowMs = Date.now();
    const status = (me?.subscription_status as string | null) ?? "inactive";
    const pastDueSince = me?.subscription_past_due_since ? new Date(me.subscription_past_due_since as string).getTime() : nowMs;
    const trialOrGraceUntil = Math.max(
      me?.trial_ends_at ? new Date(me.trial_ends_at as string).getTime() : 0,
      me?.visible_until ? new Date(me.visible_until as string).getTime() : 0
    );
    const canBook =
      status === "active" ||
      status === "trialing" ||
      (status === "past_due" && pastDueSince + GRACE_DAYS * 24 * 60 * 60 * 1000 > nowMs) ||
      trialOrGraceUntil > nowMs;
    if (!canBook) redirect(`/dashboard/pacientes/${patientId}?agendar_error=suscripcion`);
  }

  // Cliente de servicio para las dos operaciones que la RLS de por sí no
  // deja hacer al cliente normal del terapeuta: leer el perfil de OTRO
  // usuario (profiles_select_own exige auth.uid() = id — mismo bug que ya
  // arreglamos en getPatientInfoMap, ver lib/patient-info.ts) e insertar una
  // cita cuyo patient_id no es el propio (appointments_patient_insert exige
  // auth.uid() = patient_id; no existe una policy equivalente para que el
  // terapeuta inserte a nombre de su paciente).
  const serviceClient = createServiceClient();

  // Defensa del lado del servidor: patientId llega en un campo oculto del
  // formulario, así que nunca hay que confiar en que de verdad corresponde
  // a un paciente real antes de insertar la cita.
  const { data: patientProfile } = await serviceClient
    .from("profiles")
    .select("role, account_closed_at")
    .eq("id", patientId)
    .maybeSingle();
  if (patientProfile?.role !== "patient") {
    redirect(`/dashboard/pacientes/${patientId}?agendar_error=1`);
  }
  // Cuenta cerrada: la ficha es solo de consulta, no se agendan citas nuevas.
  if (patientProfile.account_closed_at) {
    redirect(`/dashboard/pacientes/${patientId}?agendar_error=1`);
  }

  // Mismo requisito que la ficha del paciente (ver page.tsx: notFound() si
  // no hay ninguna cita previa entre ambos) — sin esto, alguien podría
  // llamar a esta acción a mano con el id de un paciente con el que este
  // terapeuta nunca ha tenido contacto.
  const { count: priorCount } = await supabase
    .from("appointments")
    .select("id", { count: "exact", head: true })
    .eq("therapist_id", user.id)
    .eq("patient_id", patientId);
  if (!priorCount) redirect(`/dashboard/pacientes/${patientId}?agendar_error=1`);

  let servicePrice: number | null = null;
  let serviceDurationMin: number | null = null;
  if (therapistServiceId) {
    const { data: service } = await supabase
      .from("therapist_services")
      .select("price, duration_min")
      .eq("id", therapistServiceId)
      .eq("therapist_id", user.id)
      .maybeSingle();
    if (service) {
      servicePrice = service.price as number;
      serviceDurationMin = service.duration_min as number;
    }
  }

  const { data: therapistRow } = await supabase
    .from("therapists")
    .select("session_duration_min, price_min, price_max")
    .eq("id", user.id)
    .maybeSingle();

  const durationMin = serviceDurationMin ?? (therapistRow?.session_duration_min as number | undefined) ?? 50;
  const price = servicePrice ?? (therapistRow?.price_min as number | undefined) ?? (therapistRow?.price_max as number | undefined) ?? 0;

  // Mismo criterio de traslape real que requestAppointmentForUser (ver
  // src/lib/appointments.ts) — el terapeuta también puede chocar consigo
  // mismo si elige un horario que ya tiene ocupado.
  const newStartMs = new Date(scheduledAt).getTime();
  if (Number.isNaN(newStartMs)) redirect(`/dashboard/pacientes/${patientId}?agendar_error=1`);
  const newEndMs = newStartMs + durationMin * 60 * 1000;
  const dayMs = 24 * 60 * 60 * 1000;

  const { data: nearby } = await supabase
    .from("appointments")
    .select("scheduled_at, duration_min")
    .eq("therapist_id", user.id)
    .neq("status", "cancelled")
    .gte("scheduled_at", new Date(newStartMs - dayMs).toISOString())
    .lte("scheduled_at", new Date(newStartMs + dayMs).toISOString());

  const clash = (nearby ?? []).some((a) => {
    const aStartMs = new Date(a.scheduled_at as string).getTime();
    const aEndMs = aStartMs + ((a.duration_min as number | null) ?? 50) * 60 * 1000;
    return newStartMs < aEndMs && newEndMs > aStartMs;
  });
  if (clash) redirect(`/dashboard/pacientes/${patientId}?agendar_error=ocupado`);

  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  const { data: inserted, error } = await serviceClient
    .from("appointments")
    .insert({
      therapist_id: user.id,
      patient_id: patientId,
      scheduled_at: scheduledAt,
      duration_min: durationMin,
      modality,
      status: "pending_patient_acceptance",
      payment_status: "pending",
      price,
      therapist_service_id: servicePrice !== null ? therapistServiceId : null,
      patient_acceptance_expires_at: expiresAt,
    })
    .select("id")
    .single();

  if (error || !inserted?.id) redirect(`/dashboard/pacientes/${patientId}?agendar_error=1`);

  await notifyAppointmentProposed({
    appointmentId: inserted.id,
    therapistId: user.id,
    patientId,
    scheduledAtIso: scheduledAt,
  });

  revalidatePath("/dashboard");
  revalidatePath(`/dashboard/pacientes/${patientId}`);
  redirect(`/dashboard/pacientes/${patientId}?agendar_ok=1`);
}

// Guarda las notas privadas del terapeuta sobre un paciente — no redirige
// (a diferencia de las demás acciones de esta página) para que el popup
// del paciente se quede abierto después de guardar, en vez de mandar a la
// persona hasta arriba de la página.
//
// Firma de useActionState (prevState, formData) en vez de solo (formData):
// antes esta acción no regresaba nada, así que aunque el guardado sí
// funcionaba, no había ninguna forma de que la UI supiera que ya terminó —
// se sentía "como que no hace nada". Con el { ok } de regreso, SaveNotesForm
// (citas-client.tsx) puede mostrar "Tu nota se ha actualizado" justo cuando
// el guardado se confirma.
export type SaveNotesState = { ok: boolean };

export async function savePatientNotes(
  _prevState: SaveNotesState,
  formData: FormData
): Promise<SaveNotesState> {
  const { supabase, user } = await requireTherapist();
  const patientId = String(formData.get("patient_id") || "");
  const notes = String(formData.get("notes") || "");
  if (!patientId) return { ok: false };

  const { error } = await supabase
    .from("therapist_patient_notes")
    .upsert(
      { therapist_id: user.id, patient_id: patientId, notes, updated_at: new Date().toISOString() },
      { onConflict: "therapist_id,patient_id" }
    );

  revalidatePath("/dashboard");
  revalidatePath(`/dashboard/pacientes/${patientId}`);
  return { ok: !error };
}

// Reagenda una cita propia a un nuevo horario. No hay pago por cita hoy
// (solo suscripción del terapeuta), así que no aplica ningún reembolso —
// simplemente se mueve la fecha y se avisa al paciente. Si la cita ya
// estaba confirmada con un evento real de Google Calendar, ese evento se
// mueve también (PATCH, no se recrea — se conserva el mismo Meet). Si nunca
// hubo evento de Google (cita aún no confirmada, o se confirmó con la sala
// de respaldo Jitsi), no hay nada que mover ahí: el link de Jitsi es fijo
// por cita, no depende de la fecha.
export async function rescheduleAppointment(formData: FormData) {
  const { supabase, user } = await requireTherapist();
  const appointmentId = String(formData.get("appointment_id") || "");
  const newLocalDatetime = String(formData.get("new_scheduled_at") || ""); // "YYYY-MM-DDTHH:mm", hora de Oaxaca

  if (!appointmentId || !newLocalDatetime) redirect("/dashboard?tab=citas&citas_error=1");

  const { data: appointment } = await supabase
    .from("appointments")
    .select(
      "id, therapist_id, patient_id, status, duration_min, google_calendar_event_id, modality, meeting_link, location_address"
    )
    .eq("id", appointmentId)
    .eq("therapist_id", user.id)
    .maybeSingle();

  if (!appointment || appointment.status === "cancelled" || appointment.status === "completed") {
    redirect("/dashboard?tab=citas&citas_error=1");
  }

  // Oaxaca no observa horario de verano — el offset -06:00 es constante.
  const newScheduledAtIso = new Date(`${newLocalDatetime}:00-06:00`).toISOString();
  if (Number.isNaN(new Date(newScheduledAtIso).getTime())) {
    redirect("/dashboard?tab=citas&citas_error=1");
  }

  // No se puede reagendar encima de otra cita activa del mismo terapeuta (antes no se revisaba:
  // el 10-dic-2026 quedaron 2 citas a la misma hora, jue 17/12 18:00).
  const durMs = ((appointment.duration_min as number | null) ?? 50) * 60 * 1000;
  const newStartMs = new Date(newScheduledAtIso).getTime();
  const { data: nearby } = await createServiceClient()
    .from("appointments")
    .select("scheduled_at, duration_min")
    .eq("therapist_id", user.id)
    .in("status", ["pending_payment", "pending_patient_acceptance", "confirmed"])
    .neq("id", appointmentId)
    .gte("scheduled_at", new Date(newStartMs - 24 * 60 * 60 * 1000).toISOString())
    .lte("scheduled_at", new Date(newStartMs + 24 * 60 * 60 * 1000).toISOString());
  const clash = (nearby ?? []).some((o) => {
    const s = new Date(o.scheduled_at as string).getTime();
    const e = s + ((o.duration_min as number | null) ?? 50) * 60 * 1000;
    return newStartMs < e && newStartMs + durMs > s;
  });
  if (clash) redirect("/dashboard?tab=citas&citas_error=choque");

  // Comparar-y-cambiar: solo la primera petición modifica la hora. Un doble clic (o doble envío) llega con la
  // hora ya cambiada, no actualiza ninguna fila y no vuelve a mandar avisos ni a mover el evento de Google.
  const { data: changed, error } = await supabase
    .from("appointments")
    .update({ scheduled_at: newScheduledAtIso })
    .eq("id", appointmentId)
    .eq("therapist_id", user.id)
    .neq("scheduled_at", newScheduledAtIso)
    .select("id");

  if (error) redirect("/dashboard?tab=citas&citas_error=1");
  if (!changed?.length) redirect("/dashboard?tab=citas&citas_reagendado=1");

  const eventId = appointment.google_calendar_event_id as string | null;
  if (eventId) {
    const serviceClient = createServiceClient();
    try {
      const { data: refreshToken } = await serviceClient.rpc("get_google_refresh_token", {
        p_user_id: user.id,
      });
      if (refreshToken) {
        const accessToken = await getAccessToken(refreshToken);
        const newEndIso = new Date(
          new Date(newScheduledAtIso).getTime() + (appointment.duration_min as number) * 60 * 1000
        ).toISOString();
        await updateCalendarEvent({
          accessToken,
          eventId,
          startIso: newScheduledAtIso,
          endIso: newEndIso,
        });
      }
    } catch (err) {
      // No bloqueamos el reagendamiento por esto — la fecha ya quedó
      // actualizada en Lemy y el paciente ya recibirá el aviso con el nuevo
      // horario abajo. Si el refresh token ya no sirve, igual que en
      // confirmAppointment, apagamos el flag para que el terapeuta vea que
      // debe reconectar Google.
      console.error("Error moviendo el evento en Google Calendar al reagendar:", err);
      await serviceClient
        .from("therapists")
        .update({ google_calendar_connected: false })
        .eq("id", user.id);
    }
  }

  await notifyAppointmentRescheduled({
    appointmentId,
    therapistId: user.id,
    patientId: appointment.patient_id as string,
    newScheduledAtIso,
    durationMin: appointment.duration_min as number,
    modality: appointment.modality === "presencial" ? "presencial" : "online",
    meetingLink: appointment.meeting_link as string | null,
    address: appointment.location_address as string | null,
  });

  revalidatePath("/dashboard");
  redirect("/dashboard?tab=citas&citas_reagendado=1");
}

// El terapeuta borró el evento en Google pero decide conservar la cita en Lemy.
// Se desvincula del evento (ya no existe) y se quita el aviso.
export async function keepAppointmentAfterGoogleDelete(formData: FormData) {
  const { supabase, user } = await requireTherapist();
  const appointmentId = String(formData.get("appointment_id") || "");
  if (appointmentId) {
    await supabase
      .from("appointments")
      .update({ google_event_deleted_at: null, google_calendar_event_id: null })
      .eq("id", appointmentId)
      .eq("therapist_id", user.id);
  }
  revalidatePath("/dashboard");
  redirect("/dashboard?tab=citas");
}
