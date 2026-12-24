import { createServiceClient } from "@/lib/supabase/service";
import { dispatch, emailOf } from "@/lib/notifications/engine";
import { uuidFromString } from "@/lib/notifications/ids";
import { getResendClient, isResendConfigured, NOTIFICATIONS_FROM_EMAIL, NOTIFICATIONS_REPLY_TO } from "@/lib/resend";
import { loadPipeline, STAGE_LABEL } from "@/lib/pipeline";
import { isTestAccount } from "@/lib/admin-insights";
import { upcomingHolidayGroups } from "@/lib/holidays-mx";
import { getActivationChecklist, isGoogleAccount } from "@/lib/activation-checklist";
import { tutorialUrl } from "@/content/tutoriales";
import type { FollowupKey } from "@/lib/pipeline-stages";
import {
  stuckFollowup,
  stuckAlertDigest,
  holidayReminder,
  activationChecklistEmail,
  STUCK_STEPS_BY_KEY,
  type StuckDigestItem,
  type StuckStep,
} from "@/lib/notifications/lifecycle-templates";

// Comunicaciones automáticas del ciclo de vida del terapeuta. Corren desde el cron entre las 8:00 y las
// 22:00 hora de CDMX (nunca de noche), y nunca lanzan.
//   1. Seguimiento a terapeutas atorados: 1.er correo 1 hora después de quedarse en un paso, 2.º correo al
//      día siguiente y, al 3.er día, aviso al equipo en notificaciones@lemy.mx. (Registro y onboarding
//      ya tienen sus 3 recordatorios propios en la primera hora, 24 h y 36 h: ahí solo se avisa al equipo.)
//   2. Recordatorio de días festivos (solo terapeutas con agenda abierta; una vez al día).
//   3. Checklist de activación: correo 1 día y 2 días después de terminar el onboarding.

const DAY = 24 * 60 * 60 * 1000;
const MX_OFFSET_MS = 6 * 60 * 60 * 1000; // CDMX = UTC-6 fijo (sin horario de verano)
export const ALERTS_EMAIL = "notificaciones@lemy.mx";

