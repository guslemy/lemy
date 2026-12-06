import { createServiceClient } from "@/lib/supabase/service";
import { getStripe } from "@/lib/stripe";
import { dispatch, emailOf } from "@/lib/notifications/engine";
import { uuidFromString } from "@/lib/notifications/ids";

// "Salud del entorno de Lemy": UN solo correo diario a los admins que junta
// todas las revisiones (conciliación Stripe↔Lemy, límites de correo, latido del
// cron, verificaciones pendientes, onboarding atascado y actividad de las últimas
// 24 h). Corre una vez al día (después de las 7:00 CDMX) desde el cron de
// notificaciones: la corrida se "reserva" con una fila única en notification_log.
// Nunca lanza.

const RUN_TYPE = "daily_health_run";
const REPORT_TYPE = "daily_health_report";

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

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

function expectedStatus(stripeStatus: string): string {
  // Debe reflejar mapStripeStatus del webhook: en Lemy "trialing" se guarda como "active".
  if (stripeStatus === "active" || stripeStatus === "trialing") return "active";
  if (stripeStatus === "past_due" || stripeStatus === "unpaid") return "past_due";
  if (stripeStatus === "canceled" || stripeStatus === "incomplete_expired") return "canceled";
  return "inactive";
}

type Section = { title: string; ok: boolean; lines: string[] };

export async function recordCronRun(source?: string) {
  try {
    const sb = createServiceClient();
    const { error } = await sb.from("cron_runs").insert({ source: source ?? null });
    // Si la migración 0062 aún no está corrida, registra sin el origen.
    if (error) await sb.from("cron_runs").insert({});
  } catch {
    /* mejor esfuerzo */
  }
}

export type HealthSection = Section;

