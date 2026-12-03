import { createServiceClient } from "@/lib/supabase/service";
import { dispatch, emailOf } from "@/lib/notifications/engine";
import { uuidFromString } from "@/lib/notifications/ids";
import { subscriptionCancelReminder } from "@/lib/notifications/emailTemplates";

// Recordatorio 3 días antes del corte a quien canceló su suscripción (con
// opción de reanudar). Se llama desde el cron; una vez por fecha de corte
// (dedupe por notification_log). Nunca lanza.
export async function sendCancelReminders(): Promise<number> {
  let sent = 0;
  try {
    const supabase = createServiceClient();
    const now = Date.now();
    const { data } = await supabase
      .from("therapists")
      .select("id, display_name, subscription_cancel_at")
      .not("subscription_cancel_at", "is", null)
      .gt("subscription_cancel_at", new Date(now).toISOString())
      .lte("subscription_cancel_at", new Date(now + 3 * 24 * 3600 * 1000).toISOString());

    for (const t of data ?? []) {
      const cancelAt = t.subscription_cancel_at as string;
      const endLabel = new Date(cancelAt).toLocaleDateString("es-MX", {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "America/Mexico_City",
      });
      const email = await emailOf(supabase, t.id as string);
      const { subject, html } = subscriptionCancelReminder({
        name: (t.display_name as string | null) ?? "",
        endLabel,
      });
      await dispatch({
        supabase,
        type: "subscription_cancel_reminder",
        relatedId: uuidFromString(`cancel-reminder-${t.id}-${cancelAt}`),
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
    console.error("Error en los recordatorios de cancelación:", err);
  }
  return sent;
}
