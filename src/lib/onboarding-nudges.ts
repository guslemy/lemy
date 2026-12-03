import { createServiceClient } from "@/lib/supabase/service";
import { dispatch, emailOf } from "@/lib/notifications/engine";
import { uuidFromString } from "@/lib/notifications/ids";
import { onboardingNudge } from "@/lib/notifications/emailTemplates";
import { getOnboardingState } from "@/lib/onboarding";

// "No terminaste de configurar": a quien no terminó el onboarding se le recuerda a
// la hora del registro, a las 24 h y a las 36 h (correos esenciales).
//
// Horario: solo entre 8:00 y 22:00 hora CDMX (igual que el resto de los avisos).
// Si un recordatorio le toca de madrugada NO se pierde: sigue "pendiente" y sale en
// la primera corrida del cron después de las 8:00. Para que no lleguen amontonados,
// por persona sale como máximo UN recordatorio por corrida y debe haber pasado al
// menos 4 horas desde el anterior. Cada uno sale una sola vez (notification_log).
const STAGES: { stage: 1 | 2 | 3; afterHours: number }[] = [
  { stage: 1, afterHours: 1 },
  { stage: 2, afterHours: 24 },
  { stage: 3, afterHours: 36 },
];
const MIN_GAP_MS = 4 * 3600 * 1000;

export async function sendOnboardingNudges(): Promise<number> {
  let sent = 0;
  try {
    const hour = Number(
      new Intl.DateTimeFormat("en-GB", { timeZone: "America/Mexico_City", hour: "2-digit", hourCycle: "h23" }).format(new Date())
    );
    if (hour < 8 || hour >= 22) return 0;

    const supabase = createServiceClient();
    const now = Date.now();
    const { data: rows } = await supabase
      .from("profiles")
      .select("id, role, full_name, created_at")
      .is("onboarding_completed_at", null)
      .is("deactivated_at", null)
      .is("account_closed_at", null)
      .in("role", ["patient", "therapist"])
      .lt("created_at", new Date(now - 1 * 3600 * 1000).toISOString())
      .gt("created_at", new Date(now - 7 * 24 * 3600 * 1000).toISOString())
      .limit(200);
    if (!rows?.length) return 0;

    // Qué recordatorios ya salieron a cada persona.
    const ids = rows.map((r) => r.id as string);
    const { data: logs } = await supabase
      .from("notification_log")
      .select("recipient_id, notification_type, sent_at")
      .in("notification_type", STAGES.map((s) => `onboarding_nudge_${s.stage}`))
      .eq("channel", "email")
      .in("recipient_id", ids);
    const sentBy = new Map<string, { stages: Set<number>; last: number }>();
    for (const l of logs ?? []) {
      const e = sentBy.get(l.recipient_id as string) ?? { stages: new Set<number>(), last: 0 };
      e.stages.add(Number(String(l.notification_type).slice(-1)));
      e.last = Math.max(e.last, new Date(l.sent_at as string).getTime());
      sentBy.set(l.recipient_id as string, e);
    }

    for (const p of rows) {
      const ageH = (now - new Date(p.created_at as string).getTime()) / 3600000;
      const prior = sentBy.get(p.id as string);
      const due = STAGES.find((s) => ageH >= s.afterHours && !prior?.stages.has(s.stage));
      if (!due) continue;
      if (prior && now - prior.last < MIN_GAP_MS) continue;

      const email = await emailOf(supabase, p.id as string);
      if (!email) continue;

      const isTherapist = p.role === "therapist";
      let extra: { doneCount?: number; totalCount?: number; nextLabel?: string } = {};
      if (isTherapist) {
        const st = await getOnboardingState(supabase, p.id as string);
        if (st && !st.blocking) continue; // ya no le falta nada
        extra = { doneCount: st?.doneCount, totalCount: st?.totalCount, nextLabel: st?.nextStep?.label };
      }

      const { subject, html } = onboardingNudge({
        name: (p.full_name as string | null) ?? "",
        isTherapist,
        stage: due.stage,
        ...extra,
      });
      await dispatch({
        supabase,
        type: `onboarding_nudge_${due.stage}`,
        relatedId: uuidFromString(`onboarding-nudge-${due.stage}-${p.id}`),
        recipientId: p.id as string,
        email,
        phone: null,
        subject,
        html,
        emailOnly: true,
      });
      sent++;
    }
  } catch (err) {
    console.error("Error en los recordatorios de onboarding:", err);
  }
  return sent;
}
