import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServiceClient } from "@/lib/supabase/service";
import { verifyCheckoutSessionPaid, expireCheckoutSession } from "@/lib/appointment-checkout";
import { confirmAppointmentAndCreateEvent } from "@/lib/appointment-confirm";
import { getResendClient, NOTIFICATIONS_FROM_EMAIL, NOTIFICATIONS_REPLY_TO, isResendConfigured } from "@/lib/resend";
import { processPatientInvitations } from "@/lib/patient-invitations";
import { processBirthdays } from "@/lib/birthdays";
import { emailIsSuppressed } from "@/lib/email-suppression";
import { sendWhatsAppTemplate, isWhatsAppConfigured, WhatsAppNotConfiguredError } from "@/lib/whatsapp";
import { sendPushToUser } from "@/lib/webpush";
import { WA_TEMPLATES, WA_MONTHLY_CAP } from "@/lib/whatsapp-templates";
import { hasGestionaPlan } from "@/lib/plan-features";
import { getOnboardingState } from "@/lib/onboarding";
import {
  trialEnding,
  trialEnded,
  profileHidingSoon,
  profileHiddenUnverified,
  renewalReminder,
  appointmentReminder,
  therapistOnboardingChecklist,
  referralInvite,
  reviewRequest,
  appointmentProposalExpired,
  appointmentConfirmationExpiredPatient,
  appointmentConfirmationExpiredTherapist,
  appointmentPaymentReminder,
  appointmentPaymentAbandonedCancelled,
  patientDormancyNotice,
  monthlySummary,
} from "./emailTemplates";

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

// Cada disparador se dispara una vez dentro de esta ventana de tolerancia
// después de su momento "objetivo" — así, si el cron se cae un rato, al
// volver igual manda el recordatorio en vez de perderlo silenciosamente
// (pero no manda algo ya completamente vencido/sin sentido).
function isDue(targetMs: number, toleranceMs: number, nowMs: number) {
  return nowMs >= targetMs && nowMs < targetMs + toleranceMs;
}

// Tipos que SIEMPRE se mandan por correo/WhatsApp sin importar
// profiles.email_whatsapp_enabled (ver 0034_email_whatsapp_enabled_preference.sql)
// — el ciclo de vida de una cita (pedirla, confirmarla, cancelarla,
// reagendarla) es información que ambas partes necesitan sí o sí para que
// la sesión pase, a diferencia de recordatorios, reseñas o avisos de
// renovación, que sí se pueden apagar. Push tiene su propio interruptor
// aparte (profiles.push_enabled, ver sendPushToUser en lib/webpush.ts) y no
// pasa por aquí.
const ESSENTIAL_EMAIL_WHATSAPP_TYPES = new Set([
  "appointment_requested_therapist",
  "appointment_requested_patient",
  "appointment_confirmed_therapist",
  "appointment_confirmed_patient",
  "appointment_cancelled",
  "appointment_cancelled_confirmation",
  "appointment_rescheduled",
  "appointment_rescheduled_therapist",
  "appointment_proposed_patient",
  "appointment_accepted_therapist",
  "appointment_proposal_expired_therapist",
  "appointment_confirmation_expired_patient",
  "appointment_confirmation_expired_therapist",
  "appointment_payment_reminder_patient",
  "appointment_payment_abandoned_patient",
  "account_closed_therapist",
  "account_closed_patient",
  "account_deactivated",
  "account_reactivated",
  "subscription_cancel_scheduled",
  "appointment_cancelled_therapist_archived",
  "subscription_ended",
  "subscription_ended_payment_failed",
  "subscription_payment_failed",
  "daily_health_report", // reporte interno para admins
  "daily_pipeline_report", // correo diario del embudo (RevOps)
  "onboarding_nudge_1", // a la hora de registrarse
  "onboarding_nudge_2", // a las 24 h
  "onboarding_nudge_3", // a las 36 h
  "subscription_cancel_reminder", // aviso previo al corte de un plan ya cancelado
  // (2026-12) Criterio: es esencial todo lo transaccional, de estado de la
  // cuenta, de cobros o que afecte si el perfil se ve o no; sin ese aviso la
  // persona se queda sin enterarse de algo que le cambia el servicio. Lo que es
  // recordatorio, resumen, bienvenida o promoción sigue dependiendo del permiso.
  "subscription_welcome", // confirmación de compra
  "renewal_3d", // aviso antes de cobrar la renovación
  "renewal_1d",
  "trial_5d", // la prueba termina y el perfil deja de ser público
  "trial_1d",
  "trial_ended",
  "profile_hiding_soon",
  "profile_hidden_unverified",
  "verification_approved",
  "verification_rejected",
  "credit_granted", // crédito Lemy asignado: cambia lo que se le cobra
  "patient_email_bounced",
  "google_event_deleted", // decisión pendiente sobre una cita
  "google_move_conflict",
  "google_calendar_reconnect_needed", // si no, las citas dejan de sincronizarse
  // No-show: igual que una cancelación, el paciente necesita enterarse de
  // que su cita quedó marcada así sí o sí (2026-09-27).
  "appointment_no_show",
  // Pagos con tarjeta: el recibo del paciente y el aviso de cobro al
  // terapeuta son comprobantes, no recordatorios — no se pueden apagar
  // (2026-11-22).
  "card_payment_receipt_patient",
  "card_payment_received_therapist",
  "card_payout_failed_therapist",
  "card_refund_patient",
  "card_refund_therapist",
]);

async function emailWhatsappAllowed(supabase: SupabaseClient, type: string, recipientId: string) {
  if (ESSENTIAL_EMAIL_WHATSAPP_TYPES.has(type)) return true;
  const { data: profile } = await supabase
    .from("profiles")
    .select("email_whatsapp_enabled")
    .eq("id", recipientId)
    .maybeSingle();
  return profile?.email_whatsapp_enabled !== false;
}

export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  if (!digits) return null;
  if (digits.length === 10) return `52${digits}`; // número local MX de 10 dígitos
  return digits;
}

// (2026-11-01) notification_log.related_id es de tipo UUID. El resumen mensual
// (y otros dos avisos) mandaban textos como "<id>-2026-10", que no son UUID:
// guardar "ya enviado" fallaba en silencio y la revisión "¿ya se envió?"
// también, así que cada barrido volvía a mandar el correo (59 veces a cada
// terapeuta activo el 1 de nov). Ahora cualquier id que no sea UUID se
// convierte en uno determinista (mismo texto → mismo UUID), y así el registro
// de duplicados funciona sin cambiar la base de datos.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function toUuid(id: string): string {
  if (UUID_RE.test(id)) return id;
  const h = createHash("sha1").update(id).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

async function alreadySent(
  supabase: SupabaseClient,
  type: string,
  relatedId: string,
  channel: "email" | "whatsapp" | "in_app" | "push"
) {
  const { data, error } = await supabase
    .from("notification_log")
    .select("id")
    .eq("notification_type", type)
    .eq("related_id", toUuid(relatedId))
    .eq("channel", channel)
    .limit(1);
  if (error) console.error(`Error revisando notification_log (${type}/${channel}):`, error.message);
  return (data?.length ?? 0) > 0;
}

// Versión "en bloque" de alreadySent: devuelve de una vez el conjunto de
// related_id que ya tienen registrado ese envío, en vez de una consulta por
// cada uno. Va en tandas de 100 para no pasarse del largo permitido de la URL
// de la consulta (cada id es un uuid de 36 caracteres).
async function alreadySentMany(
  supabase: SupabaseClient,
  type: string,
  channel: "email" | "whatsapp" | "in_app" | "push",
  relatedIds: string[]
): Promise<Set<string>> {
  const done = new Set<string>();
  // uuid usado en la tabla → id original que mandó quien llama
  const originalByUuid = new Map(relatedIds.map((id) => [toUuid(id), id]));
  const uuids = [...originalByUuid.keys()];
  for (let i = 0; i < uuids.length; i += 100) {
    const chunk = uuids.slice(i, i + 100);
    const { data, error } = await supabase
      .from("notification_log")
      .select("related_id")
      .eq("notification_type", type)
      .eq("channel", channel)
      .in("related_id", chunk);
    if (error) console.error(`Error revisando notification_log en bloque (${type}/${channel}):`, error.message);
    for (const r of data ?? []) {
      const original = originalByUuid.get(r.related_id as string);
      if (original) done.add(original);
    }
  }
  return done;
}

