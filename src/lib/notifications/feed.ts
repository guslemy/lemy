import type { SupabaseClient } from "@supabase/supabase-js";
import { createServiceClient } from "@/lib/supabase/service";

// Traduce notification_log (pensado originalmente solo para deduplicar
// envíos del cron) en una bandeja de entrada legible dentro del dashboard.
// Un mismo evento puede haber generado dos filas (una por correo, otra por
// WhatsApp) — aquí se agrupan en una sola tarjeta por evento.

const OAXACA_UTC_OFFSET_MIN = 6 * 60;
const WEEKDAY_LABELS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];

function whenLabelFor(iso: string) {
  const local = new Date(new Date(iso).getTime() - OAXACA_UTC_OFFSET_MIN * 60 * 1000);
  const weekday = WEEKDAY_LABELS[local.getUTCDay()];
  const d = local.getUTCDate();
  const m = local.getUTCMonth() + 1;
  const hh = String(local.getUTCHours()).padStart(2, "0");
  const mm = String(local.getUTCMinutes()).padStart(2, "0");
  return `${weekday} ${d}/${m} · ${hh}:${mm}`;
}

export type NotificationItem = {
  id: string;
  type: string;
  sentAt: string;
  readAt: string | null;
  label: string;
  href: string | null;
};

type RawLogRow = {
  id: string;
  notification_type: string;
  related_id: string;
  sent_at: string;
  read_at: string | null;
  ref_scheduled_at?: string | null;
};

type AppointmentInfo = { id: string; scheduled_at: string; patient_id: string; therapist_id: string };

// A dónde lleva cada aviso al hacer clic (null = informativo, sin destino).
function hrefFor(type: string, relatedId: string, role: string | null): string | null {
  const therapist = role === "therapist";
  const citas = therapist ? "/dashboard?tab=citas" : "/dashboard/mis-citas";
  if (type === "review_request") return `/resena/${relatedId}`;
  if (type === "appointment_1h_therapist") return "/dashboard?tab=citas";
  if (type.startsWith("appointment_")) return citas;
  if (type.startsWith("trial_") || type.startsWith("renewal_") || type.startsWith("subscription_")) return "/dashboard?tab=suscripcion";
  if (type.startsWith("card_")) return "/dashboard?tab=pagos";
  if (type.startsWith("stuck_")) {
    if (type.includes("sin_documentos") || type.includes("sin_publicar")) return "/dashboard?tab=perfil";
    if (type.includes("sin_disponibilidad")) return "/dashboard/disponibilidad";
    if (type.includes("sin_primera_cita")) return "/dashboard/pacientes";
    if (type.includes("sin_plan")) return "/dashboard?tab=suscripcion";
    return "/bienvenida";
  }
  switch (type) {
    case "holiday_reminder":
      return "/dashboard/disponibilidad";
    case "activation_checklist_1":
    case "activation_checklist_2":
      return "/dashboard";
    case "google_event_deleted":
    case "google_move_conflict":
      return "/dashboard?tab=citas";
    case "patient_email_bounced":
      return "/dashboard/pacientes";
    case "google_calendar_reconnect_needed":
    case "profile_hiding_soon":
    case "profile_hidden_unverified":
    case "verification_approved":
    case "verification_rejected":
      return "/dashboard?tab=perfil";
    case "therapist_onboarding_checklist":
    case "onboarding_nudge_1":
    case "onboarding_nudge_2":
    case "onboarding_nudge_3":
      return "/bienvenida";
    case "review_received":
    case "monthly_summary":
    case "referral_invite":
      return "/dashboard";
    case "patient_welcome":
    case "patient_dormancy_notice":
    case "patient_invitation":
      return "/buscar";
    case "daily_health_report":
      return "/dashboard/admin";
    default:
      return null;
  }
}

