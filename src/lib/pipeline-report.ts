import { createServiceClient } from "@/lib/supabase/service";
import { dispatch, emailOf } from "@/lib/notifications/engine";
import { uuidFromString } from "@/lib/notifications/ids";
import { getResendClient, isResendConfigured, NOTIFICATIONS_FROM_EMAIL, NOTIFICATIONS_REPLY_TO } from "@/lib/resend";
import { loadPipeline, recentStageChanges, STAGES, STAGE_LABEL } from "@/lib/pipeline";

// Correo diario del embudo para RevOps (distinto del correo de salud, que es para producto).
// Se manda una vez al día, desde las 7:30 CDMX, a todos los admins y a notificaciones@lemy.mx.
// La corrida se "reserva" con una fila única en notification_log, igual que el correo de salud.
// Nunca lanza. Cuentas de prueba: nunca entran.

const RUN_TYPE = "daily_pipeline_run";
const REPORT_TYPE = "daily_pipeline_report";
const EXTRA_RECIPIENTS = ["notificaciones@lemy.mx"];

function cdmxNow() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Mexico_City",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")), minute: Number(get("minute")) };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const pct = (done: number, of: number) => (of > 0 ? `${Math.round((done / of) * 100)}%` : "—");

export async function buildPipelineReport() {
  const data = await loadPipeline({ sync: true });
  const changes = await recentStageChanges(24);
  const name = new Map(data.rows.map((r) => [r.id, r.name || "Sin nombre"]));
  const idx = (k: string) => STAGES.findIndex((s) => s.key === k);
  const nameOf = (id: unknown) => esc(name.get(String(id)) ?? "Terapeuta");
  const label = (k: unknown) => STAGE_LABEL[String(k)] ?? String(k);

  const advanced = changes.filter((c) => c.to_stage !== "salida" && c.from_stage !== "salida" && idx(String(c.to_stage)) > idx(String(c.from_stage)));
  const exits = changes.filter((c) => c.to_stage === "salida");
  const comebacks = changes.filter((c) => c.from_stage === "salida" && c.to_stage !== "salida");
  const stuck = data.rows.filter((r) => r.stuck).sort((a, b) => b.daysInStage - a.daysInStage);
  const risk = data.rows.filter((r) => r.atRisk);
  const k = data.kpis;

  const list = (items: string[], empty: string) =>
    items.length
      ? `<ul style="padding-left: 18px; margin: 0; font-size: 14px;">${items.map((i) => `<li style="margin: 4px 0;">${i}</li>`).join("")}</ul>`
      : `<p style="margin: 0; font-size: 14px; color: #7C877F;">${empty}</p>`;
  const h = (t: string) => `<h3 style="margin: 22px 0 6px; font-size: 15px;">${t}</h3>`;

  const { date } = cdmxNow();
  const cutLabel = new Date(data.generatedAt).toLocaleString("es-MX", { dateStyle: "short", timeStyle: "short", timeZone: "America/Mexico_City" }) + " (hora CDMX)";
  const body = `
    ${h("Cifras de la semana")}
    ${list(
      [
        `Registros nuevos (7 días): <strong>${k.newRegistrations.cur}</strong> (semana anterior: ${k.newRegistrations.prev})`,
        `Verificados en 7 días: <strong>${pct(k.verifiedIn7.done, k.verifiedIn7.of)}</strong> (${k.verifiedIn7.done} de ${k.verifiedIn7.of})`,
        `Activados en 14 días: <strong>${pct(k.activatedIn14.done, k.activatedIn14.of)}</strong> (${k.activatedIn14.done} de ${k.activatedIn14.of})`,
        `Prueba a pago: <strong>${pct(k.trialToPaid.done, k.trialToPaid.of)}</strong> (${k.trialToPaid.done} de ${k.trialToPaid.of})`,
        `Clientes activos (con primer cobro real): <strong>${k.activeClients}</strong>${k.pastDueClients ? ` · ${k.pastDueClients} con pago atrasado` : ""}${k.complimentaryClients ? ` · ${k.complimentaryClients} de cortesía sin cobro` : ""} · Embajadores: ${k.ambassadors}`,
      ],
      ""
    )}
    ${h("Dónde está cada terapeuta hoy")}
    ${list(STAGES.map((s) => `${s.label}: <strong>${data.counts[s.key] ?? 0}</strong>`), "")}
    <p style="margin: 6px 0 0; font-size: 12px; color: #7C877F;">Corte: ${cutLabel}. El panel de Insights usa los mismos números; si lo abres más tarde pueden cambiar porque se recalcula en vivo.</p>
    ${h(`Avanzaron en las últimas 24 h (${advanced.length})`)}
    ${list(advanced.map((c) => `${nameOf(c.therapist_id)}: ${label(c.from_stage)} → <strong>${label(c.to_stage)}</strong>`), "Nadie cambió de etapa.")}
    ${h(`Regresaron tras salir (${comebacks.length})`)}
    ${list(comebacks.map((c) => `${nameOf(c.therapist_id)}: volvió a <strong>${label(c.to_stage)}</strong>`), "Ninguna resurrección.")}
    ${h(`Salidas en las últimas 24 h (${exits.length}) · En etapa Salida hoy: ${data.counts.salida ?? 0}`)}
    ${list(exits.map((c) => `${nameOf(c.therapist_id)} — ${esc(String((c.details as Record<string, unknown> | null)?.motivo ?? "sin motivo"))}`), "Ninguna salida.")}
    ${h(`⚠️ Atorados (${stuck.length})`)}
    ${list(stuck.slice(0, 25).map((r) => `${esc(r.name || "Sin nombre")} — ${esc(r.stuck ?? "")} (${r.daysInStage} d en ${STAGE_LABEL[r.stage]})`), "Nadie está atorado.")}
    ${stuck.length > 25 ? `<p style="font-size: 13px; color: #7C877F;">… y ${stuck.length - 25} más en el panel.</p>` : ""}
    ${h(`⚠️ Clientes en riesgo (${risk.length})`)}
    ${list(risk.map((r) => `${esc(r.name || "Sin nombre")} — ${esc(r.atRisk ?? "")}`), "Ningún cliente en riesgo.")}
    <p style="margin: 26px 0 0;"><a href="https://lemy.mx/dashboard/admin?tab=insights" style="display: inline-block; background: #21382b; color: #ffffff; padding: 11px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;">Abrir el embudo →</a></p>`;

  const html = `<div style="font-family: Arial, sans-serif; color: #21382b; max-width: 600px; margin: 0 auto; padding: 24px;">
    <h2 style="margin: 0 0 4px;">Embudo de terapeutas</h2>
    <p style="margin: 0; color: #7C877F; font-size: 13px;">${date} · sin cuentas de prueba</p>
    ${body}
  </div>`;
  const subject = `Embudo de Lemy — ${advanced.length} avanzaron, ${stuck.length} atorados`;
  return { subject, html, stuck: stuck.length, advanced: advanced.length };
}

