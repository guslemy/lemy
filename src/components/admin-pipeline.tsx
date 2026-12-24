"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { STAGES, STAGE_LABEL, type PipelineSummary } from "@/lib/pipeline-stages";
import { AdminConvertToPatient } from "@/components/admin-convert-patient";

// Embudo de terapeutas dentro de Insights: franja de KPIs siempre visible arriba, conversión
// y tiempos por etapa, y lista filtrable de terapeutas. Las cuentas de prueba nunca entran.

const pct = (done: number, of: number) => (of > 0 ? `${Math.round((done / of) * 100)}%` : "—");
const sel = "rounded-lg border border-line bg-white px-2.5 py-1.5 text-[0.82rem] text-forest";

function Kpi({ label, value, note, tone }: { label: string; value: string; note?: string; tone?: "warn" }) {
  return (
    <div className={`rounded-2xl border px-4 py-3 ${tone === "warn" ? "border-rose-deep/40 bg-rose/10" : "border-line bg-card"}`}>
      <p className="text-[0.7rem] uppercase tracking-[0.06em] text-[#7C877F]">{label}</p>
      <p className="mt-1 font-display text-[1.5rem] font-medium leading-tight text-forest">{value}</p>
      {note && <p className="mt-0.5 text-[0.72rem] leading-snug text-[#9AA59D]">{note}</p>}
    </div>
  );
}

