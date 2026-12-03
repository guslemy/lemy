import { createServiceClient } from "@/lib/supabase/service";
import { getStripe } from "@/lib/stripe";
import { dispatch, emailOf } from "@/lib/notifications/engine";
import { uuidFromString } from "@/lib/notifications/ids";

// Conciliación diaria Stripe ↔ Lemy. Corre dentro del cron de notificaciones, una
// sola vez al día (después de las 7:00 CDMX): se "reserva" la corrida insertando
// una fila en notification_log (única por tipo+fecha), así que aunque el cron
// corra cada 15 min no se repite. Solo manda correo a los admins si encuentra
// algo; sin problemas, no molesta. Nunca lanza.

const TYPE = "reconciliation_run";
const ALERT_TYPE = "reconciliation_alert";

function cdmxNow() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Mexico_City",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")) };
}

// Estado de Stripe → estado que debería tener Lemy.
function expectedStatus(stripeStatus: string): string {
  if (stripeStatus === "active" || stripeStatus === "trialing" || stripeStatus === "past_due") return stripeStatus;
  return "canceled"; // canceled, unpaid, incomplete_expired
}

export async function runDailyReconciliation(): Promise<{ ran: boolean; issues: number }> {
  try {
    const { date, hour } = cdmxNow();
    if (hour < 7) return { ran: false, issues: 0 };

    const supabase = createServiceClient();
    const { data: admins } = await supabase.from("profiles").select("id").eq("role", "admin");
    const adminIds = (admins ?? []).map((a) => a.id as string);
    if (!adminIds.length) return { ran: false, issues: 0 };

    // Reserva atómica de la corrida de hoy.
    const { error: claimErr } = await supabase.from("notification_log").insert({
      notification_type: TYPE,
      related_id: uuidFromString(`${TYPE}-${date}`),
      channel: "in_app",
      recipient_id: adminIds[0],
      read_at: new Date().toISOString(),
    });
    if (claimErr) return { ran: false, issues: 0 }; // ya corrió hoy (o no se pudo reservar)

    const issues: string[] = [];
    const stripe = getStripe();

    // 1) Cada terapeuta con suscripción: ¿coincide el estado en Lemy con el de Stripe?
    const { data: therapists } = await supabase
      .from("therapists")
      .select("id, display_name, subscription_status, stripe_billing_subscription_id, is_published");
    const byId = new Map((therapists ?? []).map((t) => [t.id as string, t]));
    const knownSubIds = new Set<string>();

    for (const t of therapists ?? []) {
      const subId = t.stripe_billing_subscription_id as string | null;
      const name = (t.display_name as string | null) || (t.id as string);
      if (!subId) {
        if (t.subscription_status === "active" || t.subscription_status === "past_due") {
          issues.push(`${name}: figura "${t.subscription_status}" en Lemy pero no tiene suscripción de Stripe asociada.`);
        }
        continue;
      }
      knownSubIds.add(subId);
      try {
        const sub = await stripe.subscriptions.retrieve(subId);
        const expected = expectedStatus(sub.status);
        if (expected !== t.subscription_status) {
          issues.push(`${name}: en Stripe está "${sub.status}" y en Lemy "${t.subscription_status}".`);
        }
      } catch (err) {
        const status = (err as { statusCode?: number })?.statusCode;
        if (status === 404) {
          if (t.subscription_status === "active" || t.subscription_status === "trialing" || t.subscription_status === "past_due") {
            issues.push(`${name}: su suscripción ya no existe en Stripe pero en Lemy figura "${t.subscription_status}".`);
          }
        } else {
          issues.push(`${name}: no pude consultar su suscripción en Stripe (${(err as Error).message}).`);
        }
      }
    }

    // 2) Suscripciones vigentes en Stripe que Lemy no conoce (cobros a alguien sin cuenta ligada).
    try {
      const live = await stripe.subscriptions.list({ status: "all", limit: 100 }).autoPagingToArray({ limit: 1000 });
      for (const s of live) {
        if (!["active", "trialing", "past_due"].includes(s.status)) continue;
        const owner = s.metadata?.lemy_user_id as string | undefined;
        if (!knownSubIds.has(s.id) && !(owner && byId.has(owner))) {
          issues.push(`Stripe tiene la suscripción ${s.id} (${s.status}) que no está ligada a ningún terapeuta de Lemy.`);
        }
      }
    } catch (err) {
      issues.push(`No pude revisar las suscripciones de Stripe: ${(err as Error).message}`);
    }

    // 3) Salud de correo: uso del plan gratis de Resend (100/día, 3,000/mes).
    let emails24h = 0;
    let emailsMonth = 0;
    try {
      const since24 = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
      const monthStart = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();
      const [{ count: c1 }, { count: c2 }] = await Promise.all([
        supabase.from("email_log").select("id", { count: "exact", head: true }).gte("sent_at", since24),
        supabase.from("email_log").select("id", { count: "exact", head: true }).gte("sent_at", monthStart),
      ]);
      emails24h = c1 ?? 0;
      emailsMonth = c2 ?? 0;
      if (emails24h >= 80) issues.push(`Correos en las últimas 24 h: ${emails24h} (el plan gratis de Resend permite 100 al día).`);
      if (emailsMonth >= 2400) issues.push(`Correos en los últimos 30 días: ${emailsMonth} (el plan gratis permite 3,000 al mes).`);
    } catch {
      /* mejor esfuerzo */
    }

    if (!issues.length) return { ran: true, issues: 0 };

    const items = issues.map((i) => `<li style="margin: 6px 0;">${i.replace(/</g, "&lt;")}</li>`).join("");
    const subject = `Lemy: ${issues.length} ${issues.length === 1 ? "cosa por revisar" : "cosas por revisar"} en la conciliación de hoy`;
    const html = `<div style="font-family: Arial, sans-serif; color: #21382b; max-width: 560px; margin: 0 auto; padding: 24px;">
      <h2 style="margin: 0 0 12px;">Conciliación diaria (${date})</h2>
      <p>Esto no cuadra entre Stripe y Lemy, o está cerca de un límite:</p>
      <ul style="padding-left: 18px;">${items}</ul>
      <p style="font-size: 13px; color: #7C877F;">Correos de las últimas 24 h: ${emails24h} · últimos 30 días: ${emailsMonth}. Las acciones de admin quedan en la pestaña Bitácora.</p>
    </div>`;

    for (const adminId of adminIds) {
      const email = await emailOf(supabase, adminId);
      if (!email) continue;
      await dispatch({
        supabase,
        type: ALERT_TYPE,
        relatedId: uuidFromString(`${ALERT_TYPE}-${date}-${adminId}`),
        recipientId: adminId,
        email,
        phone: null,
        subject,
        html,
        emailOnly: true,
      });
    }
    return { ran: true, issues: issues.length };
  } catch (err) {
    console.error("Error en la conciliación diaria:", err);
    return { ran: false, issues: 0 };
  }
}