export async function getNotificationFeed(
  supabase: SupabaseClient,
  userId: string,
  limit = 30,
  role: string | null = null
): Promise<NotificationItem[]> {
  const { data: rawRows } = await supabase
    .from("notification_log")
    .select("id, notification_type, related_id, sent_at, read_at, ref_scheduled_at")
    .eq("recipient_id", userId)
    .order("sent_at", { ascending: false })
    .limit(200);

  // Registros internos (candados del cron): no son avisos para nadie.
  const INTERNAL_TYPES = new Set([
    "daily_health_run",
    "reconciliation_run",
    "daily_pipeline_run",
    "stuck_followup_run",
    "stuck_escalated",
    "holiday_run",
    "activation_run",
  ]);
  const rows = ((rawRows ?? []) as RawLogRow[]).filter((r) => !INTERNAL_TYPES.has(r.notification_type));

  // Un mismo evento (mismo tipo + mismo related_id) pudo mandarse por dos
  // canales — nos quedamos con la primera fila que veamos de cada grupo.
  const seen = new Map<string, RawLogRow>();
  for (const r of rows) {
    // Las reagendadas de una misma cita son eventos distintos: se separan por la hora guardada.
    const key = `${r.notification_type}:${r.related_id}${r.notification_type.endsWith("rescheduled") || r.notification_type.endsWith("rescheduled_therapist") ? `:${r.ref_scheduled_at ?? ""}` : ""}`;
    const prev = seen.get(key);
    if (!prev) seen.set(key, r);
    // Si la primera fila (p. ej. del correo) no trae la hora guardada, se toma de la fila del mismo aviso que sí.
    else if (!prev.ref_scheduled_at && r.ref_scheduled_at) prev.ref_scheduled_at = r.ref_scheduled_at;
  }
  const deduped = Array.from(seen.values()).slice(0, limit);

  const appointmentIds = Array.from(
    new Set(deduped.filter((r) => r.notification_type.startsWith("appointment_")).map((r) => r.related_id))
  );

  const { data: rawAppointments } = appointmentIds.length
    ? await supabase.from("appointments").select("id, scheduled_at, patient_id, therapist_id").in("id", appointmentIds)
    : { data: [] };
  const appointmentById = new Map(((rawAppointments ?? []) as AppointmentInfo[]).map((a) => [a.id, a]));

  const patientIds = Array.from(new Set(Array.from(appointmentById.values()).map((a) => a.patient_id)));
  const therapistIds = Array.from(new Set(Array.from(appointmentById.values()).map((a) => a.therapist_id)));

  // `profiles` tiene RLS "solo tu propia fila": con el cliente normal, el
  // terapeuta nunca veía el nombre de sus pacientes ("un paciente"). Los ids
  // ya vienen acotados a citas que el propio usuario puede ver (RLS de
  // `appointments`), así que leer solo el nombre con service client no filtra
  // nada de más.
  const { data: rawPatients } = patientIds.length
    ? await createServiceClient().from("profiles").select("id, full_name").in("id", patientIds)
    : { data: [] };
  const { data: rawTherapists } = therapistIds.length
    ? await supabase.from("therapists").select("id, display_name").in("id", therapistIds)
    : { data: [] };

  const patientNameById = new Map((rawPatients ?? []).map((p) => [p.id as string, p.full_name as string | null]));
  const therapistNameById = new Map((rawTherapists ?? []).map((t) => [t.id as string, t.display_name as string]));

  function labelFor(r: RawLogRow): string {
    const appt = appointmentById.get(r.related_id);
    const patientName = appt ? patientNameById.get(appt.patient_id) ?? "un paciente" : "un paciente";
    const therapistName = appt ? therapistNameById.get(appt.therapist_id) ?? "tu terapeuta" : "tu terapeuta";
    // Hora al momento del aviso (historial fijo); si es un aviso anterior a este cambio, la actual de la cita.
    const whenIso = r.ref_scheduled_at ?? appt?.scheduled_at ?? null;
    const when = whenIso ? whenLabelFor(whenIso) : "";

    switch (r.notification_type) {
      case "trial_5d":
        return "Tu prueba gratis termina en 5 días.";
      case "trial_1d":
        return "Tu prueba gratis termina mañana.";
      case "renewal_3d":
        return "Tu suscripción se renueva en 3 días.";
      case "renewal_1d":
        return "Tu suscripción se renueva mañana.";
      case "appointment_1d":
        return `Recordatorio: tienes una sesión mañana${when ? ` (${when})` : ""}.`;
      case "appointment_1h":
        return `Recordatorio: tu sesión es en 1 hora${when ? ` (${when})` : ""}.`;
      case "appointment_1h_therapist":
        return `Recordatorio: tu sesión con ${patientName} es en 1 hora.`;
      case "review_received":
        return "Recibiste una nueva reseña.";
      case "review_request":
        return "Cuéntanos cómo te fue en tu última sesión.";
      case "appointment_requested_therapist":
        return `Nueva solicitud de cita con ${patientName}${when ? ` para el ${when}` : ""}.`;
      case "appointment_requested_patient":
        return `Recibimos tu solicitud con ${therapistName}${when ? ` para el ${when}` : ""}.`;
      case "appointment_confirmed_patient":
        return `Tu cita del ${when} con ${therapistName} ha sido confirmada. Ve los detalles en “Tus citas”.`;
      case "appointment_confirmed_therapist":
        return `Confirmaste la cita del ${when} con ${patientName}.`;
      case "appointment_cancelled":
        return `Se canceló una cita${when ? ` del ${when}` : ""}.`;
      case "appointment_cancelled_confirmation":
        return `Cancelaste tu consulta${when ? ` del ${when}` : ""}.`;
      case "appointment_rescheduled":
        return `Tu cita con ${therapistName} cambió de horario${when ? ` — ahora es ${when}` : ""}.`;
      case "appointment_rescheduled_therapist":
        return `Reprogramaste la cita con ${patientName}${when ? ` para el ${when}` : ""}. Ya le avisamos.`;
      case "appointment_accepted_therapist":
        return `${patientName} aceptó la cita${when ? ` del ${when}` : ""}.`;
      case "appointment_proposed_patient":
        return `${therapistName} te propone una cita${when ? ` para el ${when}` : ""}. Acéptala o recházala en “Tus citas”.`;
      case "appointment_proposal_expired_therapist":
        return `Tu propuesta de cita con ${patientName} venció sin respuesta y el horario quedó libre.`;
      case "appointment_confirmation_expired_therapist":
        return `Una solicitud de cita con ${patientName} venció sin que la confirmaras.`;
      case "appointment_confirmation_expired_patient":
        return `Tu solicitud con ${therapistName} venció sin respuesta. Puedes elegir otro horario o terapeuta.`;
      case "appointment_payment_reminder_patient":
        return `Tu cita con ${therapistName} sigue sin pagarse. Completa el pago para conservar el horario.`;
      case "appointment_payment_abandoned_patient":
        return `Liberamos el horario con ${therapistName} porque no se completó el pago.`;
      case "appointment_no_show":
        return `Se registró una inasistencia${when ? ` en la cita del ${when}` : ""}.`;
      case "appointment_cancelled_therapist_archived":
        return "Tu terapeuta fue dado de baja temporalmente y se canceló tu sesión.";
      case "patient_welcome":
        return "Te damos la bienvenida a Lemy.";
      case "patient_dormancy_notice":
        return "Hace tiempo que no entras a Lemy. Tu cuenta sigue aquí cuando la necesites.";
      case "patient_invitation":
        return "Tu terapeuta te invitó a Lemy.";
      case "therapist_onboarding_checklist":
        return "Te dejamos los pasos para terminar de configurar tu perfil.";
      case "onboarding_nudge_1":
      case "onboarding_nudge_2":
      case "onboarding_nudge_3":
        return "Te falta poco para terminar de configurar tu cuenta.";
      case "holiday_reminder":
        return "Se acerca un día festivo: cierra en tu agenda los días que no vas a atender.";
      case "activation_checklist_1":
      case "activation_checklist_2":
        return "Estos son los siguientes pasos para sacarle provecho a Lemy.";
      case "trial_ended":
        return "Tu prueba gratis terminó. Elige un plan para seguir recibiendo pacientes.";
      case "subscription_welcome":
        return "Tu suscripción está activa. ¡Gracias por confiar en Lemy!";
      case "subscription_cancel_scheduled":
        return "Tu suscripción se cancelará al final del periodo.";
      case "subscription_cancel_reminder":
        return "Recordatorio: tu suscripción termina pronto.";
      case "monthly_summary":
        return "Tu resumen del mes está listo.";
      case "referral_invite":
        return "Tu invitación a otro terapeuta fue enviada.";
      case "profile_hiding_soon":
        return "Tu perfil dejará de aparecer en el buscador pronto porque aún falta verificarlo.";
      case "profile_hidden_unverified":
        return "Tu perfil se ocultó del buscador porque aún falta verificarlo.";
      case "verification_approved":
        return "¡Tu perfil fue verificado!";
      case "verification_rejected":
        return "Revisamos tus documentos y necesitamos que los corrijas.";
      case "trial_upsell_1":
      case "trial_upsell_2":
      case "trial_upsell_3":
        return "Conoce lo que incluye Gestiona.";
      case "patient_email_bounced":
        return "El correo de un paciente rebotó. Contáctalo por otro medio.";
      case "google_event_deleted":
        return "Borraste en Google una cita que sigue activa en Lemy. Decide qué hacer.";
      case "google_move_conflict":
        return "No pudimos mover una cita desde Google: el horario ya estaba ocupado.";
      case "google_calendar_reconnect_needed":
        return "Vuelve a conectar tu Google Calendar para que tus citas se sincronicen.";
      case "card_payment_receipt_patient":
        return "Recibimos tu pago con tarjeta.";
      case "card_payment_received_therapist":
        return "Recibiste un pago con tarjeta.";
      case "card_refund_patient":
        return "Te reembolsamos un pago con tarjeta.";
      case "card_refund_therapist":
        return "Se reembolsó un pago con tarjeta a un paciente.";
      case "card_payout_failed_therapist":
        return "Falló un depósito a tu cuenta. Revisa tu pestaña de cobros.";
      case "account_closed_therapist":
      case "account_closed_patient":
        return "Confirmamos el cierre de tu cuenta.";
      case "account_deactivated":
        return "Tu cuenta fue desactivada.";
      case "account_reactivated":
        return "Tu cuenta fue reactivada.";
      case "daily_health_report":
        return "Salud del entorno de Lemy: ya está el reporte del día.";
      default:
        if (r.notification_type.startsWith("stuck_")) return "Te falta un paso para avanzar con tu perfil en Lemy.";
        return "Tienes un aviso nuevo de Lemy.";
    }
  }

  return deduped.map((r) => ({
    id: r.id,
    type: r.notification_type,
    sentAt: r.sent_at,
    readAt: r.read_at,
    label: labelFor(r),
    href: hrefFor(r.notification_type, r.related_id, role),
  }));
}

export async function countUnread(supabase: SupabaseClient, userId: string): Promise<number> {
  const { count } = await supabase
    .from("notification_log")
    .select("id", { count: "exact", head: true })
    .eq("recipient_id", userId)
    .is("read_at", null);
  return count ?? 0;
}

export async function markAllRead(supabase: SupabaseClient, userId: string) {
  await supabase
    .from("notification_log")
    .update({ read_at: new Date().toISOString() })
    .eq("recipient_id", userId)
    .is("read_at", null);
}