async function logSent(
  supabase: SupabaseClient,
  type: string,
  relatedId: string,
  channel: "email" | "whatsapp" | "in_app" | "push",
  recipientId: string
) {
  // Para avisos de citas se guarda la hora que tenía la cita AL ENVIARSE: el historial no debe
  // cambiar si la cita se mueve después (antes los avisos viejos mostraban el horario nuevo).
  let refScheduledAt: string | null = null;
  if (channel === "in_app" && type.startsWith("appointment_") && UUID_RE.test(relatedId)) {
    const { data: appt } = await supabase.from("appointments").select("scheduled_at").eq("id", relatedId).maybeSingle();
    refScheduledAt = (appt?.scheduled_at as string | undefined) ?? null;
  }
  const { error } = await supabase.from("notification_log").insert({
    notification_type: type,
    related_id: toUuid(relatedId),
    channel,
    recipient_id: recipientId,
    ...(refScheduledAt ? { ref_scheduled_at: refScheduledAt } : {}),
  });
  // Antes este error se ignoraba y fue justo lo que dejó pasar el envío
  // repetido del resumen mensual: ahora al menos queda en los logs de Vercel.
  if (error) console.error(`Error guardando notification_log (${type}/${channel}):`, error.message);
}

// ── WhatsApp: reglas de quién recibe qué ────────────────────────────────────
// (2026-11-04, estrategia acordada con Gustavo)
//  1. Solo recibe WhatsApp automático quien dio permiso (profiles.whatsapp_opt_in).
//  2. Cada plantilla del catálogo (lib/whatsapp-templates.ts) es "essential" (la
//     reciben todos los terapeutas, plan Empieza incluido) o "full" (solo si el
//     terapeuta que la cubre tiene plan Gestiona activo — incluye los avisos a
//     sus pacientes).
//  3. "Uso razonable": tope mensual por terapeuta (WA_MONTHLY_CAP); al llegar,
//     se frena WhatsApp pero el correo sigue.
// Cada mensaje se atribuye (billed_to) al terapeuta cuyo plan lo cubre.
type WhatsappGate = { ok: true; billedTo: string } | { ok: false; reason: string };

async function whatsappGate(
  supabase: SupabaseClient,
  recipientId: string,
  templateName: string,
  relatedId: string
): Promise<WhatsappGate> {
  const template = WA_TEMPLATES.find((t) => t.name === templateName);
  if (!template) return { ok: false, reason: "plantilla fuera del catálogo" };

  const { data: prof, error: profErr } = await supabase
    .from("profiles")
    .select("whatsapp_opt_in")
    .eq("id", recipientId)
    .maybeSingle();
  if (profErr || !prof?.whatsapp_opt_in) return { ok: false, reason: "sin permiso de WhatsApp" };

  // ¿Qué terapeuta cubre este aviso? Si related_id es una cita, el de esa cita
  // (aunque quien recibe sea el paciente); si no (avisos de suscripción), la
  // propia persona.
  let billedTo = recipientId;
  if (UUID_RE.test(relatedId)) {
    const { data: appt } = await supabase.from("appointments").select("therapist_id").eq("id", relatedId).maybeSingle();
    if (appt?.therapist_id) billedTo = appt.therapist_id as string;
  }

  if (template.tier === "full") {
    const { data: th } = await supabase
      .from("therapists")
      .select("subscription_plan, subscription_status")
      .eq("id", billedTo)
      .maybeSingle();
    if (!hasGestionaPlan(th?.subscription_plan as string | null, th?.subscription_status as string | null)) {
      return { ok: false, reason: "el plan del terapeuta no incluye este aviso" };
    }
  }

  // Inicio del mes en hora de CDMX (UTC-6 fijo), expresado en UTC.
  const local = new Date(Date.now() - OAXACA_UTC_OFFSET_MIN_ENGINE * 60 * 1000);
  const monthStartIso = new Date(
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) + OAXACA_UTC_OFFSET_MIN_ENGINE * 60 * 1000
  ).toISOString();
  const { count, error: countErr } = await supabase
    .from("notification_log")
    .select("id", { count: "exact", head: true })
    .eq("billed_to", billedTo)
    .eq("channel", "whatsapp")
    .gte("sent_at", monthStartIso);
  // Si la columna billed_to aún no existe (migración 0046 sin correr) no se
  // puede contar: no se frena, pero tampoco hay forma de medir el uso.
  if (!countErr && (count ?? 0) >= WA_MONTHLY_CAP) {
    return { ok: false, reason: `límite mensual de WhatsApp alcanzado (${WA_MONTHLY_CAP})` };
  }

  return { ok: true, billedTo };
}

// "Apartar" el envío ANTES de mandarlo: la tabla tiene una restricción única
// (tipo + related_id + canal), así que si dos barridos coinciden solo uno
// logra apartarlo, y si el registro falla NO se manda (mejor un aviso menos que
// uno repetido). Si luego el envío falla, se libera para reintentar.
async function claimWhatsappSend(
  supabase: SupabaseClient,
  type: string,
  relatedId: string,
  recipientId: string,
  billedTo: string
): Promise<boolean> {
  const row = { notification_type: type, related_id: toUuid(relatedId), channel: "whatsapp", recipient_id: recipientId };
  let { error } = await supabase.from("notification_log").insert({ ...row, billed_to: billedTo });
  if (error && /billed_to/.test(error.message)) {
    ({ error } = await supabase.from("notification_log").insert(row));
  }
  if (error && error.code !== "23505") {
    console.error(`Error apartando envío de WhatsApp (${type}):`, error.message);
  }
  return !error;
}

async function releaseWhatsappSend(supabase: SupabaseClient, type: string, relatedId: string) {
  await supabase
    .from("notification_log")
    .delete()
    .eq("notification_type", type)
    .eq("related_id", toUuid(relatedId))
    .eq("channel", "whatsapp");
}

type DispatchInput = {
  supabase: SupabaseClient;
  type: string;
  relatedId: string;
  recipientId: string;
  email: string | null;
  phone: string | null;
  subject: string;
  html: string;
  whatsappTemplate?: string;
  whatsappParams?: string[];
  emailOnly?: boolean;
  attachments?: { filename: string; content: string }[]; // content en base64
  // Notificación push (ver lib/webpush.ts) — corta a propósito, no es el
  // mismo html largo del correo. Se manda a TODAS las suscripciones
  // guardadas del destinatario (puede tener varias: celular, laptop).
  push?: { title: string; body: string; url?: string };
  // Eventos que pueden repetirse legítimamente para el mismo id (p. ej. reagendar la misma cita
  // varias veces): se salta la revisión de "ya se envió".
  allowRepeat?: boolean;
};

// Paciente importado que todavía no activó su cuenta: no se le manda NINGÚN
// aviso (ni correo, ni WhatsApp, ni push) hasta que la reclame — no dio su
// consentimiento todavía. Las invitaciones salen por otro camino
// (lib/patient-invitations.ts). Si las columnas aún no existen (migración 0051
// sin correr), no bloquea nada.
async function isUnclaimedImported(supabase: SupabaseClient, userId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("profiles")
    .select("is_imported, imported_claimed_at")
    .eq("id", userId)
    .maybeSingle();
  if (error || !data) return false;
  return Boolean(data.is_imported) && !data.imported_claimed_at;
}