// Junta todas las revisiones. La usan tanto el correo diario como la pestaña
// "Salud" del admin (que la calcula al abrirla).
export async function collectHealthSections(supabase: ReturnType<typeof createServiceClient>, opts?: { pruneCronRuns?: boolean }): Promise<Section[]> {
    const now = Date.now();
    const since24 = new Date(now - 24 * 3600 * 1000).toISOString();
    const sections: Section[] = [];

    // 1) Conciliación Stripe ↔ Lemy
    {
      const lines: string[] = [];
      try {
        const stripe = getStripe();
        const { data: therapists } = await supabase
          .from("therapists")
          .select("id, display_name, subscription_status, stripe_billing_subscription_id");
        const byId = new Map((therapists ?? []).map((t) => [t.id as string, t]));
        const known = new Set<string>();
        for (const t of therapists ?? []) {
          const subId = t.stripe_billing_subscription_id as string | null;
          const name = esc((t.display_name as string | null) || (t.id as string));
          if (!subId) {
            if (t.subscription_status === "active" || t.subscription_status === "past_due") {
              lines.push(`${name}: figura "${t.subscription_status}" en Lemy sin suscripción de Stripe asociada.`);
            }
            continue;
          }
          known.add(subId);
          try {
            const sub = await stripe.subscriptions.retrieve(subId);
            if (expectedStatus(sub.status) !== t.subscription_status) {
              lines.push(`${name}: en Stripe "${sub.status}" y en Lemy "${t.subscription_status}".`);
            }
          } catch (err) {
            if ((err as { statusCode?: number })?.statusCode === 404) {
              if (["active", "trialing", "past_due"].includes(t.subscription_status as string)) {
                lines.push(`${name}: su suscripción ya no existe en Stripe pero en Lemy figura "${t.subscription_status}".`);
              }
            } else {
              lines.push(`${name}: no pude consultar su suscripción en Stripe.`);
            }
          }
        }
        const live = await stripe.subscriptions.list({ status: "all", limit: 100 }).autoPagingToArray({ limit: 1000 });
        for (const s of live) {
          if (!["active", "trialing", "past_due"].includes(s.status)) continue;
          const owner = s.metadata?.lemy_user_id as string | undefined;
          if (!known.has(s.id) && !(owner && byId.has(owner))) {
            lines.push(`Stripe tiene la suscripción ${s.id} (${s.status}) sin terapeuta ligado en Lemy.`);
          }
        }
      } catch (err) {
        lines.push(`No pude revisar Stripe: ${esc((err as Error).message)}`);
      }
      sections.push({ title: "Conciliación Stripe ↔ Lemy", ok: lines.length === 0, lines: lines.length ? lines : ["Todo cuadra."] });
    }

    // 2) Correos (plan gratis de Resend: 100/día, 3,000/mes)
    {
      const lines: string[] = [];
      let c24 = 0;
      let c30 = 0;
      try {
        const [{ count: a }, { count: b }] = await Promise.all([
          supabase.from("email_log").select("id", { count: "exact", head: true }).gte("sent_at", since24),
          supabase
            .from("email_log")
            .select("id", { count: "exact", head: true })
            .gte("sent_at", new Date(now - 30 * 24 * 3600 * 1000).toISOString()),
        ]);
        c24 = a ?? 0;
        c30 = b ?? 0;
      } catch {
        /* mejor esfuerzo */
      }
      const warn24 = c24 >= 80;
      const warn30 = c30 >= 2400;
      lines.push(`Últimas 24 h: ${c24} correos (límite del plan gratis: 100 al día).`);
      lines.push(`Últimos 30 días: ${c30} correos (límite: 3,000 al mes).`);
      if (warn24 || warn30) lines.push("Estás cerca del límite: conviene pasar a Resend Pro.");
      sections.push({ title: "Correos", ok: !(warn24 || warn30), lines });
    }

    // 3) Latido del cron
    {
      const lines: string[] = [];
      let ok = true;
      try {
        const { data: runs } = await supabase
          .from("cron_runs")
          .select("ran_at, source")
          .gte("ran_at", since24)
          .order("ran_at", { ascending: true })
          .limit(2000);
        const times = (runs ?? []).map((r) => new Date(r.ran_at as string).getTime());
        let maxGap = 0;
        for (let i = 1; i < times.length; i++) maxGap = Math.max(maxGap, times[i] - times[i - 1]);
        if (times.length) maxGap = Math.max(maxGap, now - times[times.length - 1]);
        const maxGapMin = Math.round(maxGap / 60000);
        lines.push(`Corridas en 24 h: ${times.length} (lo normal es cerca de 96, una cada 15 min).`);
        if (!times.length) {
          ok = false;
          lines.push("No hay registros: el cron no ha corrido, o el registro apenas se activó.");
        } else {
          lines.push(`Hueco más largo sin correr: ${maxGapMin} min.`);
          if (maxGapMin > 60) {
            ok = false;
            lines.push("Hubo un hueco de más de 1 hora: revisa GitHub Actions o cron-job.org.");
          }
        }
        // ¿Hay dos programadores? Dos orígenes distintos en 24 h, o corridas
        // pegadas (menos de 5 min entre sí) de forma repetida.
        const sources = new Set((runs ?? []).map((r) => (r as { source?: string | null }).source).filter(Boolean));
        let close = 0;
        for (let i = 1; i < times.length; i++) if (times[i] - times[i - 1] < 5 * 60000) close++;
        if (sources.size > 1) {
          ok = false;
          lines.push(`Hay ${sources.size} programadores distintos disparando el cron (${[...sources].join(" · ")}). Deja solo uno activo.`);
        } else if (close >= 3) {
          ok = false;
          lines.push(`${close} corridas llegaron con menos de 5 min de diferencia: podría haber dos programadores activos.`);
        } else if (sources.size === 1) {
          lines.push(`Origen: ${[...sources][0]} (un solo programador).`);
        }
        // Limpieza: se guardan solo 3 días.
        if (opts?.pruneCronRuns) await supabase.from("cron_runs").delete().lt("ran_at", new Date(now - 3 * 24 * 3600 * 1000).toISOString());
      } catch {
        lines.push("No pude leer el registro del cron.");
      }
      sections.push({ title: "Cron de notificaciones", ok, lines });
    }

    // 4) Verificaciones pendientes > 1 día
    {
      const lines: string[] = [];
      try {
        const cutoff = new Date(now - 24 * 3600 * 1000).toISOString();
        const { data: pending } = await supabase
          .from("therapists")
          .select("id, display_name")
          .eq("verification_status", "pending");
        if (pending?.length) {
          const { data: creds } = await supabase
            .from("therapist_credentials")
            .select("therapist_id, tipo, created_at")
            .in("tipo", ["cedula", "identificacion"])
            .in("therapist_id", pending.map((p) => p.id as string));
          const by = new Map<string, { tipos: Set<string>; latest: string }>();
          for (const c of creds ?? []) {
            const id = c.therapist_id as string;
            const e = by.get(id) ?? { tipos: new Set<string>(), latest: "" };
            e.tipos.add(c.tipo as string);
            if ((c.created_at as string) > e.latest) e.latest = c.created_at as string;
            by.set(id, e);
          }
          for (const p of pending) {
            const e = by.get(p.id as string);
            if (e && e.tipos.has("cedula") && e.tipos.has("identificacion") && e.latest < cutoff) {
              lines.push(`${esc((p.display_name as string | null) ?? "Un terapeuta")} lleva más de 1 día esperando revisión.`);
            }
          }
        }
      } catch {
        lines.push("No pude revisar las verificaciones.");
      }
      sections.push({
        title: "Verificaciones pendientes",
        ok: lines.length === 0,
        lines: lines.length ? lines : ["Ninguna espera más de 1 día."],
      });
    }

    // 5) Actividad de las últimas 24 h (informativo)
    {
      const lines: string[] = [];
      try {
        const [{ data: newProfiles }, { count: appts }, { count: cancelled }, { count: stuck }] = await Promise.all([
          supabase.from("profiles").select("id, role").gte("created_at", since24),
          supabase.from("appointments").select("id", { count: "exact", head: true }).gte("created_at", since24),
          supabase
            .from("appointments")
            .select("id", { count: "exact", head: true })
            .eq("status", "cancelled")
            .gte("cancelled_at", since24),
          supabase
            .from("profiles")
            .select("id", { count: "exact", head: true })
            .is("onboarding_completed_at", null)
            .lt("created_at", since24),
        ]);
        const newPatients = (newProfiles ?? []).filter((p) => p.role === "patient").length;
        const newTherapistIds = (newProfiles ?? []).filter((p) => p.role === "therapist").map((p) => p.id as string);
        lines.push(`Cuentas nuevas: ${newPatients} pacientes, ${newTherapistIds.length} terapeutas.`);
        if (newTherapistIds.length) {
          const { data: ths } = await supabase.from("therapists").select("display_name, city").in("id", newTherapistIds);
          for (const t of ths ?? []) lines.push(`Terapeuta nuevo: ${esc((t.display_name as string) ?? "—")} (${esc((t.city as string) ?? "sin ciudad")}).`);
        }
        lines.push(`Citas solicitadas: ${appts ?? 0} · canceladas: ${cancelled ?? 0}.`);
        lines.push(`Onboarding sin terminar (más de 24 h): ${stuck ?? 0} cuentas.`);
      } catch {
        lines.push("No pude calcular la actividad.");
      }
      sections.push({ title: "Actividad de las últimas 24 h", ok: true, lines });
    }

    return sections;
}