export function AdminPipeline({ data }: { data: PipelineSummary }) {
  const k = data.kpis;
  const [stage, setStage] = useState("todas");
  const [origin, setOrigin] = useState("todos");
  const [plan, setPlan] = useState("todos");
  const [onlyStuck, setOnlyStuck] = useState(false);

  const rows = useMemo(
    () =>
      data.rows
        .filter((r) => (stage === "todas" || r.stage === stage) && (origin === "todos" || r.origin === origin) && (plan === "todos" || r.plan === plan) && (!onlyStuck || r.stuck || r.atRisk))
        .sort((a, b) => Number(Boolean(b.stuck || b.atRisk)) - Number(Boolean(a.stuck || a.atRisk)) || b.daysInStage - a.daysInStage),
    [data.rows, stage, origin, plan, onlyStuck]
  );

  const base = data.rows.length || 1;

  return (
    <div>
      {/* Franja de KPIs: lo primero que se ve al entrar al panel. */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Kpi label="Registros (7 días)" value={String(k.newRegistrations.cur)} note={`Semana anterior: ${k.newRegistrations.prev}`} />
        <Kpi label="Verificados en 7 días" value={pct(k.verifiedIn7.done, k.verifiedIn7.of)} note={`${k.verifiedIn7.done} de ${k.verifiedIn7.of} que se registraron hace 7–37 días`} />
        <Kpi label="Activados en 14 días" value={pct(k.activatedIn14.done, k.activatedIn14.of)} note={`${k.activatedIn14.done} de ${k.activatedIn14.of} registrados hace 14–44 días`} />
        <Kpi label="Prueba → pago" value={pct(k.trialToPaid.done, k.trialToPaid.of)} note={`${k.trialToPaid.done} de ${k.trialToPaid.of} cuya prueba terminó en 90 días`} />
        <Kpi label="Clientes activos" value={String(k.activeClients)} note={`Etapa Cliente/Retenido con primer cobro real${k.pastDueClients ? ` · ${k.pastDueClients} con pago atrasado` : ""}${k.complimentaryClients ? ` · ${k.complimentaryClients} de cortesía sin cobro` : ""}`} />
        <Kpi label="Atorados / en riesgo" value={`${k.stuck} / ${k.atRisk}`} tone={k.stuck + k.atRisk > 0 ? "warn" : undefined} note="Ver lista abajo" />
      </div>

      <p className="mt-2 text-[0.74rem] text-[#9AA59D]">
        Corte: {new Date(data.generatedAt).toLocaleString("es-MX", { dateStyle: "short", timeStyle: "short", timeZone: "America/Mexico_City" })} (hora CDMX). Mismas definiciones que el correo diario; este panel se recalcula en vivo.
      </p>
      <section className="mt-4 rounded-2xl border border-line bg-card px-5 py-4">
        <h2 className="font-mono text-[0.75rem] uppercase tracking-[0.1em] text-rose-deep">Embudo de terapeutas</h2>
        <p className="mt-1 text-[0.78rem] text-[#7C877F]">
          Etapa actual de cada terapeuta (sin cuentas de prueba). Se recalcula sola con datos de Lemy; nadie mueve nada a mano.
        </p>
        <div className="mt-3 space-y-1.5">
          {STAGES.filter((s) => s.key !== "salida").map((s) => {
            const n = data.counts[s.key] ?? 0;
            const med = data.medianDays[s.key];
            return (
              <button
                key={s.key}
                type="button"
                onClick={() => setStage(stage === s.key ? "todas" : s.key)}
                className={`flex w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-1 text-left hover:bg-sage-white ${stage === s.key ? "bg-sage-white" : ""}`}
              >
                <span className="w-44 flex-none text-[0.84rem] text-[#3E4B44]">{s.label}</span>
                <span className="relative h-3.5 flex-1 rounded-full bg-[#eef1ee]">
                  <span className="absolute inset-y-0 left-0 rounded-full bg-forest" style={{ width: `${Math.max(2, Math.round((n / base) * 100))}%` }} />
                </span>
                <span className="w-10 flex-none text-right text-[0.85rem] font-medium text-forest">{n}</span>
                <span className="hidden w-28 flex-none text-right text-[0.72rem] text-[#9AA59D] sm:inline">{med === null ? "" : `mediana ${med} d`}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setStage(stage === "salida" ? "todas" : "salida")}
            className={`flex w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-1 text-left hover:bg-sage-white ${stage === "salida" ? "bg-sage-white" : ""}`}
          >
            <span className="w-44 flex-none text-[0.84rem] text-rose-deep">Salida (sin plan activo)</span>
            <span className="relative h-3.5 flex-1 rounded-full bg-[#eef1ee]">
              <span className="absolute inset-y-0 left-0 rounded-full bg-rose-deep" style={{ width: `${Math.max(2, Math.round(((data.counts.salida ?? 0) / base) * 100))}%` }} />
            </span>
            <span className="w-10 flex-none text-right text-[0.85rem] font-medium text-rose-deep">{data.counts.salida ?? 0}</span>
            <span className="hidden w-28 flex-none sm:inline" />
          </button>
        </div>
        {data.exitsByStage.length > 0 && (
          <p className="mt-3 text-[0.78rem] text-[#3E4B44]">
            <span className="font-medium text-forest">Dónde se quedaron los que salieron:</span>{" "}
            {data.exitsByStage.map((x) => `${STAGE_LABEL[x.stage]} ${x.n}`).join(" · ")}. Los de Registrado y Onboarding son prospectos que no terminaron su perfil.
          </p>
        )}
        <p className="mt-3 text-[0.74rem] text-[#9AA59D]">
          Embajadores: {k.ambassadors} · Resurrecciones (30 días): {k.resurrections30} · Salidas (30 días): {k.exits30.total}
          {k.exits30.byReason.length > 0 && ` (${k.exits30.byReason.map((r) => `${r.reason}: ${r.n}`).join(" · ")})`}
        </p>
      </section>

      {data.ambiguous.length > 0 && (
        <section className="mt-4 rounded-2xl border border-rose-deep/40 bg-rose/10 px-5 py-4">
          <h2 className="font-mono text-[0.75rem] uppercase tracking-[0.1em] text-rose-deep">Cuentas por revisar ({data.ambiguous.length})</h2>
          <p className="mt-1 text-[0.78rem] text-[#3E4B44]">
            Se activaron como terapeuta pero no llenaron nada y reservaron citas como paciente. No cuentan en el embudo. Si es un paciente con el rol equivocado, conviértelo.
          </p>
          <ul className="mt-2 space-y-1.5">
            {data.ambiguous.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 text-[0.84rem] text-[#3E4B44]">
                <span>{a.name || "—"} · {a.patientAppointments} cita(s) como paciente</span>
                <AdminConvertToPatient id={a.id} name={a.name} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-4 rounded-2xl border border-line bg-card px-5 py-4">
        <h2 className="font-mono text-[0.75rem] uppercase tracking-[0.1em] text-rose-deep">Conversión (han llegado al menos a…)</h2>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {data.reached.map((r, i) => (
            <div key={r.label} className="rounded-xl border border-line bg-sage-white px-3 py-2.5">
              <p className="text-[0.72rem] text-[#7C877F]">{r.label}</p>
              <p className="font-display text-[1.25rem] text-forest">{r.n}</p>
              <p className="text-[0.7rem] text-[#9AA59D]">{i === 0 ? "100%" : pct(r.n, data.reached[0].n)} de los registrados</p>
            </div>
          ))}
        </div>
        <p className="mt-2 text-[0.72rem] text-[#9AA59D]">El primer cobro se infiere (en Lemy la prueba también figura como plan activo). Con el historial de etapas será exacto.</p>
      </section>

      <section className="mt-4 rounded-2xl border border-line bg-card px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-2 font-mono text-[0.75rem] uppercase tracking-[0.1em] text-rose-deep">Terapeutas</h2>
          <select className={sel} value={stage} onChange={(e) => setStage(e.target.value)} aria-label="Etapa">
            <option value="todas">Todas las etapas</option>
            {STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
          <select className={sel} value={origin} onChange={(e) => setOrigin(e.target.value)} aria-label="Origen">
            <option value="todos">Todos los orígenes</option>
            {data.origins.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
          <select className={sel} value={plan} onChange={(e) => setPlan(e.target.value)} aria-label="Plan">
            <option value="todos">Todos los planes</option>
            <option value="base">Plan Empieza</option>
            <option value="plus">Plan Gestiona</option>
            <option value="sin plan">Sin plan</option>
          </select>
          <label className="flex cursor-pointer items-center gap-1.5 text-[0.82rem] text-[#3E4B44]">
            <input type="checkbox" checked={onlyStuck} onChange={(e) => setOnlyStuck(e.target.checked)} /> Solo atorados o en riesgo
          </label>
          <span className="ml-auto text-[0.78rem] text-[#7C877F]">{rows.length} terapeuta(s)</span>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-[0.84rem]">
            <thead>
              <tr className="border-b border-line text-[0.72rem] uppercase tracking-[0.05em] text-[#7C877F]">
                <th className="py-2 pr-3 font-medium">Terapeuta</th>
                <th className="py-2 pr-3 font-medium">Etapa</th>
                <th className="py-2 pr-3 font-medium">Hace</th>
                <th className="py-2 pr-3 font-medium">Qué le falta / alerta</th>
                <th className="py-2 font-medium">Origen</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr><td colSpan={5} className="py-4 text-[#7C877F]">No hay terapeutas con esos filtros.</td></tr>
              )}
              {rows.slice(0, 300).map((r) => (
                <tr key={r.id} className="border-b border-line align-top last:border-0">
                  <td className="py-2 pr-3">
                    <Link href={`/dashboard/admin?tab=usuarios&ficha=${r.id}`} className="font-medium text-forest underline-offset-2 hover:underline">{r.name || "—"}</Link>
                    <span className="ml-1.5">
                      {r.ambassador && <span title="Recomendó a otro terapeuta" className="rounded-full bg-forest/10 px-1.5 text-[0.68rem] text-forest">Embajador</span>}{" "}
                      {r.resurrected && <span title="Salió y regresó" className="rounded-full bg-rose/20 px-1.5 text-[0.68rem] text-rose-deep">Resurrección</span>}
                    </span>
                  </td>
                  <td className="py-2 pr-3 text-[#3E4B44]">
                    {STAGE_LABEL[r.stage]}
                    {r.stage === "salida" && r.exitReason && <span className="block text-[0.72rem] text-[#9AA59D]">{r.exitReason}</span>}
                  </td>
                  <td className="py-2 pr-3 text-[#3E4B44]">{r.daysInStage} d</td>
                  <td className="py-2 pr-3">
                    {r.stuck && <span className="block text-rose-deep">⚠ {r.stuck}</span>}
                    {r.atRisk && <span className="block text-rose-deep">⚠ En riesgo: {r.atRisk}</span>}
                    {!r.stuck && !r.atRisk && <span className="text-[#7C877F]">{r.missing ?? "—"}</span>}
                    {(r.stuck || r.atRisk) && r.missing && <span className="block text-[0.74rem] text-[#9AA59D]">{r.missing}</span>}
                  </td>
                  <td className="py-2 text-[#7C877F]">{r.origin}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length > 300 && <p className="mt-2 text-[0.74rem] text-[#9AA59D]">Se muestran los primeros 300; afina los filtros.</p>}
        </div>
      </section>
    </div>
  );
}
