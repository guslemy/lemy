"use client";

import { useEffect, useMemo, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { deleteFinanceRecord, saveFinanceRecord } from "@/app/dashboard/admin/finanzas/actions";
import { getFinanceReceiptUrl, uploadFinanceReceipt } from "@/app/dashboard/admin/finanzas/receipts";
import type { FinanceData } from "@/lib/finance-auto";
import {
  CATEGORIES, COST_TYPES, FREQUENCIES, STATUSES, balanceAt, cash, cents, dayAdd, estimateMxn, monthAdd, monthOf, netOf,
  nextPlatform, pad, platformOccurrences, sumBy, todayMx, totals, type FinanceKind, type LedgerRow, type MovementType, type PlatformRow, type ReceiptFile,
} from "@/lib/finance-model";
import { xlsx } from "@/lib/xlsx-lite";

// Pestaña "Finanzas" del Admin. Los ingresos por suscripción y las comisiones de
// tarjeta llegan solos (filas "Automático", solo lectura); gastos, capital,
// plataformas, presupuestos y configuración se capturan aquí.

const SECTIONS = [
  ["resumen", "Resumen"], ["ingresos", "Ingresos"], ["descuentos", "Descuentos"], ["creditos", "Créditos"], ["gastos", "Gastos"], ["capital", "Capital"], ["plataformas", "Plataformas"],
  ["presupuesto", "Presupuesto"], ["proyecciones", "Proyecciones"], ["reportes", "Reportes"], ["config", "Configuración"],
] as const;
type Section = (typeof SECTIONS)[number][0];

const money = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
const mx = (n: number | null | undefined) => (n == null ? "—" : money.format(n));
const pct = (n: number | null) => (n == null ? "—" : `${(n * 100).toLocaleString("es-MX", { maximumFractionDigits: 1 })}%`);
const pretty = (s: string) => (s ? s.split("-").reverse().join("/") : "—");
const shortMonth = (key: string) => new Intl.DateTimeFormat("es-MX", { month: "short", timeZone: "UTC" }).format(new Date(`${key}-01T00:00:00Z`));
const longMonth = (key: string) => new Intl.DateTimeFormat("es-MX", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${key}-01T00:00:00Z`));

const inputCls = "mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-[0.88rem] text-forest";
const btn = "inline-flex min-h-[2.2rem] cursor-pointer items-center justify-center rounded-lg border border-line bg-white px-3 text-[0.82rem] font-medium text-forest hover:bg-sage-white";
const btnPrimary = "inline-flex min-h-[2.2rem] cursor-pointer items-center justify-center rounded-lg bg-forest px-3 text-[0.82rem] font-medium text-white hover:opacity-90 disabled:opacity-50";

function Metric({ label, value, note, emphasis }: { label: string; value: string; note?: string; emphasis?: boolean }) {
  return (
    <div className={`rounded-2xl border px-4 py-3.5 ${emphasis ? "border-sage bg-sage-white" : "border-line bg-card"}`}>
      <p className="text-[0.72rem] uppercase tracking-[0.06em] text-[#7C877F]">{label}</p>
      <p className={`mt-1 font-display text-[1.5rem] font-medium leading-tight ${value.startsWith("-") ? "text-rose-deep" : "text-forest"}`}>{value}</p>
      {note && <p className="mt-1 text-[0.72rem] leading-snug text-[#9AA59D]">{note}</p>}
    </div>
  );
}

function Panel({ title, children, actions }: { title?: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="mt-4 rounded-2xl border border-line bg-card px-5 py-4">
      {(title || actions) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="font-mono text-[0.75rem] uppercase tracking-[0.1em] text-rose-deep">{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

const Kv = ({ k, v }: { k: string; v: string | number }) => (
  <div className="flex justify-between gap-3 border-b border-line py-2 text-[0.86rem] last:border-0">
    <span className="text-[#5B675F]">{k}</span>
    <strong className="font-medium text-forest">{v}</strong>
  </div>
);

const Pill = ({ children, tone }: { children: ReactNode; tone?: "warn" | "late" | "auto" }) => (
  <span
    className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[0.72rem] font-medium ${
      tone === "late" ? "bg-[#f9e9e7] text-rose-deep" : tone === "warn" ? "bg-[#f7eddb] text-[#765423]" : tone === "auto" ? "bg-sage-white text-forest" : "bg-[#eef3f2] text-[#34595c]"
    }`}
  >
    {children}
  </span>
);

