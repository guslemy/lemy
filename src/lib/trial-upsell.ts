import { createServiceClient } from "@/lib/supabase/service";
import { dispatch, emailOf } from "@/lib/notifications/engine";
import { uuidFromString } from "@/lib/notifications/ids";
import { trialUpsell } from "@/lib/notifications/emailTemplates";

// Correos durante la prueba de 15 días (día 3, 7 y 12), cada uno con una función de Gestiona.
// Solo a quien sigue en prueba (sin plan activo). Cada etapa sale una vez y solo dentro de una
// ventana de 2 días tras su fecha, para no mandar varios de golpe a cuentas que ya van avanzadas.
// Horario 8:00–22:00 CDMX.
const STAGES: { stage: 1 | 2 | 3; day: number }[] = [
  { stage: 1, day: 3 },
  { stage: 2, day: 7 },
  { stage: 3, day: 12 },
];
const TRIAL_DAYS = 15;
const DAY = 24 * 3600 * 1000;

export async function sendTrialUpsell(): Promise<number> {
  let sent = 0;
  try {
    const hour = Number(
      new Intl.DateTimeFormat("en-GB", { timeZone: "America/Mexico_City", hour: "2-digit", hourCycle: "h23" }).format(new Date())
    );
    if (hour < 8 || hour >= 22) return 0;
    const supabase = createServiceClient();
    const now = Date.now();
    const { data: rows } = await supabase
      .from("therapists")
      .select("id, display_name, trial_ends_at")
      .neq("subscription_status", "active")
      .gt("trial_ends_at", new Date(now).toISOString())
      .lt("trial_ends_at", new Date(now + TRIAL_DAYS * DAY).toISOString())
      .limit(300);
    for (const t of rows ?? []) {
      const dayN = (now - (new Date(t.trial_ends_at as string).getTime() - TRIAL_DAYS * DAY)) / DAY;
      const due = STAGES.find((s) => dayN >= s.day && dayN < s.day + 2);
      if (!due) continue;
      const relatedId = uuidFromString(`trial-upsell-${due.stage}-${t.id}`);
      const { data: already } = await supabase
        .from("notification_log")
        .select("recipient_id")
        .eq("notification_type", `trial_upsell_${due.stage}`)
        .eq("channel", "email")
        .eq("recipient_id", t.id as string)
        .limit(1);
      if (already?.length) continue;
      const email = await emailOf(supabase, t.id as string);
      if (!email) continue;
      const { subject, html } = trialUpsell({ name: (t.display_name as string) ?? "", stage: due.stage });
      await dispatch({
        supabase,
        type: `trial_upsell_${due.stage}`,
        relatedId,
        recipientId: t.id as string,
        email,
        phone: null,
        subject,
        html,
        emailOnly: true,
      });
      sent++;
    }
  } catch (err) {
    console.error("Error en los correos de la prueba:", err);
  }
  return sent;
}