function mxClock() {
  const local = new Date(Date.now() - MX_OFFSET_MS);
  const y = local.getUTCFullYear();
  const m = local.getUTCMonth() + 1;
  const d = local.getUTCDate();
  return {
    hour: local.getUTCHours(),
    date: `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
    todayUtcMs: Date.UTC(y, m - 1, d),
  };
}

const inWindow = (hour: number) => hour >= 10 && hour < 20; // festivos
const inDayWindow = (hour: number) => hour >= 8 && hour < 22; // seguimientos y checklist

// Reserva la corrida del día (fila única en notification_log). Devuelve false si ya corrió.
async function claimRun(supabase: ReturnType<typeof createServiceClient>, type: string, key: string, adminId: string) {
  const { error } = await supabase.from("notification_log").insert({
    notification_type: type,
    related_id: uuidFromString(`${type}-${key}`),
    channel: "in_app",
    recipient_id: adminId,
    read_at: new Date().toISOString(),
  });
  return !error;
}

async function firstAdminId(supabase: ReturnType<typeof createServiceClient>) {
  const { data } = await supabase.from("profiles").select("id").eq("role", "admin").limit(1);
  return (data?.[0]?.id as string | undefined) ?? null;
}

// ¿Tiene plan vigente o prueba en curso? (cancelado / pago atrasado / prueba vencida = no)
function hasLiveAccess(t: { subscription_status?: unknown; trial_ends_at?: unknown } | null | undefined, nowMs: number): boolean {
  const st = String(t?.subscription_status ?? "inactive");
  if (st === "active" || st === "trialing") return true;
  if (st === "canceled" || st === "past_due") return false;
  return !!t?.trial_ends_at && new Date(t.trial_ends_at as string).getTime() > nowMs;
}

// Para no saturar: quien recibió OTRO tipo de correo de seguimiento/ventas en las últimas 24 h espera.
// (Recordatorios de onboarding, correos de la prueba gratis, seguimiento a atorados y checklist.)
const NURTURE_TYPE_PREFIXES = ["onboarding_nudge_", "trial_upsell_", "stuck_", "activation_checklist_", "referral_invite"];
async function recentlyContacted(
  supabase: ReturnType<typeof createServiceClient>,
  ids: string[],
  hours = 24,
  ignorePrefixes: string[] = []
) {
  const out = new Set<string>();
  const since = new Date(Date.now() - hours * 3600 * 1000).toISOString();
  for (let i = 0; i < ids.length; i += 100) {
    const { data } = await supabase
      .from("notification_log")
      .select("recipient_id, notification_type")
      .eq("channel", "email")
      .gte("sent_at", since)
      .in("recipient_id", ids.slice(i, i + 100));
    for (const l of data ?? []) {
      const t = String(l.notification_type);
      if (ignorePrefixes.some((p) => t.startsWith(p))) continue;
      if (NURTURE_TYPE_PREFIXES.some((p) => t.startsWith(p))) out.add(l.recipient_id as string);
    }
  }
  return out;
}

// ── 1. Terapeutas atorados ─────────────────────────────────────────────────────────────────────────
const STEP1_AFTER_HOURS = 1; // 1.er correo: 1 hora después de quedarse en el paso
const STEP2_GAP_HOURS = 20; // 2.º correo: al día siguiente (≥ 20 h después del 1.º)
const ESCALATE_AFTER_HOURS = 72; // 3.er día: aviso al equipo
const STUCK_PER_RUN_MAX = 25;

const stuckType = (key: string, step: number) => `stuck_${key}_${step}`;
const STUCK_VIDEO: Partial<Record<FollowupKey, (step: StuckStep) => string>> = {
  sin_documentos: () => "verificacion",
  sin_disponibilidad: () => "disponibilidad",
  sin_primera_cita: (step) => (step === 1 ? "compartir-enlace" : "invitar-pacientes"),
};

export async function runStuckFollowups(): Promise<{ sent: number; escalated: number }> {
  const out = { sent: 0, escalated: 0 };
  try {
    const clock = mxClock();
    if (!inDayWindow(clock.hour)) return out;
    const supabase = createServiceClient();
    const adminId = await firstAdminId(supabase);
    if (!adminId) return out;

    // sync: true para detectar los cambios de paso al momento (si no, solo se verían en el cálculo diario).
    const data = await loadPipeline({ sync: true });
    const candidates = data.rows.filter((r) => r.followupKey);
    if (!candidates.length) return out;

    // Qué correos de seguimiento ya salieron a cada quien (y cuándo).
    const ids = candidates.map((r) => r.id);
    const allTypes = (Object.keys(STUCK_STEPS_BY_KEY) as FollowupKey[]).flatMap((k) => [1, 2].map((s) => stuckType(k, s)));
    const sentAt = new Map<string, number>(); // `${type}:${id}` → ms
    for (let i = 0; i < ids.length; i += 100) {
      const { data: logs } = await supabase
        .from("notification_log")
        .select("recipient_id, notification_type, sent_at")
        .eq("channel", "email")
        .in("recipient_id", ids.slice(i, i + 100))
        .in("notification_type", allTypes);
      for (const l of logs ?? []) sentAt.set(`${l.notification_type}:${l.recipient_id}`, new Date(l.sent_at as string).getTime());
    }
    const recentNudge = await recentlyContacted(supabase, ids, 24, ["stuck_"]);

    const { data: therapistRows } = await supabase.from("therapists").select("id, slug").in("id", ids);
    const slugById = new Map((therapistRows ?? []).map((t) => [t.id as string, (t.slug as string | null) ?? null]));

    const digest: StuckDigestItem[] = [];
    const now = Date.now();

    for (const r of candidates) {
      if (out.sent >= STUCK_PER_RUN_MAX) break;
      const key = r.followupKey as FollowupKey;
      const steps = STUCK_STEPS_BY_KEY[key];
      const s1 = sentAt.get(`${stuckType(key, 1)}:${r.id}`);
      const s2 = sentAt.get(`${stuckType(key, 2)}:${r.id}`);

      // Siguiente paso pendiente (1 → 2), con su espera mínima.
      const hoursInStage = (now - new Date(r.since).getTime()) / 3600000;
      // Un correo de un paso anterior no cuenta: solo los enviados mientras seguía en esta etapa.
      const sinceMs = new Date(r.since).getTime();
      const s1Here = s1 && s1 >= sinceMs ? s1 : undefined;
      const s2Here = s2 && s2 >= sinceMs ? s2 : undefined;
      let step: StuckStep | null = null;
      if (!s1Here && steps.includes(1) && hoursInStage >= STEP1_AFTER_HOURS) step = 1;
      else if (s1Here && !s2Here && steps.includes(2) && now - s1Here >= STEP2_GAP_HOURS * 3600000) step = 2;

      if (!step && !(key !== "sin_plan" && hoursInStage >= ESCALATE_AFTER_HOURS)) continue; // nada que hacer aún
      const email = await emailOf(supabase, r.id);
      if (!email) continue;

      if (step && !recentNudge.has(r.id)) {
        const videoKey = STUCK_VIDEO[key]?.(step);
        const { subject, html } = stuckFollowup({
          key,
          step,
          name: r.name,
          slug: slugById.get(r.id) ?? null,
          videoUrl: videoKey ? tutorialUrl(videoKey) : null,
        });
        await dispatch({
          supabase,
          type: stuckType(key, step),
          relatedId: r.id,
          recipientId: r.id,
          email,
          phone: null,
          subject,
          html,
          emailOnly: true,
        });
        out.sent++;
        if (step === 2) {
          const { data: prof } = await supabase.from("profiles").select("phone").eq("id", r.id).maybeSingle();
          digest.push({ name: r.name, email, phone: (prof?.phone as string | null) ?? null, stage: STAGE_LABEL[r.stage], missing: r.missing ?? "", days: Math.floor(hoursInStage / 24), reason: "segundo_correo" });
        }
        continue;
      }

      // Escalamiento a una persona del equipo: ya recibió todos sus correos y sigue igual a los 3 días.
      const doneAll = steps.every((st) => {
        const at = sentAt.get(`${stuckType(key, st)}:${r.id}`);
        return Boolean(at && at >= sinceMs);
      });
      if (key !== "sin_plan" && doneAll && hoursInStage >= ESCALATE_AFTER_HOURS) {
        const claimed = await claimRun(supabase, "stuck_escalated", `${key}-${r.id}-${sinceMs}`, adminId);
        if (claimed) {
          const { data: prof } = await supabase.from("profiles").select("phone").eq("id", r.id).maybeSingle();
          digest.push({ name: r.name, email, phone: (prof?.phone as string | null) ?? null, stage: STAGE_LABEL[r.stage], missing: r.missing ?? "", days: Math.floor(hoursInStage / 24), reason: "escalar" });
          out.escalated++;
        }
      }
    }

    if (digest.length && isResendConfigured()) {
      const { subject, html } = stuckAlertDigest(digest, clock.date);
      try {
        await getResendClient().emails.send({ from: NOTIFICATIONS_FROM_EMAIL, replyTo: NOTIFICATIONS_REPLY_TO, to: ALERTS_EMAIL, subject, html });
      } catch (err) {
        console.error("Error mandando el aviso de atorados:", err);
      }
    }
  } catch (err) {
    console.error("Error en el seguimiento a terapeutas atorados:", err);
  }
  return out;
}

// ── 2. Días festivos ───────────────────────────────────────────────────────────────────────────────
const HOLIDAY_PER_RUN_MAX = 80;

export async function runHolidayReminders(): Promise<{ sent: number }> {
  const out = { sent: 0 };
  try {
    const clock = mxClock();
    if (!inWindow(clock.hour)) return out;
    const [y] = clock.date.split("-").map(Number);

    // Grupos cuyo primer día cae entre 2 y 5 días a partir de hoy.
    const due = upcomingHolidayGroups(y).filter((g) => {
      const [gy, gm, gd] = g.dates[0].iso.split("-").map(Number);
      const days = Math.round((Date.UTC(gy, gm - 1, gd) - clock.todayUtcMs) / DAY);
      return days >= 2 && days <= 5;
    });
    if (!due.length) return out;

    const supabase = createServiceClient();
    const adminId = await firstAdminId(supabase);
    if (!adminId) return out;

    for (const group of due) {
      if (!(await claimRun(supabase, "holiday_run", `${group.key}-${clock.date}`, adminId))) continue;

      // Terapeutas con agenda abierta: perfil publicado y verificado, con horarios.
      const { data: ths } = await supabase
        .from("therapists")
        .select("id, display_name, subscription_status, trial_ends_at")
        .eq("is_published", true)
        .eq("verification_status", "verified");
      const therapists = (ths ?? []).filter((t) => hasLiveAccess(t, Date.now()));
      if (!therapists.length) continue;
      const ids = therapists.map((t) => t.id as string);

      const [{ data: slots }, { data: blocks }, { data: closed }] = await Promise.all([
        supabase.from("availability_slots").select("therapist_id").in("therapist_id", ids),
        supabase
          .from("therapist_blocked_slots")
          .select("therapist_id, start_at, end_at")
          .in("therapist_id", ids)
          .gte("end_at", new Date().toISOString()),
        supabase.from("profiles").select("id").in("id", ids).or("deactivated_at.not.is.null,account_closed_at.not.is.null"),
      ]);
      const withSlots = new Set((slots ?? []).map((s) => s.therapist_id as string));
      const closedIds = new Set((closed ?? []).map((c) => c.id as string));

      // ¿Ya cerró TODOS los días del grupo? Entonces no hace falta avisarle.
      const dayRanges = group.dates.map((d) => {
        const [dy, dm, dd] = d.iso.split("-").map(Number);
        const start = Date.UTC(dy, dm - 1, dd) + MX_OFFSET_MS;
        return [start, start + DAY] as const;
      });
      const blocksBy = new Map<string, { s: number; e: number }[]>();
      for (const b of blocks ?? []) {
        const arr = blocksBy.get(b.therapist_id as string) ?? [];
        arr.push({ s: new Date(b.start_at as string).getTime(), e: new Date(b.end_at as string).getTime() });
        blocksBy.set(b.therapist_id as string, arr);
      }
      const allClosed = (id: string) =>
        dayRanges.every(([ds, de]) => (blocksBy.get(id) ?? []).some((b) => b.s <= ds && b.e >= de));

      const first = group.dates[0].iso.split("-").map(Number);
      const daysUntil = Math.round((Date.UTC(first[0], first[1] - 1, first[2]) - clock.todayUtcMs) / DAY);

      for (const t of therapists) {
        if (out.sent >= HOLIDAY_PER_RUN_MAX) break;
        const id = t.id as string;
        if (!withSlots.has(id) || closedIds.has(id) || allClosed(id)) continue;
        const email = await emailOf(supabase, id);
        if (!email || isTestAccount(email.toLowerCase(), String(t.display_name ?? "").toLowerCase())) continue;
        const { subject, html } = holidayReminder({ name: String(t.display_name ?? ""), group, daysUntil });
        await dispatch({
          supabase,
          type: "holiday_reminder",
          relatedId: uuidFromString(`holiday-${group.key}-${id}`),
          recipientId: id,
          email,
          phone: null,
          subject,
          html,
          emailOnly: true,
        });
        out.sent++;
      }
    }
  } catch (err) {
    console.error("Error en el recordatorio de días festivos:", err);
  }
  return out;
}

// ── 3. Checklist de activación ───────────────────────────────────────────────────────────────────────
const CHECKLIST_PER_RUN_MAX = 40;

export async function runActivationChecklistEmails(): Promise<{ sent: number }> {
  const out = { sent: 0 };
  try {
    const clock = mxClock();
    if (!inDayWindow(clock.hour)) return out;
    const supabase = createServiceClient();

    const now = Date.now();
    // Solo quien terminó su onboarding hace 1 a 5 días (el campo se llenó en bloque para cuentas
    // anteriores, así que las cuentas viejas quedan fuera por la fecha).
    const { data: rows } = await supabase
      .from("profiles")
      .select("id, full_name, onboarding_completed_at")
      .eq("role", "therapist")
      .is("deactivated_at", null)
      .is("account_closed_at", null)
      .lte("onboarding_completed_at", new Date(now - 1 * DAY).toISOString())
      .gte("onboarding_completed_at", new Date(now - 5 * DAY).toISOString())
      .limit(200);

    const recent = await recentlyContacted(supabase, (rows ?? []).map((r) => r.id as string), 24, ["activation_checklist_"]);
    for (const p of rows ?? []) {
      if (out.sent >= CHECKLIST_PER_RUN_MAX) break;
      const id = p.id as string;
      if (recent.has(id)) continue;
      const ageDays = (now - new Date(p.onboarding_completed_at as string).getTime()) / DAY;
      // Sin plan vigente (cancelado, pago atrasado, prueba vencida) no tiene sentido empujarle pasos de activación.
      const { data: th } = await supabase
        .from("therapists")
        .select("subscription_status, trial_ends_at")
        .eq("id", id)
        .maybeSingle();
      if (!hasLiveAccess(th, now)) continue;
      const email = await emailOf(supabase, id);
      if (!email) continue;

      const { data: prior } = await supabase
        .from("notification_log")
        .select("notification_type, sent_at")
        .eq("recipient_id", id)
        .eq("channel", "email")
        .in("notification_type", ["activation_checklist_1", "activation_checklist_2"]);
      const s1 = (prior ?? []).find((l) => l.notification_type === "activation_checklist_1");
      const s2 = (prior ?? []).find((l) => l.notification_type === "activation_checklist_2");
      // Correo 1 al cumplir 1 día; correo 2 al día siguiente (≥ 20 h después del primero).
      const step: 1 | 2 | null = !s1 ? 1 : !s2 && ageDays >= 2 && now - new Date(s1.sent_at as string).getTime() >= 20 * 3600000 ? 2 : null;
      if (!step) continue;

      const { data: authUser } = await supabase.auth.admin.getUserById(id);
      const items = await getActivationChecklist(supabase, id, isGoogleAccount(authUser?.user));
      if (!items.some((i) => !i.done)) continue; // ya lo completó todo
      const { subject, html } = activationChecklistEmail({ name: String(p.full_name ?? ""), items, step });
      await dispatch({
        supabase,
        type: `activation_checklist_${step}`,
        relatedId: id,
        recipientId: id,
        email,
        phone: null,
        subject,
        html,
        emailOnly: true,
      });
      out.sent++;
    }
  } catch (err) {
    console.error("Error en el checklist de activación:", err);
  }
  return out;
}