function Table({ heads, rows, empty }: { heads: string[]; rows: ReactNode[][]; empty: string }) {
  if (!rows.length) return <p className="rounded-lg border border-dashed border-line px-4 py-5 text-center text-[0.84rem] text-[#9AA59D]">{empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-[0.84rem]">
        <thead>
          <tr>{heads.map((h) => <th key={h} className="whitespace-nowrap bg-sage-white px-2.5 py-2 text-[0.75rem] font-medium text-[#465c61]">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-line last:border-0">
              {r.map((c, j) => <td key={j} className="px-2.5 py-2.5 align-middle text-forest">{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ── Formularios ──────────────────────────────────────────────────────────

type Dialog = { kind: FinanceKind; record: Record<string, unknown> } | null;

function Field({ label, children, wide, help }: { label: string; children: ReactNode; wide?: boolean; help?: string }) {
  return (
    <label className={`block text-[0.82rem] font-medium text-forest ${wide ? "sm:col-span-2" : ""}`}>
      {label}
      {children}
      {help && <small className="mt-1 block text-[0.72rem] font-normal text-[#9AA59D]">{help}</small>}
    </label>
  );
}

const Sel = ({ name, values, value }: { name: string; values: readonly string[]; value: unknown }) => (
  <select name={name} defaultValue={String(value ?? values[0])} className={inputCls}>{values.map((v) => <option key={v}>{v}</option>)}</select>
);
const Inp = ({ name, value, type = "text", ...rest }: { name: string; value?: unknown; type?: string } & Record<string, unknown>) => (
  <input name={name} type={type} defaultValue={value == null ? "" : String(value)} className={inputCls} {...rest} />
);

function RecordDialog({ dialog, onClose, onSaved, onRefresh, providers = {}, platforms = [], nextCharge }: { dialog: NonNullable<Dialog>; onClose: () => void; onSaved: () => void; onRefresh: () => void; providers?: Record<string, Record<string, unknown>>; platforms?: PlatformRow[]; nextCharge?: (p: PlatformRow) => string }) {
  const { kind, record: r } = dialog;
  const linked = platforms.find((p) => p.id === r.platform);
  // Al elegir un proveedor ya registrado en un movimiento nuevo, se rellenan los datos generales de su último registro.
  function pickParty(form: HTMLFormElement | null, name: string) {
    const last = providers[name.trim().toLocaleLowerCase("es-MX")];
    if (!form || !last || r.revision) return;
    for (const k of ["category", "method", "currency", "cost"]) {
      const el = form.elements.namedItem(k) as HTMLInputElement | HTMLSelectElement | null;
      if (el && last[k]) el.value = String(last[k]);
    }
  }
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(String(r.status ?? "Aplicado"));
  // "" = no recurrente · "new" = crear recurrencia · otro valor = id de una recurrencia existente (Plataformas).
  const [recMode, setRecMode] = useState("");
  const createdPlatform = useRef<string | null>(null); // si falla el guardado y se reintenta, no se duplica la plantilla
  const type = (r.type as MovementType) ?? "expense";
  const title =
    kind === "ledger" ? { income: "Ingreso", expense: "Gasto", capital: "Movimiento de capital" }[type]
    : kind === "platforms" ? (r.revision ? "Editar plataforma" : "Agregar plataforma")
    : kind === "budgets" ? "Presupuesto mensual" : "Configuración";
  const canDelete = !!r.revision && kind !== "settings";

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = e.currentTarget;
    const payload: Record<string, unknown> = { ...r, ...Object.fromEntries(new FormData(f).entries()) };
    f.querySelectorAll<HTMLInputElement>("input[type=checkbox]").forEach((c) => (payload[c.name] = c.checked));
    const attachment = (f.elements.namedItem("attachment") as HTMLInputElement | null)?.files?.[0];
    delete payload.attachment;
    delete payload.files; // los comprobantes se manejan aparte (receipts.ts)
    if (attachment && (!attachment.size || attachment.size > 5 * 1024 * 1024)) return setError("El archivo debe pesar entre 1 byte y 5 MB.");
    setBusy(true);
    setError("");
    // Gasto nuevo marcado como recurrente: se crea la plantilla en Plataformas y este
    // movimiento queda como su primer cargo. Los siguientes se piden con el aviso de confirmación.
    if (kind === "ledger" && type === "expense" && !r.platform && recMode && recMode !== "new") {
      payload.platform = recMode; // se vincula a una recurrencia que ya existe
      payload.occurrence = payload.due;
    } else if (kind === "ledger" && type === "expense" && !r.platform && recMode === "new") {
      if (!createdPlatform.current) {
        const pr = await saveFinanceRecord("platforms", null, {
          name: String(payload.party || payload.concept || ""), category: payload.category, currency: payload.currency,
          amount: payload.amount, due: payload.due, frequency: payload.frequency || "Mensual", active: true,
          notes: "Creado desde un gasto recurrente",
        }, null);
        if (!pr.ok) {
          setBusy(false);
          return setError(pr.error);
        }
        createdPlatform.current = pr.id;
      }
      payload.platform = createdPlatform.current;
      payload.occurrence = payload.due;
    }
    delete payload.recurring;
    // La periodicidad solo se descarta en gastos (ahí es de la plantilla nueva); en Plataformas sí se guarda.
    if (kind === "ledger") delete payload.frequency;
    const res = await saveFinanceRecord(kind, (r.id as string) ?? null, payload, (r.revision as number) ?? null);
    if (!res.ok) {
      setBusy(false);
      return setError(res.error);
    }
    if (attachment) {
      const fd = new FormData();
      fd.set("recordId", res.id);
      fd.set("file", attachment);
      const up = await uploadFinanceReceipt(fd);
      if (!up.ok) {
        setBusy(false);
        onRefresh();
        return setError(`El movimiento se guardó, pero el comprobante no: ${up.error} Cierra y ábrelo de nuevo para adjuntarlo.`);
      }
    }
    setBusy(false);
    onSaved();
  }

  async function openFile(path: string) {
    const res = await getFinanceReceiptUrl(r.id as string, path);
    if (res.ok) window.open(res.url, "_blank", "noopener");
    else setError(res.error);
  }

  async function remove() {
    if (!confirm("¿Eliminar este registro?")) return;
    setBusy(true);
    const res = await deleteFinanceRecord(kind, r.id as string, r.revision as number);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    onSaved();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-3 sm:p-8" onClick={onClose}>
      <form onSubmit={submit} onClick={(e) => e.stopPropagation()} className="w-full max-w-[640px] rounded-2xl border border-line bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <h2 className="font-display text-[1.4rem] font-medium text-forest">{title}</h2>
          <button type="button" className={btn} onClick={onClose}>Cerrar</button>
        </div>
        <div className="grid gap-3 px-5 py-4 sm:grid-cols-2">
          {kind === "ledger" && (
            <>
              {r.platform ? <p className="rounded-lg bg-sage-white px-3 py-2 text-[0.82rem] text-forest sm:col-span-2">Cargo previsto el {pretty(String(r.occurrence))}</p> : null}
              <Field label="Concepto" wide><Inp name="concept" value={r.concept} required maxLength={160} /></Field>
              <Field label="Categoría"><Sel name="category" values={CATEGORIES[type]} value={r.category} /></Field>
              <Field label={type === "income" ? "Cliente" : type === "expense" ? "Proveedor o persona" : "Persona o institución"}><Inp name="party" value={r.party} maxLength={160} list={`proveedores-${type}`} autoComplete="off" onChange={(e: { currentTarget: HTMLInputElement }) => pickParty(e.currentTarget.form, e.currentTarget.value)} /></Field>
              <datalist id={`proveedores-${type}`}>
                {Object.values(providers).filter((p) => p.type === type).map((p) => <option key={String(p.party)} value={String(p.party)} />)}
              </datalist>
              <Field label="Estado">
                <select name="status" value={status} onChange={(e) => setStatus(e.target.value)} className={inputCls}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
              </Field>
              <Field label="Fecha prevista"><Inp name="due" type="date" value={r.due} required /></Field>
              <Field label="Fecha real"><Inp name="paid" type="date" value={r.paid} disabled={status !== "Aplicado"} required={status === "Aplicado"} /></Field>
              <Field label="Moneda"><Sel name="currency" values={["MXN", "USD"]} value={r.currency} /></Field>
              <Field label="Importe original" help="Antes de comisiones e impuestos."><Inp name="amount" type="number" step="0.01" min="0.01" value={r.amount} required /></Field>
              <Field label="Tipo de cambio" help="Pesos por USD; solo para cargos en dólares."><Inp name="fx" type="number" step="0.000001" min="0.000001" value={r.fx} /></Field>
              <Field label="Comisión en MXN"><Inp name="fee" type="number" step="0.01" min="0" value={r.fee} /></Field>
              <Field label="Impuesto adicional en MXN"><Inp name="tax" type="number" step="0.01" min="0" value={r.tax} /></Field>
              <Field label="Total real en MXN" help="Si capturas el total del banco, ese importe se usa en el saldo."><Inp name="real" type="number" step="0.01" min="0" value={r.real} /></Field>
              <Field label="Método de pago"><Inp name="method" value={r.method} maxLength={160} placeholder="Tarjeta, transferencia…" /></Field>
              {type === "expense" && <Field label="Tipo de gasto"><Sel name="cost" values={COST_TYPES} value={r.cost || "Variable"} /></Field>}
              {type === "expense" && linked && (
                <p className="rounded-lg bg-sage-white px-3 py-2.5 text-[0.82rem] text-forest sm:col-span-2">
                  <strong>Recurrente</strong> · {linked.name} · {linked.frequency}{nextCharge ? ` · próximo cargo ${pretty(nextCharge(linked))}` : ""}. La periodicidad, el importe y las pausas se editan en Plataformas.
                </p>
              )}
              {type === "expense" && !r.platform && (
                <div className="rounded-lg bg-sage-white px-3 py-2.5 sm:col-span-2">
                  <label className="block text-[0.82rem] font-medium text-forest">Recurrencia
                    <select value={recMode} onChange={(e) => setRecMode(e.target.value)} className={inputCls}>
                      <option value="">No es recurrente</option>
                      <option value="new">Recurrente: crear una nueva (suscripción o pago que se repite)</option>
                      {platforms.map((p) => <option key={p.id} value={p.id}>Es un cargo de: {p.name} ({p.frequency})</option>)}
                    </select>
                  </label>
                  {recMode === "new" && (
                    <div className="mt-2 grid gap-3 sm:grid-cols-2">
                      <Field label="Periodicidad" help="Quedará en Plataformas. Ese día te pediremos confirmar el pago con el monto exacto en MXN."><Sel name="frequency" values={FREQUENCIES} value="Mensual" /></Field>
                    </div>
                  )}
                </div>
              )}
              <Field label="Folio o liga de referencia"><Inp name="reference" value={r.reference} maxLength={250} /></Field>
              <Field label="Notas" wide><textarea name="notes" rows={2} maxLength={1200} defaultValue={String(r.notes ?? "")} className={inputCls} /></Field>
              <div className="sm:col-span-2">
                <p className="text-[0.82rem] font-medium text-forest">Comprobantes</p>
                {((r.files as ReceiptFile[] | undefined) ?? []).length > 0 && (
                  <ul className="mt-1 flex flex-col gap-1">
                    {(r.files as ReceiptFile[]).map((f) => (
                      <li key={f.path} className="flex items-center justify-between gap-2 rounded-lg bg-sage-white px-3 py-1.5 text-[0.8rem] text-forest">
                        <span className="truncate">{f.name} <span className="text-[#7C877F]">· {pretty(f.uploadedAt.slice(0, 10))} · {Math.max(1, Math.round(f.size / 1024))} KB</span></span>
                        <button type="button" className={btn} onClick={() => openFile(f.path)}>Ver</button>
                      </li>
                    ))}
                  </ul>
                )}
                <input name="attachment" type="file" accept=".pdf,.xml,.jpg,.jpeg,.png,.webp" className={`${inputCls} text-[0.8rem]`} />
                <small className="mt-1 block text-[0.72rem] text-[#9AA59D]">PDF, XML o imagen de hasta 5 MB. Se agrega junto a los anteriores; no se borran (conservación fiscal).</small>
              </div>
            </>
          )}
          {kind === "platforms" && (
            <>
              <Field label="Plataforma" wide><Inp name="name" value={r.name} required maxLength={160} /></Field>
              <Field label="Categoría"><Sel name="category" values={CATEGORIES.expense} value={r.category} /></Field>
              <Field label="Moneda"><Sel name="currency" values={["MXN", "USD"]} value={r.currency} /></Field>
              <Field label="Importe por cargo"><Inp name="amount" type="number" step="0.01" min="0.01" value={r.amount} required /></Field>
              <Field label="Periodicidad"><Sel name="frequency" values={FREQUENCIES} value={r.frequency} /></Field>
              <Field label="Primer vencimiento de la serie" help="Referencia para calcular los siguientes."><Inp name="due" type="date" value={r.due} required /></Field>
              <label className="flex items-center gap-2 text-[0.85rem] font-medium text-forest"><input name="active" type="checkbox" defaultChecked={!!r.active} /> Suscripción activa</label>
              <Field label="Notas" wide><textarea name="notes" rows={2} maxLength={1200} defaultValue={String(r.notes ?? "")} className={inputCls} /></Field>
            </>
          )}
          {kind === "budgets" && (
            <>
              <Field label="Mes"><Inp name="month" type="month" value={r.month} required /></Field>
              <Field label="Categoría"><Sel name="category" values={CATEGORIES.expense} value={r.category} /></Field>
              <Field label="Importe en MXN" wide><Inp name="amount" type="number" step="0.01" min="0" value={r.amount} required /></Field>
            </>
          )}
          {kind === "settings" && (
            <>
              <Field label="Empieza mensual"><Inp name="empieza" type="number" step="0.01" min="0.01" value={r.empieza} required /></Field>
              <Field label="Gestiona mensual"><Inp name="gestiona" type="number" step="0.01" min="0.01" value={r.gestiona} required /></Field>
              <Field label="Saldo inicial en MXN" help="Saldo inmediatamente anterior al primer día que quieras incluir."><Inp name="opening" type="number" step="0.01" value={r.opening} required /></Field>
              <Field label="Fecha de arranque de caja"><Inp name="openingDate" type="date" value={r.openingDate} /></Field>
              <Field label="Tipo de cambio estimado" wide help="Se usa en proyecciones de plataformas en USD."><Inp name="fx" type="number" step="0.000001" min="0.000001" value={r.fx} /></Field>
            </>
          )}
          {error && <p className="font-medium text-rose-deep sm:col-span-2" role="alert">{error}</p>}
        </div>
        <div className="flex items-center justify-between border-t border-line px-5 py-3.5">
          <div>{canDelete && <button type="button" className={`${btn} text-rose-deep`} onClick={remove} disabled={busy}>Eliminar</button>}</div>
          <button type="submit" className={btnPrimary} disabled={busy}>{busy ? "Guardando…" : "Guardar"}</button>
        </div>
      </form>
    </div>
  );
}

// ── Confirmación de cargos recurrentes ───────────────────────────────────
// Al abrir Finanzas, cada cargo recurrente que ya tocó pide confirmar que se pagó y el monto
// exacto en MXN (las plataformas cobran en USD y el total real depende del tipo de cambio).

type ConfirmItem = { p: PlatformRow; due: string; existing?: LedgerRow };
const SNOOZE_KEY = "lemy-finanzas-posponer";

function ChargeConfirm({ items, fx, onDone }: { items: ConfirmItem[]; fx: number | ""; onDone: () => void }) {
  const today = todayMx();
  const [snoozed, setSnoozed] = useState<Record<string, string>>({});
  const [real, setReal] = useState("");
  const [paid, setPaid] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    try { setSnoozed(JSON.parse(localStorage.getItem(SNOOZE_KEY) || "{}")); } catch { /* sin almacenamiento */ }
  }, []);

  const item = items.find((i) => !((snoozed[`${i.p.id}|${i.due}`] ?? "") > today));
  const key = item ? `${item.p.id}|${item.due}` : "";
  const estimate = item ? estimateMxn(item.p, fx) : null;

  // Cada vez que cambia el cargo mostrado, se reinician los campos con el monto estimado.
  useEffect(() => {
    if (!item) return;
    setReal(estimate != null ? String(estimate) : "");
    setPaid(item.due);
    setError("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (!item) return null;
  const { p, due, existing } = item;

  function postpone() {
    const next = { ...snoozed, [key]: dayAdd(today, 1) };
    setSnoozed(next);
    try { localStorage.setItem(SNOOZE_KEY, JSON.stringify(next)); } catch { /* sin almacenamiento */ }
  }

  async function confirm(e: FormEvent) {
    e.preventDefault();
    const amount = Number(real);
    if (!Number.isFinite(amount) || amount <= 0) return setError("Escribe el monto exacto en MXN.");
    if (!paid || paid > today) return setError("La fecha del cargo no puede ser posterior a hoy.");
    setBusy(true);
    setError("");
    const base = existing
      ? { ...existing }
      : {
          type: "expense", category: p.category, due, currency: p.currency, fx: "", concept: `Suscripción · ${p.name}`, party: p.name,
          amount: p.amount, fee: "", tax: "", method: "", cost: "Fijo", notes: "", reference: "", platform: p.id, occurrence: due,
        };
    const payload: Record<string, unknown> = { ...base, status: "Aplicado", paid, real: amount };
    delete payload.files;
    const res = await saveFinanceRecord("ledger", existing?.id ?? null, payload, existing?.revision ?? null);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    onDone();
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4">
      <form onSubmit={confirm} className="w-full max-w-[460px] rounded-2xl border border-line bg-white p-5 shadow-xl">
        <h2 className="font-display text-[1.35rem] font-medium text-forest">Confirma este pago</h2>
        <p className="mt-2 text-[0.88rem] text-forest">
          <strong>{p.name}</strong> · cargo del {pretty(due)} · previsto {mx(p.amount)} {p.currency}{p.currency === "USD" && estimate != null ? ` (≈ ${mx(estimate)} MXN)` : ""}.
        </p>
        <p className="mt-1 text-[0.8rem] text-[#7C877F]">Confirma que el pago se realizó e ingresa la cantidad exacta que se cobró en MXN{p.currency === "USD" ? ": el total final varía según el tipo de cambio del día" : ""}.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label="Monto exacto en MXN"><input type="number" step="0.01" min="0.01" required value={real} onChange={(e) => setReal(e.target.value)} className={inputCls} autoFocus /></Field>
          <Field label="Fecha del cargo"><input type="date" required value={paid} max={today} onChange={(e) => setPaid(e.target.value)} className={inputCls} /></Field>
        </div>
        {error && <p role="alert" className="mt-3 rounded-lg bg-[#f9e9e7] px-3 py-2 text-[0.82rem] text-rose-deep">{error}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className={btn} onClick={postpone} disabled={busy}>Posponer</button>
          <button type="submit" className={btnPrimary} disabled={busy}>{busy ? "Guardando…" : "Confirmar pago"}</button>
        </div>
        {items.length > 1 && <p className="mt-2 text-right text-[0.72rem] text-[#9AA59D]">{items.length} cargo(s) por confirmar</p>}
      </form>
    </div>
  );
}

// ── Pestaña ──────────────────────────────────────────────────────────────

export function AdminFinanzasTab({ data }: { data: FinanceData }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const today = todayMx();
  const [section, setSection] = useState<Section>("resumen");
  // Periodo libre (fecha inicial y final). Por defecto, el mes en curso.
  const [range, setRange] = useState({ from: `${today.slice(0, 7)}-01`, to: dayAdd(monthAdd(`${today.slice(0, 7)}-01`, 1), -1) });
  const toRef = useRef<HTMLInputElement>(null);
  const openToNext = useRef(false);
  // Al terminar con la fecha inicial (Enter o salir del campo) se abre el calendario de la final.
  const goToEnd = () => {
    if (!openToNext.current) return;
    openToNext.current = false;
    setTimeout(() => { toRef.current?.focus(); try { toRef.current?.showPicker?.(); } catch { /* el navegador no lo permite */ } }, 50);
  };
  const { from, to } = range;
  const month = to.slice(0, 7); // mes de referencia (presupuestos nuevos, estimado mensual)
  const [dialog, setDialog] = useState<Dialog>(null);
  const [filter, setFilter] = useState({ scope: "Periodo", status: "Todos", query: "" });
  const [proj, setProj] = useState({ empieza: 15, gestiona: 15, fixed: "", variable: 0 });
  const [projTo, setProjTo] = useState(monthAdd(today, 6));

  const { ledger, platforms, budgets, settings: s } = data;
  const year = to.slice(0, 4);
  const applied = useMemo(() => ledger.filter((r) => r.status === "Aplicado"), [ledger]);
  const inRange = (d: string) => !!d && d >= from && d <= to;
  const inScope = (d: string) => filter.scope === "Todo" || (filter.scope === "Año" ? d.startsWith(year) : inRange(d));

  const months = useMemo(
    () => Array.from({ length: 12 }, (_, i) => {
      const key = `${year}-${pad(i + 1)}`;
      return { key, label: shortMonth(key), ...totals(applied.filter((r) => r.paid.startsWith(key))) };
    }),
    [applied, year],
  );
  const refresh = () => startTransition(() => router.refresh());
  const saved = () => { setDialog(null); refresh(); };

  const monthRows = applied.filter((r) => inRange(r.paid));
  const sel = totals(monthRows);
  // Barras de la gráfica: un día por barra si el periodo es corto; si no, un mes por barra.
  const bars = useMemo(() => {
    const days = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
    const rows = applied.filter((r) => r.paid >= from && r.paid <= to);
    if (days <= 14) {
      return Array.from({ length: days }, (_, i) => {
        const d = dayAdd(from, i);
        return { key: d, label: d.slice(8) + "/" + d.slice(5, 7), ...totals(rows.filter((r) => r.paid === d)) };
      });
    }
    const out: { key: string; label: string; income: number; expense: number }[] = [];
    for (let k = from.slice(0, 7); k <= to.slice(0, 7); k = monthOf(monthAdd(`${k}-01`, 1))) {
      out.push({ key: k, label: shortMonth(k), ...totals(rows.filter((r) => r.paid.startsWith(k))) });
    }
    return out;
  }, [applied, from, to]);
  const yearTotal = totals(applied.filter((r) => r.paid.startsWith(year)));
  const platformDue = platforms.filter((p) => p.active).map((p) => ({ p, due: nextPlatform(p, ledger) }));
  // Cargos recurrentes que ya tocaron y siguen sin confirmarse (alimentan el pop-up de confirmación).
  const confirmItems = platformDue
    .filter(({ due }) => due <= today)
    .map(({ p, due }) => ({ p, due, existing: ledger.find((r) => r.platform === p.id && r.occurrence === due) }))
    .filter((i) => !i.existing || i.existing.status === "Pendiente");

  // Proveedores/clientes ya registrados (último movimiento de cada uno) para sugerirlos al capturar.
  const providers = useMemo(() => {
    const map: Record<string, Record<string, unknown>> = {};
    for (const r of [...ledger].sort((a, b) => (a.paid || a.due).localeCompare(b.paid || b.due))) {
      const name = (r.party ?? "").trim();
      if (name) map[name.toLocaleLowerCase("es-MX")] = { ...r, party: name };
    }
    return map;
  }, [ledger]);

  function duplicate(r: (typeof ledger)[number]) {
    const { id: _id, revision: _rev, files: _files, paid: _paid, reference: _ref, real: _real, fee: _fee, tax: _tax, platform: _pl, occurrence: _oc, auto: _auto, ...rest } = r as Record<string, unknown>;
    void [_id, _rev, _files, _paid, _ref, _real, _fee, _tax, _pl, _oc, _auto];
    setDialog({ kind: "ledger", record: { ...rest, status: "Pendiente", due: today, paid: "" } });
  }

  const openLedger = (type: MovementType, extra: Record<string, unknown> = {}) =>
    setDialog({ kind: "ledger", record: { type, category: CATEGORIES[type][0], status: "Aplicado", due: today, paid: today, currency: "MXN", cost: "Variable", ...extra } });

  // Vencimientos próximos 14 días: movimientos pendientes y cargos de plataformas.
  const horizon = dayAdd(today, 14);
  const dueList = [
    ...ledger.filter((r) => r.status === "Pendiente" && r.due <= horizon).map((r) => ({ name: r.concept, detail: r.category, due: r.due, open: () => setDialog({ kind: "ledger", record: { ...r } }) })),
    ...platformDue
      .filter(({ p, due }) => due <= horizon && !ledger.some((r) => r.status === "Pendiente" && r.platform === p.id && r.occurrence === due))
      .map(({ p, due }) => ({ name: p.name, detail: "Plataforma", due, open: () => payPlatform(p) })),
  ].sort((a, b) => a.due.localeCompare(b.due));

  function payPlatform(p: PlatformRow) {
    const due = nextPlatform(p, ledger);
    const existing = ledger.find((r) => r.platform === p.id && r.occurrence === due);
    if (existing) return setDialog({ kind: "ledger", record: { ...existing, status: existing.status === "Anulado" ? "Pendiente" : existing.status } });
    openLedger("expense", { category: p.category, concept: `Suscripción · ${p.name}`, party: p.name, status: due > today ? "Pendiente" : "Aplicado", due, platform: p.id, occurrence: due, currency: p.currency, amount: p.amount, cost: "Fijo" });
  }

  function movementRows(type: MovementType) {
    const q = filter.query.toLocaleLowerCase("es-MX");
    return ledger
      .filter((r) => r.type === type)
      .filter((r) => inScope(r.paid || r.due))
      .filter((r) => filter.status === "Todos" || r.status === filter.status)
      .filter((r) => [r.party, r.concept, r.category, r.reference].join(" ").toLocaleLowerCase("es-MX").includes(q))
      .sort((a, b) => (b.paid || b.due).localeCompare(a.paid || a.due));
  }

  function Movements({ type, title, sub, action }: { type: MovementType; title: string; sub: string; action: string }) {
    const rows = movementRows(type);
    return (
      <>
        <Panel title={title} actions={<button className={btnPrimary} onClick={() => openLedger(type)}>{action}</button>}>
          <p className="mb-3 text-[0.82rem] text-[#7C877F]">{sub}</p>
          <div className="mb-3 flex flex-wrap items-end gap-3">
            <Field label="Ver"><select className={inputCls} value={filter.scope} onChange={(e) => setFilter({ ...filter, scope: e.target.value })}>{["Periodo", "Año", "Todo"].map((v) => <option key={v}>{v}</option>)}</select></Field>
            <Field label="Estado"><select className={inputCls} value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value })}>{["Todos", ...STATUSES].map((v) => <option key={v}>{v}</option>)}</select></Field>
            <label className="min-w-[200px] flex-1 text-[0.82rem] font-medium text-forest">Buscar<input className={inputCls} value={filter.query} placeholder="Concepto, cliente o proveedor" onChange={(e) => setFilter({ ...filter, query: e.target.value })} /></label>
          </div>
          <Table
            heads={["Fecha", "Concepto", "Estado", "Importe original", "Total MXN", ""]}
            empty="No hay movimientos con estos filtros."
            rows={rows.map((r) => [
              pretty(r.paid || r.due),
              <span key="c"><strong className="font-medium">{r.concept}</strong><small className="block text-[0.75rem] text-[#7C877F]">{[r.category, r.party, r.cost].filter(Boolean).join(" · ")}</small></span>,
              r.auto ? <Pill tone="auto">Automático</Pill> : <Pill tone={r.status === "Pendiente" ? (r.due < today ? "late" : "warn") : undefined}>{r.status}</Pill>,
              <span key="a" className="whitespace-nowrap">{mx(r.amount)} {r.currency}{r.currency === "USD" && r.fx ? <small className="block text-[0.72rem] text-[#7C877F]">TC {r.fx}</small> : null}</span>,
              <span key="n" className={`whitespace-nowrap ${netOf(r) < 0 ? "text-rose-deep" : ""}`}>{cash(r) === null ? "—" : mx(netOf(r))}</span>,
              r.auto ? null : (
                <span key="e" className="flex gap-2">
                  <button className={btn} onClick={() => setDialog({ kind: "ledger", record: { ...r } })}>Editar</button>
                  <button className={btn} title="Crear un registro nuevo con los mismos datos" onClick={() => duplicate(r)}>Duplicar</button>
                  {(r.files?.length ?? 0) > 0 && (
                    <button className={btn} onClick={async () => { const res = await getFinanceReceiptUrl(r.id, r.files![0].path); if (res.ok) window.open(res.url, "_blank", "noopener"); }}>Comprobante</button>
                  )}
                </span>
              ),
            ])}
          />
        </Panel>
      </>
    );
  }

  function Budgets() {
    const all = applied.filter((r) => r.type === "expense" && inRange(r.paid));
    const planned = budgets.filter((b) => b.month >= from.slice(0, 7) && b.month <= month);
    const rows = CATEGORIES.expense.filter((c) => planned.some((b) => b.category === c) || all.some((r) => r.category === c)).map((category) => {
      const mine = planned.filter((b) => b.category === category);
      // Con varios meses en el periodo se suman; editar abre el presupuesto del último mes del periodo.
      const item = mine.length ? { ...(mine.find((b) => b.month === month) ?? mine[mine.length - 1]), amount: sumBy(mine, (b) => b.amount) } : undefined;
      const actual = sumBy(all.filter((r) => r.category === category), (r) => cash(r) ?? 0);
      return { category, item, editable: mine.find((b) => b.month === month), actual, left: item ? cents(item.amount - actual) : null };
    });
    const yearPlanned = sumBy(budgets.filter((b) => b.month.startsWith(year)), (b) => b.amount);
    const yearActual = sumBy(applied.filter((r) => r.type === "expense" && r.paid.startsWith(year)), (r) => cash(r) ?? 0);
    return (
      <>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Metric label="Presupuesto del periodo" value={mx(sumBy(rows, (r) => r.item?.amount ?? 0))} />
          <Metric label="Gasto real del periodo" value={mx(sumBy(rows, (r) => r.actual))} />
          <Metric label="Presupuesto anual" value={mx(yearPlanned)} />
          <Metric label="Gasto real anual" value={mx(yearActual)} />
        </div>
        <Panel title="Presupuesto por categoría" actions={<button className={btnPrimary} onClick={() => setDialog({ kind: "budgets", record: { month, category: CATEGORIES.expense[0] } })}>Asignar presupuesto</button>}>
          <Table
            heads={["Categoría", "Presupuestado", "Pagado", "Disponible", ""]}
            empty="Asigna un presupuesto por categoría para comenzar."
            rows={rows.map((r) => [
              r.category, mx(r.item?.amount), mx(r.actual),
              <span key="l" className={r.left != null && r.left < 0 ? "text-rose-deep" : ""}>{mx(r.left)}</span>,
              r.editable
                ? <button key="b" className={btn} onClick={() => setDialog({ kind: "budgets", record: { ...r.editable } })}>Editar</button>
                : <button key="b" className={btn} onClick={() => setDialog({ kind: "budgets", record: { month, category: r.category } })}>Asignar</button>,
            ])}
          />
        </Panel>
      </>
    );
  }

  // Proyección del periodo: lo ya cobrado + renovaciones de suscripciones vigentes que aún no se cobran
  // (a tarifa de lista) + cargos recurrentes y movimientos pendientes que caen dentro del rango.
  const upcomingCharges = (data.upcoming ?? [])
    .flatMap((u) => u.charges.filter((c) => c.date >= from && c.date >= today && c.date <= to).map((c) => ({ name: u.name, date: c.date, amount: c.net, note: c.note })))
    .sort((a, b) => a.date.localeCompare(b.date));
  const projRenewals = sumBy(upcomingCharges, (c) => c.amount);
  // Tipo de cambio para cargos en USD: el de Configuración o, si falta, el del último gasto en USD con total real.
  const lastUsd = [...applied].filter((r) => r.currency === "USD" && r.real !== "" && Number(r.amount) > 0).sort((a, b) => b.paid.localeCompare(a.paid))[0];
  const fxUse: number | "" = s.fx || (lastUsd ? Math.round((Number(lastUsd.real) / Number(lastUsd.amount)) * 1e4) / 1e4 : "");
  // Cargos recurrentes por pagar dentro del periodo (incluye los vencidos sin confirmar).
  const recurringDue = platforms.filter((p) => p.active).flatMap((p) => platformOccurrences(p, ledger, to).filter((d) => d >= from).map((d) => ({ p, d })));
  const recurringNoFx = recurringDue.filter(({ p }) => estimateMxn(p, fxUse) === null).length;
  const projPlatforms = sumBy(recurringDue, ({ p }) => estimateMxn(p, fxUse) ?? 0);
  const projPending = ledger.filter((r) => r.status === "Pendiente" && !r.platform && inRange(r.due));
  const projPendingIn = sumBy(projPending.filter((r) => r.type === "income"), (r) => cash(r) ?? 0);
  const projPendingOut = sumBy(projPending.filter((r) => r.type === "expense"), (r) => cash(r) ?? 0);
  const projResult = cents(sel.result + projRenewals + projPendingIn - projPlatforms - projPendingOut);

  // Desglose del Resumen: movimientos del periodo (pagados y pendientes). Los automáticos van
  // agrupados por categoría y se despliegan cobro por cobro.
  function Breakdown(type: "income" | "expense", title: string) {
    const rows = ledger.filter((r) => r.type === type && r.status !== "Anulado" && inRange(r.paid || r.due));
    const manual = rows.filter((r) => !r.auto).sort((a, b) => (b.paid || b.due).localeCompare(a.paid || a.due));
    const groups = new Map<string, LedgerRow[]>();
    for (const r of rows.filter((x) => x.auto)) groups.set(r.category, [...(groups.get(r.category) ?? []), r]);
    const paidTotal = sumBy(rows.filter((r) => r.status === "Aplicado"), (r) => (type === "income" ? netOf(r) : cash(r) ?? 0));
    // Ingresos: también las renovaciones de suscripciones vigentes que aún no se cobran, con su fecha.
    const toCollect = type === "income" ? upcomingCharges : [];
    const toPay = type === "expense" ? recurringDue : [];
    const pendingTotal = cents(
      sumBy(rows.filter((r) => r.status === "Pendiente"), (r) => cash(r) ?? 0) + sumBy(toCollect, (c) => c.amount) + sumBy(toPay, ({ p }) => estimateMxn(p, fxUse) ?? 0),
    );
    const total = (list: LedgerRow[]) => sumBy(list, (r) => (type === "income" ? netOf(r) : cash(r) ?? 0));
    const tableRows: ReactNode[][] = [
      ...[...groups.entries()].map(([category, list]): ReactNode[] => [
        "Varias",
        <details key={category}>
          <summary className="cursor-pointer"><strong className="font-medium">{category}</strong><small className="block text-[0.75rem] text-[#7C877F]">Automático · {list.length} movimiento(s) · clic para ver el detalle</small></summary>
          <ul className="mt-2 flex flex-col gap-1 border-l border-line pl-3 text-[0.78rem] text-[#5B675F]">
            {[...list].sort((a, b) => (b.paid || b.due).localeCompare(a.paid || a.due)).map((r) => (
              <li key={r.id} className="flex justify-between gap-3"><span>{pretty(r.paid || r.due)} · {r.concept}{r.party ? ` · ${r.party}` : ""}</span><span className="whitespace-nowrap">{mx(netOf(r))}</span></li>
            ))}
          </ul>
        </details>,
        <Pill key="s" tone="auto">Automático</Pill>,
        <span key="t" className="whitespace-nowrap">{mx(total(list))}</span>,
      ]),
      ...manual.map((r): ReactNode[] => [
        pretty(r.paid || r.due),
        <span key="c"><strong className="font-medium">{r.concept}</strong><small className="block text-[0.75rem] text-[#7C877F]">{[r.category, r.party].filter(Boolean).join(" · ")}</small></span>,
        <Pill key="s" tone={r.status === "Pendiente" ? (r.due < today ? "late" : "warn") : undefined}>{r.status}</Pill>,
        <span key="t" className="whitespace-nowrap">{cash(r) === null ? "—" : mx(type === "income" ? netOf(r) : cash(r))}</span>,
      ]),
      ...toPay.map(({ p, d }, i): ReactNode[] => [
        pretty(d),
        <span key={`p${i}`}><strong className="font-medium">{p.name}</strong><small className="block text-[0.75rem] text-[#7C877F]">Recurrente · {p.frequency} · {mx(p.amount)} {p.currency}{p.currency === "USD" && fxUse ? ` × ${fxUse}` : ""}</small></span>,
        <Pill key={`ps${i}`} tone={d < today ? "late" : "warn"}>{d < today ? "Por confirmar" : "Por pagar"}</Pill>,
        <span key={`pt${i}`} className="whitespace-nowrap">{estimateMxn(p, fxUse) === null ? "Falta tipo de cambio" : mx(estimateMxn(p, fxUse))}</span>,
      ]),
      ...toCollect.map((c, i): ReactNode[] => [
        pretty(c.date),
        <span key={`u${i}`}><strong className="font-medium">Renovación · {c.name}</strong><small className="block text-[0.75rem] text-[#7C877F]">Suscripción vigente · neto estimado{c.note ? ` · ${c.note}` : ""}</small></span>,
        <Pill key={`s${i}`} tone="warn">Por cobrar</Pill>,
        <span key={`t${i}`} className="whitespace-nowrap">{mx(c.amount)}</span>,
      ]),
    ];
    return (
      <Panel title={title}>
        <p className="mb-2 text-[0.82rem] text-[#7C877F]">Pagados {mx(paidTotal)}{pendingTotal ? ` · Pendientes ${mx(pendingTotal)}` : ""}</p>
        <Table heads={["Fecha", "Concepto", "Estado", "Importe MXN"]} empty="No hay movimientos en este periodo." rows={tableRows} />
      </Panel>
    );
  }

  function exportExcel() {
    const header = ["Fecha prevista", "Fecha real", "Estado", "Categoría", "Concepto", "Cliente / proveedor", "Moneda", "Importe original", "Tipo de cambio", "Comisión MXN", "Impuesto MXN", "Total del banco MXN", "Flujo MXN", "Forma de pago", "Tipo de gasto", "Referencia", "Notas", "Origen"];
    const byType = (t: MovementType) => [
      header,
      ...ledger.filter((r) => r.type === t && (r.paid || r.due).startsWith(year)).sort((a, b) => (b.paid || b.due).localeCompare(a.paid || a.due)).map((r) => [
        r.due, r.paid, r.status, r.category, r.concept, r.party, r.currency, r.amount, r.fx, r.fee, r.tax, r.real, cash(r) === null ? "" : netOf(r), r.method, r.cost, r.reference, r.notes, r.auto ? "Automático" : "Manual",
      ]),
    ];
    const book = xlsx([
      ["Resumen", [["Mes", "Ingresos netos", "Gastos", "Resultado de caja", "Capital neto", "Flujo neto", "Saldo al corte"], ...months.map((m) => [m.key, m.income, m.expense, m.result, m.capital, m.cash, balanceAt(dayAdd(monthAdd(`${m.key}-01`, 1), -1), applied, s)])]],
      ["Ingresos", byType("income")], ["Gastos", byType("expense")], ["Capital", byType("capital")],
      ["Plataformas", [["Servicio", "Categoría", "Periodicidad", "Moneda", "Importe", "Próximo vencimiento", "Estimado MXN", "Estado"], ...platforms.map((p) => [p.name, p.category, p.frequency, p.currency, p.amount, nextPlatform(p, ledger), estimateMxn(p, s.fx) ?? "", p.active ? "Activa" : "Inactiva"])]],
    ]);
    const url = URL.createObjectURL(book);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Lemy_control_financiero_${year}.xlsx`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }

  // ── Secciones ──────────────────────────────────────────────────────────
  const scale = Math.max(1, ...bars.flatMap((m) => [Math.abs(m.income), m.expense]));
  const mrr = data.mrr.base * s.empieza + data.mrr.plus * s.gestiona;
  const marketing = sumBy(monthRows.filter((r) => ["Marketing", "Publicidad"].includes(r.category)), (r) => cash(r) ?? 0);
  const newCustomers = monthRows.filter((r) => r.auto && r.category === "Inscripción").length;

  const monthlyPlatforms = sumBy(platforms.filter((p) => p.active), (p) => (estimateMxn(p, s.fx) ?? 0) / { Mensual: 1, Trimestral: 3, Semestral: 6, Anual: 12 }[p.frequency]);
  const plannedOther = sumBy(budgets.filter((b) => b.month === month && !platforms.some((p) => p.active && p.category === b.category)), (b) => b.amount);
  const fixed = proj.fixed === "" ? cents(monthlyPlatforms + plannedOther) : Number(proj.fixed);
  const revenue = cents(proj.empieza * s.empieza + proj.gestiona * s.gestiona);
  const variable = cents((proj.empieza + proj.gestiona) * proj.variable);
  const perTherapist = proj.empieza + proj.gestiona ? revenue / (proj.empieza + proj.gestiona) - proj.variable : 0;

  return (
    <div>
      {data.autoNotes.map((n) => <p key={n} className="mb-2 rounded-lg border border-[#eadfc9] bg-[#faf5e8] px-3 py-2 text-[0.82rem] text-[#765423]">{n}</p>)}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav className="flex flex-wrap gap-1.5" aria-label="Secciones de finanzas">
          {SECTIONS.map(([key, label]) => (
            <button key={key} type="button" onClick={() => { setSection(key); setFilter({ scope: "Periodo", status: "Todos", query: "" }); }}
              className={`cursor-pointer rounded-full border px-3 py-1.5 text-[0.8rem] font-medium ${section === key ? "border-forest bg-forest text-white" : "border-line bg-white text-forest hover:bg-sage-white"}`}>
              {label}
            </button>
          ))}
        </nav>
        <div className="flex flex-wrap items-center gap-2 text-[0.82rem] font-medium text-forest">
          <label className="flex items-center gap-2">Del
            <input type="date" value={from} min="2000-01-01" max="2099-12-31" className="rounded-lg border border-line bg-white px-2 py-1.5"
              onChange={(e) => {
                // El navegador también avisa de un "cambio" al usar las flechas de mes, así que aquí
                // solo se guarda la fecha; abrir el calendario de la final cerraría el de la inicial.
                const v = e.target.value;
                if (!v) return;
                setRange({ from: v, to: to < v ? v : to });
                openToNext.current = true;
              }}
              onKeyDown={(e) => { if (e.key === "Enter") goToEnd(); }}
              onBlur={goToEnd} />
          </label>
          <label className="flex items-center gap-2">al
            <input ref={toRef} type="date" value={to} min={from} max="2099-12-31" className="rounded-lg border border-line bg-white px-2 py-1.5"
              onChange={(e) => e.target.value && setRange({ from, to: e.target.value })} />
          </label>
        </div>
      </div>

      {section === "resumen" && (
        <>
          <div className="mt-4 flex flex-wrap gap-2">
            <button className={btnPrimary} onClick={() => openLedger("income")}>Registrar ingreso</button>
            <button className={btn} onClick={() => openLedger("expense")}>Registrar gasto</button>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Metric label="Ingresos netos" value={mx(sel.income)} note={`Del ${pretty(from)} al ${pretty(to)}`} />
            <Metric label="Gastos pagados" value={mx(sel.expense)} note="Total real en MXN" />
            <Metric emphasis label="Resultado del periodo" value={mx(sel.result)} note={`Margen de flujo ${pct(sel.income > 0 ? sel.result / sel.income : null)}`} />
            <Metric label="Proyección de periodo" value={mx(projResult)} note={`Al ${pretty(to)}: suma ${mx(cents(projRenewals + projPendingIn))} por cobrar (${upcomingCharges.length} renovación(es)) y resta ${mx(cents(projPlatforms + projPendingOut))} por pagar${recurringNoFx ? ` (${recurringNoFx} cargo(s) en USD sin tipo de cambio no se cuentan)` : ""}`} />
          </div>
          {upcomingCharges.length > 0 && (
            <details className="mt-3 rounded-2xl border border-line bg-card px-5 py-3 text-[0.84rem] text-forest">
              <summary className="cursor-pointer font-medium">Renovaciones de suscripción por cobrar en el periodo ({mx(projRenewals)})</summary>
              <ul className="mt-2 flex flex-col gap-1">
                {upcomingCharges.map((c, i) => (
                  <li key={i} className="flex justify-between gap-3 border-b border-line py-1.5 last:border-0"><span>{pretty(c.date)} · {c.name}{c.note ? <small className="ml-1 text-[#7C877F]">({c.note})</small> : null}</span><span>{mx(c.amount)}</span></li>
                ))}
              </ul>
              <p className="mt-2 text-[0.75rem] text-[#9AA59D]">Lo calcula Stripe para la próxima factura de cada terapeuta (con sus cupones y créditos aplicados) y se resta la comisión de Stripe estimada, igual que en lo cobrado. Los meses posteriores repiten el precio de lista, salvo cupones permanentes o que aún duren. Las suscripciones canceladas no se renuevan.</p>
            </details>
          )}
          <div className="mt-1 grid gap-4 lg:grid-cols-[1.55fr_1fr]">
            <Panel title="Ingresos y gastos del periodo">
              <div className="mb-2 flex gap-4 text-[0.75rem] text-[#7C877F]"><span><b className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-[#bcd5cf]" />Ingresos netos</span><span><b className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-[#e4d5c5]" />Gastos</span></div>
              <div className="flex flex-col gap-2">
                {bars.map((m) => (
                  <div key={m.key} className="grid grid-cols-[3rem_1fr] items-center gap-2">
                    <small className="text-[#7C877F]">{m.label}</small>
                    <div className="grid grid-cols-2 gap-1.5">
                      {[[m.income, "bg-[#bcd5cf]"], [m.expense, "bg-[#e4d5c5]"]].map(([v, c], i) => (
                        <div key={i} className="relative min-h-[1.3rem] overflow-hidden rounded bg-[#f1f4f3] px-2 py-0.5 text-right text-[0.72rem] font-medium">
                          <i className={`absolute inset-y-0 left-0 ${c}`} style={{ width: `${(Math.abs(v as number) / scale) * 100}%` }} />
                          <span className="relative">{mx(v as number)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </Panel>
            <Panel title={`Acumulado de ${year}`}>
              <Kv k="Ingresos netos" v={mx(yearTotal.income)} />
              <Kv k="Gastos pagados" v={mx(yearTotal.expense)} />
              <Kv k="Resultado de caja" v={mx(yearTotal.result)} />
              <Kv k="Capital neto" v={mx(yearTotal.capital)} />
              <Kv k="Inscripciones cobradas (periodo)" v={monthRows.filter((r) => r.category === "Inscripción").length} />
              <Kv k="Renovaciones cobradas (periodo)" v={monthRows.filter((r) => r.category === "Renovación").length} />
              <Kv k="Suscripciones activas hoy" v={data.mrr.base + data.mrr.plus} />
            </Panel>
          </div>
          <Panel title="Vencimientos de los próximos 14 días">
            <Table heads={["Concepto", "Fecha", "Estado", ""]} empty="No hay vencimientos en este periodo."
              rows={dueList.map((r) => [
                <span key="c"><strong className="font-medium">{r.name}</strong><small className="block text-[0.75rem] text-[#7C877F]">{r.detail}</small></span>,
                pretty(r.due), <Pill key="s" tone={r.due < today ? "late" : "warn"}>{r.due < today ? "Vencido" : "Próximo"}</Pill>,
                <button key="b" className={btn} onClick={r.open}>Revisar</button>,
              ])} />
          </Panel>
          {Breakdown("income", "Ingresos del periodo")}
          {Breakdown("expense", "Gastos del periodo")}
        </>
      )}

      {section === "ingresos" && Movements({ type: "income", title: "Ingresos", sub: "Suscripciones (ya neto de la comisión de Stripe), reembolsos y comisiones de cobros con tarjeta llegan solos. Aquí solo capturas ventas o alianzas que no pasen por Stripe.", action: "Registrar ingreso" })}
      {section === "descuentos" && (() => {
        const rows = (data.discounts ?? []).filter((d) => inScope(d.date));
        const byCoupon = new Map<string, { n: number; discount: number }>();
        for (const d of rows) byCoupon.set(d.coupon, { n: (byCoupon.get(d.coupon)?.n ?? 0) + 1, discount: cents((byCoupon.get(d.coupon)?.discount ?? 0) + d.discount) });
        const discount = sumBy(rows, (d) => d.discount);
        const list = sumBy(rows, (d) => d.list);
        return (
          <>
            <div className="mt-4 flex flex-wrap items-end gap-3">
              <Field label="Ver"><select className={inputCls} value={filter.scope} onChange={(e) => setFilter({ ...filter, scope: e.target.value })}>{["Periodo", "Año", "Todo"].map((v) => <option key={v}>{v}</option>)}</select></Field>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Metric label="Descuentos otorgados" value={mx(discount)} note={`${rows.length} cobro(s) con descuento`} />
              <Metric label="Precio de lista" value={mx(list)} note="Lo que se habría cobrado sin descuento" />
              <Metric label="Cobrado" value={mx(sumBy(rows, (d) => d.paid))} />
              <Metric label="Descuento promedio" value={list > 0 ? pct(discount / list) : "—"} note="Sobre el precio de lista" />
            </div>
            <Panel title="Por cupón">
              <Table heads={["Cupón", "Cobros", "Descuento total"]} empty="No hay descuentos en este periodo."
                rows={[...byCoupon.entries()].sort((a, b) => b[1].discount - a[1].discount).map(([name, v]) => [name, v.n, mx(v.discount)])} />
            </Panel>
            <Panel title="Detalle">
              <Table heads={["Fecha", "Cliente", "Cupón", "Lista", "Descuento", "Cobrado"]} empty="No hay descuentos en este periodo."
                rows={rows.map((d) => [pretty(d.date), d.party || "—", d.coupon, mx(d.list), <span key="d" className="text-rose-deep">-{mx(d.discount)}</span>, mx(d.paid)])} />
            </Panel>
            <p className="mt-2 text-[0.75rem] text-[#9AA59D]">Se leen solos de las facturas de Stripe (fundadores, referidos y cualquier cupón). Un cobro en $0 por descuento del 100 % también aparece aquí.</p>
          </>
        );
      })()}
      {section === "creditos" && (() => {
        const all = data.credits ?? [];
        const labels = { active: "Vigente", exhausted: "Usado", expired: "Vencido", cancelled: "Cancelado" } as const;
        const issued = sumBy(all, (c) => c.amount);
        const open = sumBy(all.filter((c) => c.status === "active"), (c) => c.remaining);
        // Al vencer o cancelarse, "queda" conserva lo que no se alcanzó a usar.
        const lost = sumBy(all.filter((c) => c.status === "expired" || c.status === "cancelled"), (c) => c.remaining);
        const applied = cents(issued - open - lost);
        const byTherapist = new Map<string, { name: string; open: number }>();
        for (const c of all) if (c.status === "active") byTherapist.set(c.therapistId, { name: c.therapist, open: cents((byTherapist.get(c.therapistId)?.open ?? 0) + c.remaining) });
        return (
          <>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Metric label="Créditos asignados" value={mx(issued)} note={`${all.length} crédito(s) en total`} />
              <Metric label="Aplicados en cobros" value={mx(applied)} note="Ya descontados de una factura" />
              <Metric label="Saldo vigente" value={mx(open)} note="Pendiente de aplicarse (pasivo con terapeutas)" emphasis />
              <Metric label="Vencidos o cancelados" value={mx(lost)} note="No se usaron" />
            </div>
            <Panel title="Saldo vigente por terapeuta">
              <Table heads={["Terapeuta", "Saldo"]} empty="No hay créditos vigentes."
                rows={[...byTherapist.values()].sort((a, b) => b.open - a.open).map((v) => [v.name, mx(v.open)])} />
            </Panel>
            <Panel title="Detalle">
              <Table heads={["Asignado", "Terapeuta", "Monto", "Queda", "Motivo", "Estado", "Vence"]} empty="Todavía no se asigna ningún crédito."
                rows={all.map((c) => [pretty(c.createdAt), c.therapist, mx(c.amount), mx(c.remaining), c.reason, labels[c.status], pretty(c.expiresAt)])} />
            </Panel>
            <p className="mt-2 text-[0.75rem] text-[#9AA59D]">Los créditos se asignan y cancelan desde Admin → Usuarios → ficha del terapeuta. Duran 3 meses y se descuentan solos en su siguiente cobro; esto es solo el reporte.</p>
          </>
        );
      })()}
      {section === "gastos" && Movements({ type: "expense", title: "Gastos", sub: "Tecnología, plataformas, marketing, publicidad, nómina y operación.", action: "Registrar gasto" })}
      {section === "capital" && Movements({ type: "capital", title: "Capital", sub: "Aportaciones, préstamos y retiros.", action: "Registrar movimiento" })}

      {section === "plataformas" && (
        <Panel title="Servicios contratados" actions={<button className={btnPrimary} onClick={() => setDialog({ kind: "platforms", record: { category: "Suscripciones digitales", currency: "MXN", frequency: "Mensual", due: today, active: true } })}>Agregar plataforma</button>}>
          <p className="mb-3 rounded-lg bg-[#f3f1eb] px-3 py-2 text-[0.82rem]">El estimado usa el tipo de cambio de Configuración. Cada cargo real conserva el total del banco o su propio tipo de cambio.</p>
          <Table heads={["Plataforma", "Frecuencia", "Importe original", "Estimado MXN", "Siguiente cargo", ""]} empty="Agrega tus servicios en pesos o dólares (Vercel, Supabase, Resend…)."
            rows={[...platforms].sort((a, b) => nextPlatform(a, ledger).localeCompare(nextPlatform(b, ledger))).map((p) => {
              const due = nextPlatform(p, ledger);
              return [
                <span key="n"><strong className="font-medium">{p.name}</strong><small className="block text-[0.75rem] text-[#7C877F]">{p.category}</small></span>,
                p.frequency, `${mx(p.amount)} ${p.currency}`, mx(estimateMxn(p, fxUse)),
                p.active ? <span key="d">{pretty(due)} {due < today && <Pill tone="late">Vencido</Pill>}</span> : <Pill>Inactiva</Pill>,
                <span key="a" className="flex gap-2">{p.active && <button className={btnPrimary} onClick={() => payPlatform(p)}>Registrar cargo</button>}<button className={btn} onClick={() => setDialog({ kind: "platforms", record: { ...p } })}>Editar</button></span>,
              ];
            })} />
        </Panel>
      )}

      {section === "presupuesto" && Budgets()}

      {section === "proyecciones" && (
        <>
          {(() => {
            // Proyección con lo recurrente: suscripciones de terapeutas (tarifa de lista, sin bajas ni altas)
            // y cargos de Plataformas calculados desde su plantilla; más lo ya pendiente en el libro.
            const until = projTo < today ? today : projTo;
            const curMonth = monthOf(today);
            const keys: string[] = [];
            for (let k = curMonth; k <= monthOf(until); k = monthOf(monthAdd(`${k}-01`, 1))) keys.push(k);
            const occ = platforms.filter((p) => p.active).flatMap((p) => platformOccurrences(p, ledger, until).map((d) => ({ p, d })));
            const missingFx = occ.filter(({ p }) => estimateMxn(p, fxUse) === null).length;
            // Lo vencido y aún sin confirmar se cuenta en el mes en curso.
            const bucket = (d: string) => (monthOf(d) < curMonth ? curMonth : monthOf(d));
            const pending = ledger.filter((r) => r.status === "Pendiente" && !r.platform && r.due <= until);
            let acc = 0;
            const rows = keys.map((k) => {
              // Renovaciones de Stripe del mes (con descuentos y créditos); en el mes en curso, solo las que faltan.
              const recurringIncome = sumBy(
                (data.upcoming ?? []).flatMap((u) => u.charges).filter((c) => monthOf(c.date) === k && (k !== curMonth || c.date >= today)),
                (c) => c.net,
              );
              const pIn = sumBy(pending.filter((r) => r.type === "income" && bucket(r.due) === k), (r) => cash(r) ?? 0);
              const recurringOut = sumBy(occ.filter(({ d }) => bucket(d) === k), ({ p }) => estimateMxn(p, fxUse) ?? 0);
              const pOut = sumBy(pending.filter((r) => r.type === "expense" && bucket(r.due) === k), (r) => cash(r) ?? 0);
              const income = cents(recurringIncome + pIn);
              const expense = cents(recurringOut + pOut);
              acc = cents(acc + income - expense);
              return { k, income, expense, result: cents(income - expense), acc };
            });
            return (
              <Panel title="Proyección con ingresos y gastos recurrentes" actions={
                <label className="flex items-center gap-2 text-[0.82rem] font-medium text-forest">Proyectar hasta
                  <input type="date" value={projTo} min={today} max="2099-12-31" onChange={(e) => e.target.value && setProjTo(e.target.value)} className="rounded-lg border border-line bg-white px-2 py-1.5" />
                </label>
              }>
                <div className="mb-3 grid gap-3 sm:grid-cols-3">
                  <Metric label="Ingresos proyectados" value={mx(sumBy(rows, (r) => r.income))} note="Renovaciones según Stripe, con descuentos y créditos, netas de comisión" />
                  <Metric label="Gastos proyectados" value={mx(sumBy(rows, (r) => r.expense))} note="Recurrentes + pendientes del libro" />
                  <Metric emphasis label="Resultado proyectado" value={mx(cents(sumBy(rows, (r) => r.income) - sumBy(rows, (r) => r.expense)))} />
                </div>
                <Table heads={["Mes", "Ingresos", "Gastos", "Resultado", "Acumulado"]} empty="Elige una fecha futura."
                  rows={rows.map((r) => [
                    longMonth(r.k), mx(r.income), mx(r.expense),
                    <span key="r" className={r.result < 0 ? "text-rose-deep" : ""}>{mx(r.result)}</span>,
                    <span key="a" className={r.acc < 0 ? "text-rose-deep" : ""}>{mx(r.acc)}</span>,
                  ])} />
                <p className="mt-2 text-[0.75rem] text-[#9AA59D]">
                  Supone que las suscripciones activas hoy se mantienen (no modela pruebas ni altas nuevas; las canceladas dejan de renovarse) y que los cargos recurrentes siguen su periodicidad. El mes en curso solo suma lo pendiente. Los gastos que no están marcados como recurrentes no se proyectan.
                  {missingFx > 0 ? ` ${missingFx} cargo(s) en USD no se cuentan porque falta el tipo de cambio en Configuración.` : ""}
                </p>
              </Panel>
            );
          })()}
          <Panel title="Supuestos de la proyección">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Terapeutas Empieza"><input type="number" min={0} className={inputCls} value={proj.empieza} onChange={(e) => setProj({ ...proj, empieza: Math.max(0, Number(e.target.value)) })} /></Field>
              <Field label="Terapeutas Gestiona"><input type="number" min={0} className={inputCls} value={proj.gestiona} onChange={(e) => setProj({ ...proj, gestiona: Math.max(0, Number(e.target.value)) })} /></Field>
              <Field label="Gasto fijo mensual en MXN" help="En blanco usa el costo mensual de plataformas y el presupuesto de las demás categorías."><input type="number" min={0} className={inputCls} value={proj.fixed} placeholder="Usar plataformas y presupuesto" onChange={(e) => setProj({ ...proj, fixed: e.target.value })} /></Field>
              <Field label="Costo variable por terapeuta"><input type="number" min={0} className={inputCls} value={proj.variable} onChange={(e) => setProj({ ...proj, variable: Math.max(0, Number(e.target.value)) })} /></Field>
            </div>
          </Panel>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Metric label="Ingreso mensual" value={mx(revenue)} note="A tarifa de lista, sin descuentos" />
            <Metric label="Ingreso en 12 meses" value={mx(cents(revenue * 12))} note="Bruto proyectado" />
            <Metric label="Resultado mensual" value={mx(cents(revenue - variable - fixed))} note={`Fijo ${mx(fixed)} · variable ${mx(variable)}`} />
            <Metric label="Punto de equilibrio" value={perTherapist > 0 ? `${Math.ceil(fixed / perTherapist)} terapeutas` : "—"} note="Con esta mezcla de planes y costo variable" />
          </div>
        </>
      )}

      {section === "reportes" && (
        <>
          <div className="mt-4 flex justify-end"><button className={btnPrimary} onClick={exportExcel}>Descargar Excel</button></div>
          <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Metric label="Ingreso recurrente mensual" value={mx(mrr)} note={`${data.mrr.base} Empieza + ${data.mrr.plus} Gestiona, a tarifa de lista`} />
            <Metric label="Ingreso recurrente anualizado" value={mx(cents(mrr * 12))} note="Mensual × 12" />
            <Metric label="Costo de adquisición" value={newCustomers ? mx(cents(marketing / newCustomers)) : "—"} note={`Marketing y publicidad del mes entre ${newCustomers} nuevo(s) cliente(s) de pago`} />
            <Metric label="Gasto de adquisición del mes" value={mx(marketing)} />
          </div>
          <Panel title={`Flujo de efectivo ${year}`}>
            <Table heads={["Mes", "Ingresos netos", "Gastos", "Resultado", "Capital neto", "Flujo neto"]} empty=""
              rows={months.map((m) => [m.label, mx(m.income), mx(m.expense), <span key="r" className={m.result < 0 ? "text-rose-deep" : ""}>{mx(m.result)}</span>, mx(m.capital), <span key="f" className={m.cash < 0 ? "text-rose-deep" : ""}>{mx(m.cash)}</span>])} />
          </Panel>
        </>
      )}

      {section === "config" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Planes de Lemy" actions={<button className={btnPrimary} onClick={() => setDialog({ kind: "settings", record: { ...s } })}>Editar configuración</button>}>
            <Kv k="Empieza mensual" v={mx(s.empieza)} /><Kv k="Gestiona mensual" v={mx(s.gestiona)} />
            <p className="mt-2 text-[0.75rem] text-[#9AA59D]">Solo para proyecciones y el ingreso recurrente de este panel; los cobros reales vienen de Stripe.</p>
          </Panel>
          <Panel title="Caja y proyecciones">
            <Kv k="Saldo inicial" v={mx(s.opening)} /><Kv k="Fecha de arranque de caja" v={pretty(s.openingDate)} />
            <Kv k="Tipo de cambio estimado" v={s.fx ? `${s.fx} MXN por USD` : "Sin definir"} />
          </Panel>
        </div>
      )}

      <ChargeConfirm items={confirmItems} fx={fxUse} onDone={refresh} />
      {dialog && <RecordDialog providers={providers} platforms={platforms} nextCharge={(p) => nextPlatform(p, ledger)} dialog={dialog} onClose={() => setDialog(null)} onSaved={saved} onRefresh={refresh} />}
    </div>
  );
}