export async function dispatch(input: DispatchInput) {
  const { supabase, type, relatedId, recipientId, email, phone, subject, html } = input;

  if (await isUnclaimedImported(supabase, recipientId)) return;

  // La notificación dentro del dashboard (campanita) se registra siempre,
  // sin importar si el correo se manda o falla — antes solo se creaba como
  // efecto secundario de un envío de Resend exitoso, así que si
  // RESEND_API_KEY faltaba o el envío fallaba, el destinatario no se
  // enteraba de nada, ni siquiera dentro de la app.
  if (input.allowRepeat || !(await alreadySent(supabase, type, relatedId, "in_app"))) {
    await logSent(supabase, type, relatedId, "in_app", recipientId);
  }

  const emailWhatsappOk = await emailWhatsappAllowed(supabase, type, recipientId);

  if (
    email &&
    emailWhatsappOk &&
    isResendConfigured() &&
    (input.allowRepeat || !(await alreadySent(supabase, type, relatedId, "email"))) &&
    // Dirección que ya rebotó (buzón lleno o inexistente): no se insiste, porque cada rebote sube la tasa de
    // Lemy en Resend. El aviso dentro de la app y el push siguen llegando.
    !(await emailIsSuppressed(supabase, email))
  ) {
    try {
      await getResendClient().emails.send({
        from: NOTIFICATIONS_FROM_EMAIL,
        replyTo: NOTIFICATIONS_REPLY_TO,
        to: email,
        subject,
        html,
        ...(input.attachments ? { attachments: input.attachments } : {}),
      });
      await logSent(supabase, type, relatedId, "email", recipientId);

      // Historial de correos para soporte (a petición de Gustavo,
      // 2026-09-27): notification_log de arriba solo evita duplicados, no
      // guarda el contenido real — esto sí, para poder revisar "qué decía
      // el correo que le llegó tal día" desde /dashboard/admin. Falla en
      // silencio si la tabla aún no existe (antes de correr la migración) o
      // si algo sale mal — nunca debe tumbar el envío real del correo.
      try {
        await supabase.from("email_log").insert({
          recipient_id: recipientId,
          recipient_email: email,
          notification_type: type,
          subject,
          html,
        });
      } catch (logErr) {
        console.error(`Error guardando historial de correo (${type} → ${email}):`, logErr);
      }
    } catch (err) {
      console.error(`Error mandando email (${type} → ${email}):`, err);
    }
  }

  // Independiente de emailOnly a propósito: ese flag solo dice "no mandes
  // WhatsApp para esto" (ver referral_invite, onboarding checklist), pero
  // push sí debe poder mandarse aunque email/whatsapp no apliquen — por
  // ejemplo, el recordatorio de 1h al terapeuta no manda correo nuevo, solo
  // push (ver runNotificationSweep).
  if (input.push && (input.allowRepeat || !(await alreadySent(supabase, type, relatedId, "push")))) {
    try {
      await sendPushToUser(supabase, recipientId, input.push);
      await logSent(supabase, type, relatedId, "push", recipientId);
    } catch (err) {
      console.error(`Error mandando push (${type} → ${recipientId}):`, err);
    }
  }

  if (input.emailOnly) return;

  // (2026-11-04) WhatsApp ya NO depende del interruptor de correo
  // (email_whatsapp_enabled): tiene su propio permiso (whatsapp_opt_in) y
  // reglas por plan — ver whatsappGate. isWhatsAppConfigured() va primero a
  // propósito: mientras no haya credenciales no se hace ninguna consulta extra.
  if (
    phone &&
    input.whatsappTemplate &&
    isWhatsAppConfigured() &&
    (input.allowRepeat || !(await alreadySent(supabase, type, relatedId, "whatsapp")))
  ) {
    const gate = await whatsappGate(supabase, recipientId, input.whatsappTemplate, relatedId);
    if (gate.ok && (await claimWhatsappSend(supabase, type, relatedId, recipientId, gate.billedTo))) {
      try {
        await sendWhatsAppTemplate(phone, input.whatsappTemplate, input.whatsappParams ?? []);
      } catch (err) {
        await releaseWhatsappSend(supabase, type, relatedId);
        if (!(err instanceof WhatsAppNotConfiguredError)) {
          console.error(`Error mandando WhatsApp (${type} → ${phone}):`, err);
        }
      }
    } else if (!gate.ok && gate.reason.startsWith("límite")) {
      console.warn(`WhatsApp no enviado (${type} → ${recipientId}): ${gate.reason}`);
    }
  }
}

export async function emailOf(supabase: SupabaseClient, userId: string): Promise<string | null> {
  const { data } = await supabase.auth.admin.getUserById(userId);
  return data?.user?.email ?? null;
}

export async function phonesById(supabase: SupabaseClient, ids: string[]): Promise<Map<string, string | null>> {
  if (!ids.length) return new Map();
  const { data } = await supabase.from("profiles").select("id, phone").in("id", ids);
  return new Map((data ?? []).map((p) => [p.id as string, p.phone as string | null]));
}