export async function runDailyPipelineReport(): Promise<{ ran: boolean }> {
  try {
    const { date, hour, minute } = cdmxNow();
    if (hour < 7 || (hour === 7 && minute < 30)) return { ran: false };

    const supabase = createServiceClient();
    const { data: admins } = await supabase.from("profiles").select("id").eq("role", "admin");
    const adminIds = (admins ?? []).map((a) => a.id as string);
    if (!adminIds.length) return { ran: false };

    const { error: claimErr } = await supabase.from("notification_log").insert({
      notification_type: RUN_TYPE,
      related_id: uuidFromString(`${RUN_TYPE}-${date}`),
      channel: "in_app",
      recipient_id: adminIds[0],
      read_at: new Date().toISOString(),
    });
    if (claimErr) return { ran: false }; // ya corrió hoy

    const { subject, html } = await buildPipelineReport();

    for (const adminId of adminIds) {
      const email = await emailOf(supabase, adminId);
      if (!email) continue;
      await dispatch({
        supabase,
        type: REPORT_TYPE,
        relatedId: uuidFromString(`${REPORT_TYPE}-${date}-${adminId}`),
        recipientId: adminId,
        email,
        phone: null,
        subject,
        html,
        emailOnly: true,
      });
    }
    // Buzón compartido (no es una cuenta de Lemy): se manda directo.
    if (isResendConfigured()) {
      for (const to of EXTRA_RECIPIENTS) {
        try {
          await getResendClient().emails.send({ from: NOTIFICATIONS_FROM_EMAIL, replyTo: NOTIFICATIONS_REPLY_TO, to, subject, html });
        } catch (err) {
          console.error(`Error mandando el correo del embudo a ${to}:`, err);
        }
      }
    }
    return { ran: true };
  } catch (err) {
    console.error("Error en el correo diario del embudo:", err);
    return { ran: false };
  }
}