export async function runDailyHealthReport(): Promise<{ ran: boolean; issues: number }> {
  try {
    const { date, hour } = cdmxNow();
    if (hour < 7) return { ran: false, issues: 0 };

    const supabase = createServiceClient();
    const { data: admins } = await supabase.from("profiles").select("id").eq("role", "admin");
    const adminIds = (admins ?? []).map((a) => a.id as string);
    if (!adminIds.length) return { ran: false, issues: 0 };

    const { error: claimErr } = await supabase.from("notification_log").insert({
      notification_type: RUN_TYPE,
      related_id: uuidFromString(`${RUN_TYPE}-${date}`),
      channel: "in_app",
      recipient_id: adminIds[0],
      read_at: new Date().toISOString(),
    });
    if (claimErr) return { ran: false, issues: 0 }; // ya corrió hoy

    const sections = await collectHealthSections(supabase, { pruneCronRuns: true });
    const now = Date.now();

    const issues = sections.filter((s) => !s.ok).length;
    const subject = issues
      ? `Salud del entorno de Lemy — ⚠️ ${issues} ${issues === 1 ? "cosa por revisar" : "cosas por revisar"}`
      : "Salud del entorno de Lemy — ✅ todo en orden";

    const body = sections
      .map(
        (s) => `<h3 style="margin: 22px 0 6px; font-size: 15px;">${s.ok ? "✅" : "⚠️"} ${s.title}</h3>
        <ul style="padding-left: 18px; margin: 0; font-size: 14px;">${s.lines.map((l) => `<li style="margin: 4px 0;">${l}</li>`).join("")}</ul>`
      )
      .join("");
    const html = `<div style="font-family: Arial, sans-serif; color: #21382b; max-width: 600px; margin: 0 auto; padding: 24px;">
      <h2 style="margin: 0 0 4px;">Salud del entorno de Lemy</h2>
      <p style="margin: 0; color: #7C877F; font-size: 13px;">${date}</p>
      ${body}
    </div>`;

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
    return { ran: true, issues };
  } catch (err) {
    console.error("Error en el reporte diario de salud:", err);
    return { ran: false, issues: 0 };
  }
}