// Punto de entrada que llama el cron. Revisa los 6 disparadores y manda lo
// que corresponda — cada envío queda registrado en notification_log para no
// repetirse en la siguiente corrida.
export async function runNotificationSweep(): Promise<{
  checked: number;
  sent: number;
  timings: Record<string, number>;
}> {
  const supabase = createServiceClient();
  const now = Date.now();
  let sent = 0;
  let checked = 0;

  // (2026-10-27) Horario de silencio: de 10 pm a 8 am hora de CDMX (UTC-6 fijo,
  // sin horario de verano) no se manda nada que no esté ligado a una cita o a
  // algo que la persona acaba de hacer — resumen mensual, avisos de prueba,
  // renovación, "invita y ahorra" e inactividad. Todos esos tienen ventanas de
  // tolerancia de 1 día o más, así que simplemente salen en la primera corrida
  // después de las 8 am. Los avisos de cita (recordatorios, reseñas,
  // confirmaciones, pagos) NO se frenan: dependen de la hora de la cita.
  const mxHour = new Date(now - OAXACA_UTC_OFFSET_MIN_ENGINE * 60 * 1000).getUTCHours();
  const quietHours = mxHour >= 22 || mxHour < 8;

  // (2026-10-20) Cronómetro por sección: cron-job.org empezó a reportar
  // timeouts (>30 s) en las corridas de cada hora en punto, y no sabíamos qué
  // parte del barrido era la lenta. `lap("nombre")` se llama al TERMINAR cada
  // sección y guarda cuántos milisegundos tardó desde la anterior. El
  // resultado sale en la respuesta JSON del endpoint (campo `timings`) y en
  // los logs de Vercel, y no cambia nada de lo que hace el barrido.
  const timings: Record<string, number> = {};
  let lapStart = Date.now();
  const lap = (label: string) => {
    const t = Date.now();
    timings[label] = t - lapStart;
    lapStart = t;
  };

  // 1 y 2. Terapeutas en periodo de prueba: aviso a 5 días y a 1 día.
  const { data: trialTherapists } = await supabase
    .from("therapists")
    .select("id, display_name, trial_ends_at, subscription_status")
    .not("trial_ends_at", "is", null)
    .neq("subscription_status", "active");

  checked += trialTherapists?.length ?? 0;
  const trialPhones = await phonesById(supabase, (trialTherapists ?? []).map((t) => t.id as string));

  // (2026-10-21) El aviso de "tu prueba terminó" se manda una sola vez en la
  // vida de la cuenta, pero antes el ciclo de abajo repetía en CADA corrida
  // 4 consultas por cada terapeuta ya vencido (correo, 2 chequeos de envío
  // previo, preferencias) solo para descubrir que ya se le había avisado — era
  // ~70% del tiempo del barrido y crecía con cada cuenta que vence. Ahora se
  // consulta de una sola vez a quiénes ya se les mandó el correo y se saltan.
  // (Si el correo de alguien falló antes, no quedó registrado y se le sigue
  // reintentando igual que antes.)
  const expiredTrialIds = (trialTherapists ?? [])
    .filter((t) => now >= new Date(t.trial_ends_at as string).getTime())
    .map((t) => t.id as string);
  const trialEndedAlreadyEmailed = await alreadySentMany(supabase, "trial_ended", "email", expiredTrialIds);

  for (const t of trialTherapists ?? []) {
    if (quietHours) break;
    const trialEndsAt = new Date(t.trial_ends_at as string).getTime();
    if (now >= trialEndsAt) {
      if (trialEndedAlreadyEmailed.has(t.id as string)) continue;
      // Ya tiene (o tuvo) plan de paga: "tu prueba terminó" sería falso y contradice
      // el aviso de pago fallido / cancelación (caso Karen, 2026-12-19).
      if (t.subscription_status === "past_due" || t.subscription_status === "canceled") continue;
      // Antes este caso simplemente se saltaba (nada que recordar de un
      // trial que ya terminó) — a petición de Gustavo (2026-09-27), ahora
      // sí se avisa una vez que la prueba se venció sin conversión.
      // relatedId = t.id: solo se manda una vez en la vida de esa cuenta
      // (trial_ends_at no cambia), notification_log evita repetirlo en
      // cada corrida del cron.
      try {
        const email = await emailOf(supabase, t.id as string);
        const { subject, html } = trialEnded({ name: t.display_name as string });
        await dispatch({
          supabase,
          type: "trial_ended",
          relatedId: t.id as string,
          recipientId: t.id as string,
          email,
          phone: null,
          subject,
          html,
          emailOnly: true,
        });
        sent += 1;
      } catch (err) {
        console.error(`Error en barrido (trial_ended → therapist ${t.id}):`, err);
      }
      continue;
    }

    for (const [type, days] of [
      ["trial_5d", 5],
      ["trial_1d", 1],
    ] as const) {
      const target = trialEndsAt - days * DAY_MS;
      if (!isDue(target, DAY_MS, now)) continue;

      // Try/catch por registro: si un terapeuta con datos raros truena aquí,
      // no debe tumbar el resto de la corrida — antes un solo error a medio
      // barrido dejaba sin correo a todos los que le tocaba procesarse
      // después, aunque el cron "funcionara" en general.
      try {
        const email = await emailOf(supabase, t.id as string);
        const { subject, html } = trialEnding({ name: t.display_name as string, daysLeft: days });

        await dispatch({
          supabase,
          type,
          relatedId: t.id as string,
          recipientId: t.id as string,
          email,
          phone: normalizePhone(trialPhones.get(t.id as string)),
          subject,
          html,
          whatsappTemplate: `lemy_${type}`,
          whatsappParams: [t.display_name as string, String(days)],
        });
        sent += 1;
      } catch (err) {
        console.error(`Error en barrido (${type} → therapist ${t.id}):`, err);
      }
    }
  }

  // 2b. (2026-11-22) Perfil público que se va a ocultar en 3 días o menos por
  // no tener plan (la prueba termina, o la gracia dada a los que ya habían
  // vencido). Se manda una sola vez por terapeuta (relatedId = id). Cubre
  // también a quien ya cayó dentro de la ventana de 3 días al desplegarse.
  try {
    const { data: hidingSoon } = await supabase
      .from("therapists")
      .select("id, display_name, trial_ends_at, visible_until, subscription_status, is_published")
      .eq("is_published", true)
      .not("subscription_status", "in", "(active,trialing,past_due)");

    const soonList = (hidingSoon ?? []).filter((t) => {
      const end = Math.max(
        t.trial_ends_at ? new Date(t.trial_ends_at as string).getTime() : 0,
        t.visible_until ? new Date(t.visible_until as string).getTime() : 0
      );
      return end > now && end - now <= 3 * DAY_MS;
    });
    const alreadyHidingNotified = await alreadySentMany(
      supabase,
      "profile_hiding_soon",
      "email",
      soonList.map((t) => t.id as string)
    );

    for (const t of soonList) {
      if (quietHours) break;
      if (alreadyHidingNotified.has(t.id as string)) continue;
      try {
        const end = Math.max(
          t.trial_ends_at ? new Date(t.trial_ends_at as string).getTime() : 0,
          t.visible_until ? new Date(t.visible_until as string).getTime() : 0
        );
        const whenLabel = new Date(end).toLocaleDateString("es-MX", {
          weekday: "long",
          day: "numeric",
          month: "long",
          timeZone: "America/Mexico_City",
        });
        const { subject, html } = profileHidingSoon({ name: t.display_name as string, whenLabel });
        await dispatch({
          supabase,
          type: "profile_hiding_soon",
          relatedId: t.id as string,
          recipientId: t.id as string,
          email: await emailOf(supabase, t.id as string),
          phone: null,
          subject,
          html,
          emailOnly: true,
          push: {
            title: "Tu perfil dejará de ser público",
            body: `Elige un plan antes del ${whenLabel} para seguir visible.`,
            url: "/dashboard?tab=suscripcion",
          },
        });
        sent += 1;
      } catch (err) {
        console.error(`Error en barrido (profile_hiding_soon → therapist ${t.id}):`, err);
      }
    }
  } catch (err) {
    // Si la columna visible_until aún no existe (migración 0048 sin correr),
    // solo se omite este aviso; el resto del barrido sigue.
    console.error("Error en barrido (perfil se oculta pronto):", err);
  }

  // 2c. (2026-11-22) Perfil publicado pero SIN verificar: ya no es público
  // (migración 0050_verificacion_obligatoria). Se avisa una sola vez.
  try {
    const { data: unverified } = await supabase
      .from("therapists")
      .select("id, display_name")
      .eq("is_published", true)
      .neq("verification_status", "verified");
    const unverifiedList = unverified ?? [];
    const unverifiedNotified = await alreadySentMany(
      supabase,
      "profile_hidden_unverified",
      "email",
      unverifiedList.map((t) => t.id as string)
    );
    for (const t of unverifiedList) {
      if (quietHours) break;
      if (unverifiedNotified.has(t.id as string)) continue;
      try {
        const { subject, html } = profileHiddenUnverified({ name: t.display_name as string });
        await dispatch({
          supabase,
          type: "profile_hidden_unverified",
          relatedId: t.id as string,
          recipientId: t.id as string,
          email: await emailOf(supabase, t.id as string),
          phone: null,
          subject,
          html,
          emailOnly: true,
          push: {
            title: "Verifica tu cuenta",
            body: "Tu perfil no es público hasta que verifiquemos tu cédula.",
            url: "/dashboard?tab=perfil",
          },
        });
        sent += 1;
      } catch (err) {
        console.error(`Error en barrido (profile_hidden_unverified → therapist ${t.id}):`, err);
      }
    }
  } catch (err) {
    console.error("Error en barrido (perfil sin verificar):", err);
  }

  // 2d. (2026-11-22) Invitaciones a pacientes importados: se mandan en tandas
  // con tope diario (ver lib/patient-invitations.ts). Lo pendiente de hoy
  // sigue mañana.
  if (!quietHours) {
    try {
      sent += await processPatientInvitations(supabase);
    } catch (err) {
      console.error("Error en barrido (invitaciones a pacientes importados):", err);
    }
    // 2e. (2026-12-18) Felicitación de cumpleaños (solo a quien capturó su fecha de nacimiento).
    try {
      sent += await processBirthdays(supabase);
    } catch (err) {
      console.error("Error en barrido (cumpleaños):", err);
    }
  }

  lap("01-02_prueba_gratis");

  // Correo 3 de onboarding de terapeuta: 10 minutos después de activar la
  // cuenta (checklist + compartir perfil).
  //
  // Tolerancia amplia (3 horas) a propósito: el cron corre vía GitHub
  // Actions cada 15 min, pero GitHub NO garantiza esa puntualidad — las
  // corridas programadas se pueden atrasar o hasta saltarse por completo en
  // momentos de carga alta (documentado por GitHub). Con una ventana de solo
  // 20 min, cualquier atraso mayor perdía el correo para siempre (sin
  // reintento). Como este correo es un empujón suave de onboarding y no algo
  // con fecha límite real, es preferible que llegue unas horas tarde a que
  // no llegue nunca.
  const { data: newTherapists } = await supabase
    .from("therapists")
    .select("id, display_name, slug, created_at, subscription_plan, subscription_status")
    .not("created_at", "is", null);

  checked += newTherapists?.length ?? 0;

  for (const t of newTherapists ?? []) {
    const createdAtMs = new Date(t.created_at as string).getTime();
    const target = createdAtMs + 10 * 60 * 1000;
    if (!isDue(target, 3 * HOUR_MS, now)) continue;

    try {
      const email = await emailOf(supabase, t.id as string);
      const profileUrl = `https://lemy.mx/${t.slug}`;
      const st = await getOnboardingState(supabase, t.id as string);
      const { subject, html } = therapistOnboardingChecklist({
        name: t.display_name as string,
        profileUrl,
        progress: st && st.role === "therapist" ? { done: st.doneCount, total: st.totalCount, nextLabel: st.nextStep?.label ?? null } : null,
        hasGestiona: hasGestionaPlan(t.subscription_plan as string | null, t.subscription_status as string | null),
      });

      await dispatch({
        supabase,
        type: "therapist_onboarding_checklist",
        relatedId: t.id as string,
        recipientId: t.id as string,
        email,
        phone: null,
        subject,
        html,
        emailOnly: true,
      });
      sent += 1;
    } catch (err) {
      console.error(`Error en barrido (therapist_onboarding_checklist → therapist ${t.id}):`, err);
    }
  }

  lap("03_onboarding_checklist");

  // Correo de "invita y ahorra": 3 días después de crear la cuenta, solo a
  // quienes ya tienen suscripción activa (pagada) — recordatorio de su
  // código de referidos. Tolerancia de 1 día porque es un disparador a
  // escala de días, igual que los de renovación.
  const { data: referralCandidates } = await supabase
    .from("therapists")
    .select("id, display_name, slug, created_at")
    .not("created_at", "is", null)
    .eq("subscription_status", "active");

  checked += referralCandidates?.length ?? 0;

  for (const t of referralCandidates ?? []) {
    if (quietHours) break;
    const createdAtMs = new Date(t.created_at as string).getTime();
    const target = createdAtMs + 3 * DAY_MS;
    if (!isDue(target, DAY_MS, now)) continue;

    try {
      const email = await emailOf(supabase, t.id as string);
      const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://lemy.mx";
      const referralLink = `${siteUrl}/api/ref?code=${t.slug}`;
      const { subject, html } = referralInvite({
        name: t.display_name as string,
        referralLink,
      });

      await dispatch({
        supabase,
        type: "referral_invite",
        relatedId: t.id as string,
        recipientId: t.id as string,
        email,
        phone: null,
        subject,
        html,
        emailOnly: true,
      });
      sent += 1;
    } catch (err) {
      console.error(`Error en barrido (referral_invite → therapist ${t.id}):`, err);
    }
  }

  lap("04_invita_y_ahorra");

  // 3 y 4. Renovación de suscripción: 3 días antes (solo correo) y 1 día
  // antes (correo + WhatsApp).
  const { data: activeTherapists } = await supabase
    .from("therapists")
    .select("id, display_name, subscription_plan, subscription_current_period_end")
    .eq("subscription_status", "active")
    .not("subscription_current_period_end", "is", null);

  checked += activeTherapists?.length ?? 0;
  const activePhones = await phonesById(supabase, (activeTherapists ?? []).map((t) => t.id as string));

  for (const t of activeTherapists ?? []) {
    if (quietHours) break;
    const periodEnd = new Date(t.subscription_current_period_end as string).getTime();
    if (now >= periodEnd) continue;

    try {
      const email = await emailOf(supabase, t.id as string);
      const phone = normalizePhone(activePhones.get(t.id as string));

      const target3d = periodEnd - 3 * DAY_MS;
      if (isDue(target3d, DAY_MS, now)) {
        const { subject, html } = renewalReminder({
          name: t.display_name as string,
          daysLeft: 3,
          plan: t.subscription_plan as string | null,
        });
        await dispatch({
          supabase,
          type: "renewal_3d",
          relatedId: t.id as string,
          recipientId: t.id as string,
          email,
          phone: null,
          subject,
          html,
          emailOnly: true,
        });
        sent += 1;
      }

      const target1d = periodEnd - 1 * DAY_MS;
      if (isDue(target1d, DAY_MS, now)) {
        const { subject, html } = renewalReminder({
          name: t.display_name as string,
          daysLeft: 1,
          plan: t.subscription_plan as string | null,
        });
        await dispatch({
          supabase,
          type: "renewal_1d",
          relatedId: t.id as string,
          recipientId: t.id as string,
          email,
          phone,
          subject,
          html,
          whatsappTemplate: "lemy_renewal_1d",
          whatsappParams: [t.display_name as string],
        });
        sent += 1;
      }
    } catch (err) {
      console.error(`Error en barrido (renewal → therapist ${t.id}):`, err);
    }
  }

  lap("05_renovacion");

  // 5 y 6. Recordatorio de sesión para el paciente: 1 día y 1 hora antes.
  const { data: appointments } = await supabase
    .from("appointments")
    .select("id, scheduled_at, meeting_link, patient_id, therapist_id, created_at, cash_confirmed_at")
    .eq("status", "confirmed")
    .gte("scheduled_at", new Date(now - HOUR_MS).toISOString())
    .lte("scheduled_at", new Date(now + 2 * DAY_MS).toISOString());

  checked += appointments?.length ?? 0;

  const patientIds = Array.from(new Set((appointments ?? []).map((a) => a.patient_id as string)));
  const therapistIds = Array.from(new Set((appointments ?? []).map((a) => a.therapist_id as string)));

  const { data: patientProfiles } = patientIds.length
    ? await supabase.from("profiles").select("id, full_name, phone").in("id", patientIds)
    : { data: [] };
  const { data: therapistRows } = therapistIds.length
    ? await supabase.from("therapists").select("id, display_name").in("id", therapistIds)
    : { data: [] };

  const patientById = new Map((patientProfiles ?? []).map((p) => [p.id as string, p]));
  const therapistNameById = new Map(
    (therapistRows ?? []).map((t) => [t.id as string, t.display_name as string])
  );

  for (const a of appointments ?? []) {
    const scheduledAt = new Date(a.scheduled_at as string).getTime();
    if (now >= scheduledAt) continue;

    const patient = patientById.get(a.patient_id as string);
    const therapistName = therapistNameById.get(a.therapist_id as string) ?? "tu terapeuta";

    try {
      const email = await emailOf(supabase, a.patient_id as string);

      for (const [type, offsetMs, whenLabel, waTemplate] of [
        ["appointment_1d", DAY_MS, "mañana", "lemy_appointment_1d"],
        ["appointment_1h", HOUR_MS, "en 1 hora", "lemy_appointment_1h"],
      ] as const) {
        const target = scheduledAt - offsetMs;
        const tolerance = offsetMs === HOUR_MS ? 2 * HOUR_MS : DAY_MS;
        if (!isDue(target, tolerance, now)) continue;

        // Recordatorio de "mañana": si la cita se agendó (o se confirmó, en efectivo) con menos de
        // 24 h de anticipación, ya recibió la confirmación y el recordatorio sería redundante.
        if (type === "appointment_1d") {
          const bookedAt = Math.max(
            Date.parse(a.created_at as string) || 0,
            Date.parse((a.cash_confirmed_at as string | null) ?? "") || 0,
          );
          if (bookedAt && scheduledAt - bookedAt < DAY_MS) continue;
        }

        const { subject, html } = appointmentReminder({
          name: patient?.full_name ?? "paciente",
          otherPartyName: therapistName,
          whenLabel,
          meetingLink: a.meeting_link as string | null,
        });

        await dispatch({
          supabase,
          type,
          relatedId: a.id as string,
          recipientId: a.patient_id as string,
          email,
          phone: normalizePhone(patient?.phone as string | null | undefined),
          subject,
          html,
          whatsappTemplate: waTemplate,
          whatsappParams: [patient?.full_name ?? "paciente", therapistName],
          push:
            type === "appointment_1h"
              ? { title: "Tu sesión es en 1 hora", body: `Con ${therapistName}.`, url: "/dashboard?tab=mis-citas" }
              : undefined,
        });
        sent += 1;

        // El terapeuta no tenía ningún recordatorio de 1h antes — solo el
        // paciente. Es push nomás (sin correo/whatsapp nuevos, por ahora
        // solo se pidió esto): relatedId lleva "_therapist" para no chocar
        // con el dedup del envío de arriba, que usa el mismo (type, related_id).
        if (type === "appointment_1h") {
          await dispatch({
            supabase,
            type: `${type}_therapist`,
            relatedId: a.id as string,
            recipientId: a.therapist_id as string,
            email: null,
            phone: null,
            subject: "",
            html: "",
            push: {
              title: "Tu sesión es en 1 hora",
              body: `Con ${patient?.full_name ?? "tu paciente"}.`,
              url: "/dashboard?tab=citas",
            },
          });
        }
      }
    } catch (err) {
      console.error(`Error en barrido (appointment reminder → appointment ${a.id}):`, err);
    }
  }

  lap("06_recordatorios_de_sesion");

  // 7. Solicitud de reseña al paciente: 2 horas después de que empezó la
  // sesión. Filtramos status="confirmed" (mismo criterio que el
  // recordatorio de arriba) — de paso ya excluye canceladas, pendientes de
  // pago y no-shows, no hace falta un check aparte para "cancelada".
  //
  // Reintento: el `relatedId` de cada envío es el id de LA CITA, así que
  // notification_log no bloquea que se vuelva a pedir en la cita 2, 3, etc.
  // con el mismo terapeuta — se sigue pidiendo en cada sesión siguiente
  // hasta que el paciente deje una reseña una vez (ver `reviewedPairs`),
  // momento en el que se deja de mandar para ese par paciente-terapeuta.
  const REVIEW_OFFSET_MS = 2 * HOUR_MS;
  const REVIEW_TOLERANCE_MS = 6 * HOUR_MS;
  const { data: reviewCandidates } = await supabase
    .from("appointments")
    .select("id, scheduled_at, patient_id, therapist_id")
    // "completed" también: si el terapeuta marca la sesión como realizada
    // antes de que pasen las 2 h, igual se debe pedir la reseña.
    .in("status", ["confirmed", "completed"])
    .gte("scheduled_at", new Date(now - REVIEW_OFFSET_MS - REVIEW_TOLERANCE_MS - HOUR_MS).toISOString())
    .lte("scheduled_at", new Date(now - REVIEW_OFFSET_MS).toISOString());

  checked += reviewCandidates?.length ?? 0;

  const { data: existingReviews } = await supabase.from("reviews").select("patient_id, therapist_id");
  const reviewedPairs = new Set(
    (existingReviews ?? []).map((r) => `${r.patient_id as string}:${r.therapist_id as string}`)
  );

  const reviewPatientIds = Array.from(new Set((reviewCandidates ?? []).map((a) => a.patient_id as string)));
  const { data: reviewPatientProfiles } = reviewPatientIds.length
    ? await supabase.from("profiles").select("id, full_name").in("id", reviewPatientIds)
    : { data: [] };
  const reviewPatientNameById = new Map(
    (reviewPatientProfiles ?? []).map((p) => [p.id as string, p.full_name as string | null])
  );

  const reviewTherapistIds = Array.from(new Set((reviewCandidates ?? []).map((a) => a.therapist_id as string)));
  const { data: reviewTherapistRows } = reviewTherapistIds.length
    ? await supabase.from("therapists").select("id, display_name").in("id", reviewTherapistIds)
    : { data: [] };
  const reviewTherapistNameById = new Map(
    (reviewTherapistRows ?? []).map((t) => [t.id as string, t.display_name as string])
  );

  const siteUrlForReviews = process.env.NEXT_PUBLIC_SITE_URL ?? "https://lemy.mx";

  for (const a of reviewCandidates ?? []) {
    const pairKey = `${a.patient_id as string}:${a.therapist_id as string}`;
    if (reviewedPairs.has(pairKey)) continue;

    const scheduledAt = new Date(a.scheduled_at as string).getTime();
    const target = scheduledAt + REVIEW_OFFSET_MS;
    if (!isDue(target, REVIEW_TOLERANCE_MS, now)) continue;

    try {
      const email = await emailOf(supabase, a.patient_id as string);
      const therapistName = reviewTherapistNameById.get(a.therapist_id as string) ?? "tu terapeuta";
      const { subject, html } = reviewRequest({
        name: reviewPatientNameById.get(a.patient_id as string) ?? "ahí",
        therapistName,
        reviewUrl: `${siteUrlForReviews}/resena/${a.id}`,
      });

      await dispatch({
        supabase,
        type: "review_request",
        relatedId: a.id as string,
        recipientId: a.patient_id as string,
        email,
        phone: null,
        subject,
        html,
        emailOnly: true,
      });
      sent += 1;
    } catch (err) {
      console.error(`Error en barrido (review_request → appointment ${a.id}):`, err);
    }
  }

  lap("07_solicitud_de_resena");

  // 8. Vencimiento de propuestas de cita hechas por el terapeuta (botón
  // "Agendar consulta con este paciente", a petición de Gustavo
  // 2026-09-21): si pasaron 24 horas sin que el paciente acepte o rechace,
  // se cancela sola y se le avisa al terapeuta de que el horario ya quedó
  // libre. No usa isDue/tolerancia como los demás disparadores de arriba —
  // aquí basta con "ya venció", sin ventana de tiempo objetivo.
  const { data: expiredProposals } = await supabase
    .from("appointments")
    .select("id, therapist_id, patient_id, scheduled_at")
    .eq("status", "pending_patient_acceptance")
    .not("patient_acceptance_expires_at", "is", null)
    .lt("patient_acceptance_expires_at", new Date(now).toISOString());

  checked += expiredProposals?.length ?? 0;

  for (const a of expiredProposals ?? []) {
    try {
      const { error } = await supabase
        .from("appointments")
        .update({
          status: "cancelled",
          cancelled_by: "system",
          cancellation_reason: "El paciente no respondió dentro de las 24 horas.",
          cancelled_at: new Date().toISOString(),
        })
        .eq("id", a.id)
        .eq("status", "pending_patient_acceptance");

      if (error) continue;

      const whenLabel = whenLabelForEngine(a.scheduled_at as string);
      const [{ data: therapistRow }, { data: patientProfile }, phones, therapistEmail] = await Promise.all([
        supabase.from("therapists").select("display_name").eq("id", a.therapist_id as string).maybeSingle(),
        supabase.from("profiles").select("full_name").eq("id", a.patient_id as string).maybeSingle(),
        phonesById(supabase, [a.therapist_id as string]),
        emailOf(supabase, a.therapist_id as string),
      ]);

      const therapistName = (therapistRow?.display_name as string | undefined) ?? "tu terapeuta";
      const patientName = (patientProfile?.full_name as string | undefined) ?? "el paciente";

      const { subject, html } = appointmentProposalExpired({ therapistName, patientName, whenLabel });
      await dispatch({
        supabase,
        type: "appointment_proposal_expired_therapist",
        relatedId: a.id as string,
        recipientId: a.therapist_id as string,
        email: therapistEmail,
        phone: normalizePhone(phones.get(a.therapist_id as string)),
        subject,
        html,
        whatsappTemplate: "lemy_appointment_proposal_expired",
        whatsappParams: [therapistName, patientName, whenLabel],
        push: {
          title: "Horario liberado",
          body: `${patientName} no respondió a tiempo — ${whenLabel} ya quedó libre.`,
          url: "/dashboard?tab=citas",
        },
      });
      sent += 1;
    } catch (err) {
      console.error(`Error en barrido (appointment_proposal_expired → appointment ${a.id}):`, err);
    }
  }

  lap("08_propuestas_vencidas");

  // 9. Vencimiento de confirmación del terapeuta — 24 horas, EXCLUSIVO de
  // citas en EFECTIVO (a petición de Gustavo 2026-09-21). Una cita con
  // tarjeta nunca trae therapist_confirmation_expires_at: si se paga, se
  // confirma sola (ver confirmAppointmentAndCreateEvent, disparado desde el
  // webhook de Stripe Connect); si no se paga, tiene su propio plazo mucho
  // más corto (pasos 10 y 11 de aquí abajo). Por eso no hace falta ni
  // tiene sentido reembolsar nada en este paso.
  const { data: expiredConfirmations } = await supabase
    .from("appointments")
    .select("id, therapist_id, patient_id, scheduled_at, payment_status")
    .eq("status", "pending_payment")
    .not("therapist_confirmation_expires_at", "is", null)
    .lt("therapist_confirmation_expires_at", new Date(now).toISOString());

  checked += expiredConfirmations?.length ?? 0;

  for (const a of expiredConfirmations ?? []) {
    try {
      // Defensa por si el webhook de Stripe todavía no alcanza a procesar
      // el pago (hay una ventana de milisegundos entre que se marca
      // payment_status "paid" y que se confirma la cita) — mejor esperar a
      // la siguiente corrida del barrido que cancelar por accidente una
      // cita que sí se pagó.
      if (a.payment_status === "paid") continue;

      const { error } = await supabase
        .from("appointments")
        .update({
          status: "cancelled",
          cancelled_by: "system",
          cancellation_reason: "El terapeuta no confirmó dentro de las 24 horas.",
          cancelled_at: new Date().toISOString(),
        })
        .eq("id", a.id)
        .eq("status", "pending_payment");

      if (error) continue;

      const whenLabel = whenLabelForEngine(a.scheduled_at as string);
      const [{ data: therapistRow }, { data: patientProfile }, therapistPhones, therapistEmail, patientEmail] =
        await Promise.all([
          supabase.from("therapists").select("display_name").eq("id", a.therapist_id as string).maybeSingle(),
          supabase.from("profiles").select("full_name").eq("id", a.patient_id as string).maybeSingle(),
          phonesById(supabase, [a.therapist_id as string]),
          emailOf(supabase, a.therapist_id as string),
          emailOf(supabase, a.patient_id as string),
        ]);

      const therapistName = (therapistRow?.display_name as string | undefined) ?? "tu terapeuta";
      const patientName = (patientProfile?.full_name as string | undefined) ?? "el paciente";

      const forPatient = appointmentConfirmationExpiredPatient({
        patientName,
        therapistName,
        whenLabel,
      });
      await dispatch({
        supabase,
        type: "appointment_confirmation_expired_patient",
        relatedId: a.id as string,
        recipientId: a.patient_id as string,
        email: patientEmail,
        phone: null,
        subject: forPatient.subject,
        html: forPatient.html,
        whatsappTemplate: "lemy_appointment_confirmation_expired_patient",
        whatsappParams: [patientName, therapistName, whenLabel],
      });

      const forTherapist = appointmentConfirmationExpiredTherapist({
        therapistName,
        patientName,
        whenLabel,
      });
      await dispatch({
        supabase,
        type: "appointment_confirmation_expired_therapist",
        relatedId: a.id as string,
        recipientId: a.therapist_id as string,
        email: therapistEmail,
        phone: normalizePhone(therapistPhones.get(a.therapist_id as string)),
        subject: forTherapist.subject,
        html: forTherapist.html,
        whatsappTemplate: "lemy_appointment_confirmation_expired_therapist",
        whatsappParams: [therapistName, patientName, whenLabel],
        push: {
          title: "Cita cancelada — no se confirmó a tiempo",
          body: `${patientName} — ${whenLabel}. El horario ya quedó libre.`,
          url: "/dashboard?tab=citas",
        },
      });
      sent += 1;
    } catch (err) {
      console.error(`Error en barrido (appointment_confirmation_expired → appointment ${a.id}):`, err);
    }
  }

  lap("09_confirmaciones_vencidas");

  // 10. Recordatorio de "¿qué pasó con tu pago?" a los 5 minutos, si una
  // cita con tarjeta todavía no se completa (checkout abandonado, tarjeta
  // rechazada, etc. — a petición de Gustavo 2026-09-21). Se calcula directo
  // desde created_at, sin columna nueva: no hace falta guardar un plazo
  // aparte solo para esto. El dedup normal de dispatch() (por tipo +
  // related_id) evita que se repita en cada corrida del barrido mientras la
  // cita sigue en este estado.
  const PAYMENT_REMINDER_MIN = 5;
  const PAYMENT_RELEASE_MIN = 20;
  const { data: unpaidCandidates } = await supabase
    .from("appointments")
    .select("id, therapist_id, patient_id, scheduled_at, created_at, stripe_checkout_session_id")
    .eq("status", "pending_payment")
    .eq("payment_status", "pending")
    .not("stripe_checkout_session_id", "is", null)
    .lte("created_at", new Date(now - PAYMENT_REMINDER_MIN * 60 * 1000).toISOString());

  checked += unpaidCandidates?.length ?? 0;

  for (const a of unpaidCandidates ?? []) {
    const ageMin = (now - new Date(a.created_at as string).getTime()) / (60 * 1000);
    const whenLabel = whenLabelForEngine(a.scheduled_at as string);

    try {
      if (ageMin < PAYMENT_RELEASE_MIN) {
        // Todavía dentro de la ventana de 20 min — solo el recordatorio
        // suave, la cita sigue viva.
        const [{ data: therapistRow }, { data: patientProfile }, patientEmail] = await Promise.all([
          supabase.from("therapists").select("display_name").eq("id", a.therapist_id as string).maybeSingle(),
          supabase.from("profiles").select("full_name").eq("id", a.patient_id as string).maybeSingle(),
          emailOf(supabase, a.patient_id as string),
        ]);
        const therapistName = (therapistRow?.display_name as string | undefined) ?? "tu terapeuta";
        const patientName = (patientProfile?.full_name as string | undefined) ?? "ahí";

        const { subject, html } = appointmentPaymentReminder({ patientName, therapistName, whenLabel });
        await dispatch({
          supabase,
          type: "appointment_payment_reminder_patient",
          relatedId: a.id as string,
          recipientId: a.patient_id as string,
          email: patientEmail,
          phone: null,
          subject,
          html,
          whatsappTemplate: "lemy_appointment_payment_reminder",
          whatsappParams: [patientName, therapistName, whenLabel],
          push: {
            title: "¿Qué pasó con tu pago?",
            body: `Tu cita con ${therapistName} sigue esperando el pago.`,
            url: "/dashboard?tab=citas",
          },
        });
        sent += 1;
        continue;
      }

      // 11. Ya pasaron los 20 minutos — antes de liberar el horario, se
      // verifica directo con Stripe por si nuestro webhook falló o se
      // retrasó (a petición de Gustavo 2026-09-21, para no cancelarle por
      // error una cita a alguien que sí pagó). Si Stripe dice que sí se
      // pagó, nos autorreparamos confirmando la cita aquí mismo en vez de
      // cancelarla.
      const actuallyPaid = await verifyCheckoutSessionPaid(a.id as string);
      if (actuallyPaid) {
        await supabase.from("appointments").update({ payment_status: "paid" }).eq("id", a.id);
        await confirmAppointmentAndCreateEvent(a.id as string);
        console.error(
          `Webhook de Stripe perdido/retrasado para la cita ${a.id} — se confirmó desde el barrido de respaldo.`
        );
        continue;
      }

      const { error } = await supabase
        .from("appointments")
        .update({
          status: "cancelled",
          cancelled_by: "system",
          cancellation_reason: "El pago con tarjeta no se completó dentro de los 20 minutos.",
          cancelled_at: new Date().toISOString(),
        })
        .eq("id", a.id)
        .eq("status", "pending_payment");

      if (error) continue;

      // Horario liberado: se vence también la pantalla de pago de Stripe para que no se
      // pueda pagar después (14-dic-2026: una paciente pagó 30 min tarde y quedó cobrada sin cita).
      await expireCheckoutSession(a.id as string);

      const [{ data: therapistRow }, { data: patientProfile }, patientEmail] = await Promise.all([
        supabase.from("therapists").select("display_name").eq("id", a.therapist_id as string).maybeSingle(),
        supabase.from("profiles").select("full_name").eq("id", a.patient_id as string).maybeSingle(),
        emailOf(supabase, a.patient_id as string),
      ]);
      const therapistName = (therapistRow?.display_name as string | undefined) ?? "tu terapeuta";
      const patientName = (patientProfile?.full_name as string | undefined) ?? "ahí";

      const { subject, html } = appointmentPaymentAbandonedCancelled({ patientName, therapistName, whenLabel });
      await dispatch({
        supabase,
        type: "appointment_payment_abandoned_patient",
        relatedId: a.id as string,
        recipientId: a.patient_id as string,
        email: patientEmail,
        phone: null,
        subject,
        html,
        whatsappTemplate: "lemy_appointment_payment_abandoned",
        whatsappParams: [patientName, therapistName, whenLabel],
      });
      sent += 1;
    } catch (err) {
      console.error(`Error en barrido (appointment_payment_reminder/abandoned → appointment ${a.id}):`, err);
    }
  }

  lap("10-11_pagos_pendientes");

  // 12. Purga real de cuentas de terapeuta cerradas hace 90+ días (ver
  // dashboard/cerrar-cuenta/actions.ts y 0041) — borra SOLO la credencial de
  // auth.users; profiles/patients/citas/expediente sobreviven a propósito
  // (0041 quitó el cascade), es lo que otros terapeutas o el propio dueño
  // podría necesitar seguir viendo del lado de sus propios pacientes.
  // deleteUser en un usuario ya purgado en una corrida anterior simplemente
  // truena con "not found" — se ignora en silencio, no hay columna aparte
  // para marcar "ya purgado" (no vale la pena el costo de otra migración
  // solo para evitar un intento de más cada 5 min sobre un puñado de filas).
  const RETENTION_DAYS = 90;
  const { data: closedTherapists } = await supabase
    .from("profiles")
    .select("id")
    .eq("role", "therapist")
    .lte("account_closed_at", new Date(now - RETENTION_DAYS * DAY_MS).toISOString())
    .not("account_closed_at", "is", null);

  checked += closedTherapists?.length ?? 0;
  for (const t of closedTherapists ?? []) {
    try {
      await supabase.auth.admin.deleteUser(t.id as string);
    } catch {
      // Ya purgado en una corrida anterior, o algún otro error transitorio
      // — no hay nada más que hacer aquí, se reintenta en la siguiente
      // corrida sin costo real.
    }
  }

  lap("12_purga_de_cuentas");

  // 13. Aviso de inactividad al terapeuta: un paciente sin visitarlo hace
  // ~1 mes, con recordatorio de descargar su expediente por la NOM (a
  // petición de Gustavo 2026-09-22). Se calcula agrupando en memoria (no
  // hay tantas citas en esta escala como para que valga la pena una
  // agregación en SQL) y se deduplica con therapist_patient_dormancy_notices
  // — se vuelve a disparar solo si hay una cita MÁS RECIENTE que el último
  // aviso (o sea, si el paciente volvió y luego se volvió a ausentar).
  const DORMANCY_DAYS = 30;
  const DORMANCY_TOLERANCE_MS = 2 * DAY_MS;
  const { data: relevantAppointments } = await supabase
    .from("appointments")
    .select("therapist_id, patient_id, scheduled_at")
    .in("status", ["confirmed", "completed"])
    .lte("scheduled_at", new Date(now).toISOString());

  const lastSeenByPair = new Map<string, { therapistId: string; patientId: string; lastMs: number }>();
  for (const a of relevantAppointments ?? []) {
    const key = `${a.therapist_id}::${a.patient_id}`;
    const ms = new Date(a.scheduled_at as string).getTime();
    const existing = lastSeenByPair.get(key);
    if (!existing || ms > existing.lastMs) {
      lastSeenByPair.set(key, { therapistId: a.therapist_id as string, patientId: a.patient_id as string, lastMs: ms });
    }
  }

  for (const { therapistId, patientId, lastMs } of lastSeenByPair.values()) {
    if (quietHours) break;
    if (!isDue(lastMs + DORMANCY_DAYS * DAY_MS, DORMANCY_TOLERANCE_MS, now)) continue;
    checked += 1;
    try {
      const { data: notice } = await supabase
        .from("therapist_patient_dormancy_notices")
        .select("notified_at")
        .eq("therapist_id", therapistId)
        .eq("patient_id", patientId)
        .maybeSingle();
      // Ya se avisó para esta MISMA ausencia (el aviso es de después de la
      // última cita) — no se repite.
      if (notice && new Date(notice.notified_at as string).getTime() >= lastMs) continue;

      const [{ data: therapistRow }, { data: patientProfile }] = await Promise.all([
        supabase.from("therapists").select("display_name").eq("id", therapistId).maybeSingle(),
        supabase.from("profiles").select("full_name").eq("id", patientId).maybeSingle(),
      ]);
      const therapistName = (therapistRow?.display_name as string | undefined) ?? "";
      const patientName = (patientProfile?.full_name as string | undefined) ?? "tu paciente";
      const therapistEmail = await emailOf(supabase, therapistId);

      const { subject, html } = patientDormancyNotice({ therapistName, patientName });
      await dispatch({
        supabase,
        type: "patient_dormancy_notice",
        relatedId: `${therapistId}::${patientId}::${lastMs}`,
        recipientId: therapistId,
        email: therapistEmail,
        phone: null,
        subject,
        html,
        emailOnly: true,
      });

      await supabase
        .from("therapist_patient_dormancy_notices")
        .upsert(
          { therapist_id: therapistId, patient_id: patientId, notified_at: new Date().toISOString() },
          { onConflict: "therapist_id,patient_id" }
        );
      sent += 1;
    } catch (err) {
      console.error(`Error en barrido (patient_dormancy_notice → ${therapistId}/${patientId}):`, err);
    }
  }

  lap("13_inactividad_de_pacientes");

  // 14. Resumen mensual: el día 1 de cada mes (hora de Oaxaca), a todo
  // terapeuta con suscripción activa, con lo del mes que acaba de cerrar —
  // a petición de Gustavo (2026-09-27). El cron corre cada 5 min, así que
  // este bloque solo hace algo durante el día 1 completo; relatedId lleva el
  // mes RESUMIDO (no el de envío) para que reintentos el mismo día 1 no
  // dupliquen, y para que nunca choque entre meses distintos.
  const nowOaxacaLocal = new Date(now - OAXACA_UTC_OFFSET_MIN_ENGINE * 60 * 1000);
  if (nowOaxacaLocal.getUTCDate() === 1 && !quietHours) {
    // Límites del mes que se resume (el anterior al actual) y del mes previo
    // a ese, en hora de Oaxaca, expresados como instantes UTC para comparar
    // directo contra scheduled_at/created_at (que están en UTC).
    const oaxacaMidnightUtcMs = (year: number, month0: number, day: number) =>
      Date.UTC(year, month0, day, 0, 0, 0) + OAXACA_UTC_OFFSET_MIN_ENGINE * 60 * 1000;

    const curYear = nowOaxacaLocal.getUTCFullYear();
    const curMonth0 = nowOaxacaLocal.getUTCMonth(); // mes actual, 0-indexado
    const prevMonthStartMs = oaxacaMidnightUtcMs(curYear, curMonth0 - 1, 1);
    const prevMonthEndMs = oaxacaMidnightUtcMs(curYear, curMonth0, 1); // exclusivo
    const prevPrevMonthStartMs = oaxacaMidnightUtcMs(curYear, curMonth0 - 2, 1);

    const summarizedMonthKey = new Date(prevMonthStartMs).toISOString().slice(0, 7); // YYYY-MM
    const monthLabel = monthLabelEsFor(prevMonthStartMs);

    const { data: activeForSummary } = await supabase
      .from("therapists")
      .select("id, display_name")
      .eq("subscription_status", "active");

    checked += activeForSummary?.length ?? 0;

    if (activeForSummary && activeForSummary.length > 0) {
      const therapistIds = activeForSummary.map((t) => t.id as string);

      // Todas las citas de estos terapeutas hasta el fin del mes resumido
      // (sin límite inferior): se necesita el historial completo para saber
      // cuál fue la PRIMERA cita de cada paciente con cada terapeuta (así se
      // define "paciente nuevo" en el resto del código, ver ficha-tabs.tsx),
      // no solo lo que cae dentro del mes.
      const { data: allAppts } = await supabase
        .from("appointments")
        .select("therapist_id, patient_id, scheduled_at, status, price, payment_status")
        .in("therapist_id", therapistIds)
        .lt("scheduled_at", new Date(prevMonthEndMs).toISOString());

      const { data: monthReviews } = await supabase
        .from("reviews")
        .select("therapist_id, rating")
        .in("therapist_id", therapistIds)
        .gte("created_at", new Date(prevMonthStartMs).toISOString())
        .lt("created_at", new Date(prevMonthEndMs).toISOString());

      // Primera cita de cada pareja terapeuta/paciente, para detectar
      // "paciente nuevo este mes".
      const firstApptByPair = new Map<string, number>();
      for (const a of allAppts ?? []) {
        const key = `${a.therapist_id}::${a.patient_id}`;
        const ms = new Date(a.scheduled_at as string).getTime();
        const existing = firstApptByPair.get(key);
        if (existing === undefined || ms < existing) firstApptByPair.set(key, ms);
      }

      type Stats = { completed: number; income: number; cancelled: number };
      const statsFor = (therapistId: string, startMs: number, endMs: number): Stats => {
        let completed = 0;
        let income = 0;
        let cancelled = 0;
        for (const a of allAppts ?? []) {
          if (a.therapist_id !== therapistId) continue;
          const ms = new Date(a.scheduled_at as string).getTime();
          if (ms < startMs || ms >= endMs) continue;
          if (a.status === "completed") {
            completed += 1;
            if (a.payment_status === "paid") income += Number(a.price ?? 0);
          } else if (a.status === "cancelled") {
            cancelled += 1;
          }
        }
        return { completed, income, cancelled };
      };

      const pctChange = (current: number, previous: number): number | null =>
        previous === 0 ? null : Math.round(((current - previous) / previous) * 100);

      for (const t of activeForSummary) {
        const therapistId = t.id as string;
        const relatedId = `${therapistId}-${summarizedMonthKey}`;
        checked += 1;
        try {
          const cur = statsFor(therapistId, prevMonthStartMs, prevMonthEndMs);
          const prev = statsFor(therapistId, prevPrevMonthStartMs, prevMonthStartMs);
          const newPatients = [...firstApptByPair.entries()].filter(
            ([key, ms]) => key.startsWith(`${therapistId}::`) && ms >= prevMonthStartMs && ms < prevMonthEndMs
          ).length;
          const reviewsForTherapist = (monthReviews ?? []).filter((r) => r.therapist_id === therapistId);
          const reviewsAvgRating =
            reviewsForTherapist.length > 0
              ? reviewsForTherapist.reduce((sum, r) => sum + (r.rating as number), 0) / reviewsForTherapist.length
              : null;

          const email = await emailOf(supabase, therapistId);
          const { subject, html } = monthlySummary({
            name: (t.display_name as string) || "ahí",
            monthLabel,
            income: cur.income,
            incomePctChange: pctChange(cur.income, prev.income),
            consultations: cur.completed,
            consultationsPctChange: pctChange(cur.completed, prev.completed),
            newPatients,
            cancellations: cur.cancelled,
            reviewsCount: reviewsForTherapist.length,
            reviewsAvgRating,
          });

          await dispatch({
            supabase,
            type: "monthly_summary",
            relatedId,
            recipientId: therapistId,
            email,
            phone: null,
            subject,
            html,
            emailOnly: true,
          });
          sent += 1;
        } catch (err) {
          console.error(`Error en barrido (monthly_summary → therapist ${therapistId}):`, err);
        }
      }
    }
  }

  lap("14_resumen_mensual");
  console.log("Barrido de notificaciones — milisegundos por sección:", JSON.stringify(timings));

  return { checked, sent, timings };
}

