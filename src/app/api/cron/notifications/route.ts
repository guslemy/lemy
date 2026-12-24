import { NextResponse, after } from "next/server";
import { runNotificationSweep } from "@/lib/notifications/engine";
import { runDailyHealthReport, recordCronRun } from "@/lib/daily-health";
import { sendCancelReminders } from "@/lib/cancel-reminders";
import { sendOnboardingNudges } from "@/lib/onboarding-nudges";
import { sendTrialUpsell } from "@/lib/trial-upsell";
import { syncGoogleCalendars } from "@/lib/google-sync";
import { expireDueCredits } from "@/lib/lemy-credits";
import { runDailyPipelineReport } from "@/lib/pipeline-report";
import { runSeasonalGreetings } from "@/lib/seasonal-greetings";
import { runStuckFollowups, runHolidayReminders, runActivationChecklistEmails } from "@/lib/therapist-lifecycle";

// Tiempo máximo que puede seguir corriendo el barrido después de responder.
export const maxDuration = 300;

// IMPORTANTE: sin esto, Next.js cachea la respuesta GET de esta ruta de
// forma estática (no detecta req.headers.get(...) como señal dinámica) y
// serviría siempre la misma respuesta vieja en vez de correr el barrido de
// verdad en cada llamada del cron.
export const dynamic = "force-dynamic";

// Disparado cada 15 min por un workflow de GitHub Actions (ver
// .github/workflows/notifications-cron.yml) — antes usaba el Cron nativo de
// Vercel, pero el plan Hobby (gratis) solo permite cron jobs una vez al día,
// y este barrido necesita correr más seguido para el recordatorio de "tu
// sesión es en 1 hora". El workflow manda el mismo header Authorization
// con el secreto guardado en GitHub — así nadie más puede llamar este
// endpoint y disparar notificaciones a mano.
const noStore = { headers: { "Cache-Control": "no-store, max-age=0" } };

export async function GET(req: Request) {
  const authHeader = req.headers.get("authorization");
  if (process.env.CRON_SECRET && authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401, ...noStore });
  }

  // (2026-11-24) El barrido se corre DESPUÉS de responder: cron-job.org corta
  // a los 30 s y reportaba "Timeout" cuando una corrida cargada tardaba más
  // (p. ej. a las 8:00 CDMX, cuando termina el horario de silencio y se
  // procesa lo acumulado), aunque el barrido sí terminaba en Vercel. Así el
  // cron recibe un 200 al instante y el trabajo sigue hasta maxDuration.
  // Los errores y tiempos quedan en los logs de Vercel.
  const cronSource = (req.headers.get("user-agent") ?? "desconocido").slice(0, 80);
  after(async () => {
    await recordCronRun(cronSource);
    // Latido hacia un monitor EXTERNO (Healthchecks.io o similar): si deja de
    // llegar el ping, el monitor te avisa por su cuenta, sin depender de que
    // nadie se dé cuenta. Se configura con HEALTHCHECK_PING_URL en Vercel.
    if (process.env.HEALTHCHECK_PING_URL) {
      try {
        await fetch(process.env.HEALTHCHECK_PING_URL, { signal: AbortSignal.timeout(8000) });
      } catch {
        /* nunca debe tumbar el cron */
      }
    }
    try {
      const result = await runNotificationSweep();
      console.log("Barrido de notificaciones terminado:", JSON.stringify(result));
    } catch (err) {
      console.error("Error en el barrido de notificaciones:", err);
    }
    await sendCancelReminders();
    await sendOnboardingNudges();
    await sendTrialUpsell();
    try {
      console.log("Sync Google → Lemy:", JSON.stringify(await syncGoogleCalendars()));
    } catch (err) {
      console.error("Sync Google → Lemy:", err);
    }
    try {
      const credits = await expireDueCredits();
      if (credits.expired || credits.failed) console.log("Créditos Lemy vencidos:", JSON.stringify(credits));
    } catch (err) {
      console.error("Créditos Lemy: error al vencer:", err);
    }
    // Correo diario del embudo para RevOps (desde las 7:30 CDMX, una vez al día; nunca lanza).
    const pipeline = await runDailyPipelineReport();
    if (pipeline.ran) console.log("Correo diario del embudo enviado");
    // Comunicaciones del ciclo de vida del terapeuta (10:00–20:00 CDMX, una vez al día; nunca lanzan):
    // seguimiento a atorados, recordatorio de festivos y checklist de activación.
    const stuck = await runStuckFollowups();
    if (stuck.sent || stuck.escalated) console.log("Seguimiento a atorados:", JSON.stringify(stuck));
    const holidays = await runHolidayReminders();
    if (holidays.sent) console.log("Recordatorio de festivos:", JSON.stringify(holidays));
    const activation = await runActivationChecklistEmails();
    if (activation.sent) console.log("Checklist de activación:", JSON.stringify(activation));
    // Felicitaciones de Navidad y Año Nuevo (en tandas; se apagan con DISABLE_SEASONAL_GREETINGS=1).
    const greetings = await runSeasonalGreetings();
    if (greetings.sent) console.log("Felicitaciones de temporada:", JSON.stringify(greetings));
    // Conciliación Stripe↔Lemy: una vez al día (se autolimita), nunca lanza.
    const health = await runDailyHealthReport();
    if (health.ran) console.log("Reporte diario de salud:", JSON.stringify(health));
  });
  return NextResponse.json({ ok: true, started: true }, noStore);
}
