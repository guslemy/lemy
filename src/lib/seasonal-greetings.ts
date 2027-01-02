import { createServiceClient } from "@/lib/supabase/service";
import { emailOf } from "@/lib/notifications/engine";
import { getResendClient, isResendConfigured, NOTIFICATIONS_FROM_EMAIL, NOTIFICATIONS_REPLY_TO } from "@/lib/resend";
import { isTestAccount } from "@/lib/admin-insights";
import { emailIsSuppressed } from "@/lib/email-suppression";
import { seasonalGreeting, type GreetingAudience, type GreetingOccasion } from "@/lib/notifications/greetings-templates";

// Felicitaciones de Navidad y Año Nuevo (2026), aprobadas por Gustavo.
// Corren desde el cron (cada 15 min), en tandas, para respetar el límite diario de Resend (100 correos
// por día UTC en el plan gratis). Cada persona recibe cada felicitación UNA sola vez (se reserva la fila
// en notification_log antes de enviar). Apagar todo: variable de entorno DISABLE_SEASONAL_GREETINGS=1.

const MX_OFFSET_H = 6; // CDMX = UTC-6 fijo
const cdmx = (month: number, day: number, hour: number, minute = 0) =>
  Date.UTC(2026, month - 1, day, hour + MX_OFFSET_H, minute);

type Campaign = {
  key: string; // notification_type
  occasion: GreetingOccasion;
  audience: GreetingAudience;
  startMs: number;
  untilMs: number; // después de esto ya no se manda (una felicitación tardía no tiene sentido)
};

const CAMPAIGNS: Campaign[] = [
  { key: "greeting_navidad_2026_therapist", occasion: "navidad", audience: "therapist", startMs: cdmx(12, 24, 17, 30), untilMs: cdmx(12, 25, 21) },
  { key: "greeting_navidad_2026_patient", occasion: "navidad", audience: "patient", startMs: cdmx(12, 25, 10), untilMs: cdmx(12, 26, 10) },
  { key: "greeting_anio_nuevo_2027_therapist", occasion: "anio_nuevo", audience: "therapist", startMs: cdmx(12, 31, 10), untilMs: Date.UTC(2027, 0, 1, 12 + MX_OFFSET_H) },
  { key: "greeting_anio_nuevo_2027_patient", occasion: "anio_nuevo", audience: "patient", startMs: Date.UTC(2027, 0, 1, 10 + MX_OFFSET_H), untilMs: Date.UTC(2027, 0, 2, 12 + MX_OFFSET_H) },
];

const PER_RUN_MAX = 20; // tanda por corrida (cada 15 min)
const DAILY_EMAIL_CAP = 85; // tope de correos en el día UTC (el límite de Resend es 100; el resto es margen)
const SEND_GAP_MS = 700; // Resend permite ~2 envíos por segundo
const MX_HOURS = { from: 9, to: 21 }; // nunca de madrugada ni muy noche

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function runSeasonalGreetings(): Promise<{ sent: number; skipped: number }> {
  const out = { sent: 0, skipped: 0 };
  try {
    if (process.env.DISABLE_SEASONAL_GREETINGS === "1" || !isResendConfigured()) return out;
    const now = Date.now();
    const mxHour = new Date(now - MX_OFFSET_H * 3600000).getUTCHours();
    if (mxHour < MX_HOURS.from || mxHour >= MX_HOURS.to) return out;

    const active = CAMPAIGNS.filter((c) => now >= c.startMs && now <= c.untilMs);
    if (!active.length) return out;

    const supabase = createServiceClient();

    // Correos ya enviados hoy (día UTC, que es como cuenta Resend).
    const utcMidnight = new Date(now);
    utcMidnight.setUTCHours(0, 0, 0, 0);
    const { count: usedToday } = await supabase
      .from("notification_log")
      .select("id", { count: "exact", head: true })
      .eq("channel", "email")
      .gte("sent_at", utcMidnight.toISOString());
    let budget = Math.min(PER_RUN_MAX, DAILY_EMAIL_CAP - (usedToday ?? 0));
    if (budget <= 0) return out;

    for (const c of active) {
      if (budget <= 0) break;

      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, full_name, email_whatsapp_enabled, is_imported, imported_claimed_at")
        .eq("role", c.audience)
        .is("deactivated_at", null)
        .is("account_closed_at", null)
        .limit(1000);
      const candidates = (profiles ?? []).filter(
        (p) => p.email_whatsapp_enabled !== false && !(p.is_imported && !p.imported_claimed_at)
      );
      if (!candidates.length) continue;

      // Quién ya la recibió (o ya se reservó).
      const done = new Set<string>();
      const ids = candidates.map((p) => p.id as string);
      for (let i = 0; i < ids.length; i += 100) {
        const { data } = await supabase
          .from("notification_log")
          .select("related_id")
          .eq("notification_type", c.key)
          .eq("channel", "email")
          .in("related_id", ids.slice(i, i + 100));
        for (const r of data ?? []) done.add(r.related_id as string);
      }

      for (const p of candidates) {
        if (budget <= 0) break;
        const id = p.id as string;
        if (done.has(id)) continue;

        const email = await emailOf(supabase, id);
        const name = String(p.full_name ?? "");
        if (!email || isTestAccount(email.toLowerCase(), name.toLowerCase()) || (await emailIsSuppressed(supabase, email))) {
          out.skipped++;
          continue;
        }

        // Reserva primero (si dos corridas se cruzan, solo una gana).
        const { error: claimErr } = await supabase.from("notification_log").insert({
          notification_type: c.key,
          related_id: id,
          channel: "email",
          recipient_id: id,
        });
        if (claimErr) continue;

        const { subject, html } = seasonalGreeting({ occasion: c.occasion, audience: c.audience, name });
        let failed: string | null = null;
        let stopRun = false;
        try {
          const res = (await getResendClient().emails.send({
            from: NOTIFICATIONS_FROM_EMAIL,
            replyTo: NOTIFICATIONS_REPLY_TO,
            to: email,
            subject,
            html,
          })) as { error?: { name?: string; message?: string; statusCode?: number } | null };
          if (res?.error) {
            failed = `${res.error.name ?? "error"}: ${res.error.message ?? ""}`;
            // Límite diario o de velocidad: se libera la reserva y se reintenta en la próxima corrida.
            if (res.error.statusCode === 429 || /quota|rate/i.test(res.error.name ?? "")) stopRun = true;
          }
        } catch (err) {
          failed = String(err);
          stopRun = true;
        }

        if (failed) {
          console.error(`Felicitación ${c.key} → ${id} falló: ${failed}`);
          if (stopRun) {
            await supabase
              .from("notification_log")
              .delete()
              .eq("notification_type", c.key)
              .eq("related_id", id)
              .eq("channel", "email");
            return out;
          }
          out.skipped++; // dirección rebotada u otro error definitivo: no se reintenta
          continue;
        }

        out.sent++;
        budget--;
        try {
          await supabase.from("email_log").insert({
            recipient_id: id,
            recipient_email: email,
            notification_type: c.key,
            subject,
            html,
          });
        } catch {
          /* el historial nunca debe frenar el envío */
        }
        await sleep(SEND_GAP_MS);
      }
    }
  } catch (err) {
    console.error("Error en las felicitaciones de temporada:", err);
  }
  return out;
}