// Mismo cálculo que whenLabelFor en instant.ts (duplicado a propósito, igual
// que ya se hace en otros archivos de este módulo — no vale la pena una
// dependencia cruzada entre engine.ts e instant.ts solo por esto).
const OAXACA_UTC_OFFSET_MIN_ENGINE = 6 * 60;
const WEEKDAY_LABELS_ENGINE = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const MONTH_LABELS_ES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];
// Usada por el resumen mensual: recibe el instante UTC que representa la
// medianoche (hora de Oaxaca) del día 1 de un mes, y devuelve "agosto 2026".
function monthLabelEsFor(utcMs: number) {
  const local = new Date(utcMs - OAXACA_UTC_OFFSET_MIN_ENGINE * 60 * 1000);
  return `${MONTH_LABELS_ES[local.getUTCMonth()]} ${local.getUTCFullYear()}`;
}
function whenLabelForEngine(iso: string) {
  const local = new Date(new Date(iso).getTime() - OAXACA_UTC_OFFSET_MIN_ENGINE * 60 * 1000);
  const weekday = WEEKDAY_LABELS_ENGINE[local.getUTCDay()];
  const d = local.getUTCDate();
  const m = local.getUTCMonth() + 1;
  const hh = String(local.getUTCHours()).padStart(2, "0");
  const mm = String(local.getUTCMinutes()).padStart(2, "0");
  return `${weekday} ${d}/${m} · ${hh}:${mm}`;
}

export { isWhatsAppConfigured };
