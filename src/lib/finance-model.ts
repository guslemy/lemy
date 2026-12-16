// Lógica del panel financiero (Admin → Finanzas). Funciones puras, sin acceso a
// base de datos: las usan tanto el servidor (validar) como el navegador (mostrar).
// Adaptado del portal de control financiero de Lemy.

export const CATEGORIES = {
  income: ["Inscripción", "Renovación", "Venta", "Cambio de plan", "Reactivación", "Alianza comercial", "Otro ingreso", "Reembolso"],
  expense: [
    "Tecnología", "Suscripciones digitales", "Desarrollo", "Marketing", "Publicidad", "Sueldos",
    "Honorarios", "Prestaciones", "Administración", "Comisiones", "Impuestos", "Propiedad intelectual", "Otro gasto",
  ],
  capital: ["Aportación", "Préstamo recibido", "Retiro de socios", "Pago de principal"],
} as const;

export type MovementType = keyof typeof CATEGORIES;
export type FinanceKind = "ledger" | "platforms" | "budgets" | "settings";
export const FINANCE_KINDS: FinanceKind[] = ["ledger", "platforms", "budgets", "settings"];
export const FREQUENCIES = ["Mensual", "Trimestral", "Semestral", "Anual"] as const;
export const STATUSES = ["Aplicado", "Pendiente", "Anulado"] as const;
export const COST_TYPES = ["Fijo", "Variable", "Extraordinario"] as const;

export type FinanceSettings = { empieza: number; gestiona: number; opening: number; openingDate: string; fx: number | "" };
export const DEFAULT_SETTINGS: FinanceSettings = { empieza: 249, gestiona: 399, opening: 0, openingDate: "", fx: "" };

export type LedgerRow = {
  id: string;
  type: MovementType;
  category: string;
  status: (typeof STATUSES)[number];
  due: string; // fecha prevista AAAA-MM-DD
  paid: string; // fecha real (solo si Aplicado)
  currency: "MXN" | "USD";
  fx: number | "";
  concept: string;
  party: string;
  amount: number;
  fee: number | "";
  tax: number | "";
  real: number | "";
  method: string;
  cost: string;
  notes: string;
  reference: string;
  platform: string;
  occurrence: string;
  // Comprobantes adjuntos (PDF, XML o imagen) guardados en Storage.
  files?: ReceiptFile[];
  // Solo filas automáticas (no se guardan en la base ni se pueden editar).
  auto?: boolean;
  revision?: number;
};

export type ReceiptFile = { name: string; path: string; size: number; uploadedAt: string };

export type PlatformRow = {
  id: string;
  name: string;
  category: string;
  currency: "MXN" | "USD";
  amount: number;
  due: string;
  frequency: (typeof FREQUENCIES)[number];
  active: boolean;
  notes: string;
  revision?: number;
};

export type BudgetRow = { id: string; month: string; category: string; amount: number; revision?: number };

export const cents = (n: number) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
export const pad = (n: number) => String(n).padStart(2, "0");

export const todayMx = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

export function monthAdd(value: string, delta: number): string {
  const [y, m, d] = value.split("-").map(Number);
  const last = new Date(Date.UTC(y, m + delta, 0));
  return last.toISOString().slice(0, 8) + pad(Math.min(last.getUTCDate(), d));
}

export function dayAdd(value: string, count: number): string {
  const d = new Date(value + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + count);
  return d.toISOString().slice(0, 10);
}

export const monthOf = (value: string) => value.slice(0, 7);

// Total real en MXN de un movimiento. null = falta el tipo de cambio (USD).
export function cash(row: Pick<LedgerRow, "type" | "category" | "currency" | "amount" | "fx" | "fee" | "tax" | "real">): number | null {
  const extra = Number(row.tax || 0);
  const fee = Number(row.fee || 0);
  if (row.real !== "" && row.real != null) return cents(Number(row.real));
  if (row.currency === "USD" && !row.fx) return null;
  const base = Number(row.amount) * (row.currency === "USD" ? Number(row.fx) : 1);
  return row.type === "income" && row.category !== "Reembolso" ? cents(base + extra - fee) : cents(base + extra + fee);
}

export const sign = (row: Pick<LedgerRow, "type" | "category">) =>
  row.type === "expense" || ["Reembolso", "Retiro de socios", "Pago de principal"].includes(row.category) ? -1 : 1;

export const netOf = (row: LedgerRow) => (cash(row) ?? 0) * sign(row);

// Fecha del siguiente cargo pendiente de una plataforma recurrente.
export function nextPlatform(p: PlatformRow, ledger: LedgerRow[]): string {
  const dates = new Set(ledger.filter((r) => r.platform === p.id && r.status === "Aplicado").map((r) => r.occurrence));
  const step = { Mensual: 1, Trimestral: 3, Semestral: 6, Anual: 12 }[p.frequency];
  let occurrence = p.due;
  for (let n = 1; dates.has(occurrence); n++) occurrence = monthAdd(p.due, n * step);
  return occurrence;
}

// Cargos futuros de una plataforma recurrente hasta una fecha (solo cálculo; no se guardan registros).
export function platformOccurrences(p: PlatformRow, ledger: LedgerRow[], until: string): string[] {
  const step = { Mensual: 1, Trimestral: 3, Semestral: 6, Anual: 12 }[p.frequency];
  const first = nextPlatform(p, ledger);
  const out: string[] = [];
  for (let n = 0; n < 600; n++) {
    const d = monthAdd(first, n * step);
    if (d > until) break;
    out.push(d);
  }
  return out;
}

export const estimateMxn =(p: PlatformRow, fx: number | "") =>
  p.currency === "USD" ? (fx ? cents(p.amount * Number(fx)) : null) : p.amount;

export const sumBy = <T,>(rows: T[], fn: (r: T) => number) => cents(rows.reduce((t, r) => t + fn(r), 0));

export type Totals = { income: number; expense: number; capital: number; result: number; cash: number };

export function totals(rows: LedgerRow[]): Totals {
  const income = sumBy(rows.filter((r) => r.type === "income"), netOf);
  const expense = sumBy(rows.filter((r) => r.type === "expense"), (r) => cash(r) ?? 0);
  const capital = sumBy(rows.filter((r) => r.type === "capital"), netOf);
  return { income, expense, capital, result: cents(income - expense), cash: cents(income - expense + capital) };
}

// Saldo de caja al corte: saldo inicial + movimientos aplicados hasta esa fecha.
export function balanceAt(until: string, applied: LedgerRow[], s: FinanceSettings): number {
  const includeOpening = !s.openingDate || s.openingDate <= until;
  return cents(
    (includeOpening ? Number(s.opening) : 0) +
      sumBy(applied.filter((r) => r.paid <= until && (!s.openingDate || r.paid >= s.openingDate)), netOf),
  );
}

// ── Validación del lado del servidor ─────────────────────────────────────

class Invalid extends Error {}
const problem = (m: string): never => {
  throw new Invalid(m);
};
export const isInvalid = (e: unknown): e is Error => e instanceof Invalid;

const str = (x: unknown, n = 160) => String(x ?? "").trim().slice(0, n);
const choice = <T extends string>(v: unknown, values: readonly T[], label: string): T =>
  (values as readonly string[]).includes(String(v)) ? (String(v) as T) : problem(`Selecciona ${label}.`);

function num(value: unknown, label: string, o: { optional?: boolean; min?: number; max?: number } = {}): number | "" {
  const { optional = false, min = 0, max = 1_000_000_000 } = o;
  if (value === "" || value == null) {
    if (optional) return "";
    problem(`Completa ${label}.`);
  }
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) problem(`Revisa ${label}.`);
  return label === "el tipo de cambio" ? Math.round(n * 1e6) / 1e6 : cents(n);
}

function iso(value: unknown, optional = false): string {
  if (!value && optional) return "";
  const v = String(value ?? "");
  if (!/^20\d\d-\d\d-\d\d$/.test(v) || !Number.isFinite(Date.parse(v)) || new Date(v).toISOString().slice(0, 10) !== v) problem("Revisa la fecha.");
  return v;
}

type Raw = Record<string, unknown>;

export function normalize(kind: FinanceKind, x: Raw, old: Raw | null): Raw {
  if (kind === "settings") {
    return {
      empieza: num(x.empieza, "la tarifa Empieza", { min: 0.01 }),
      gestiona: num(x.gestiona, "la tarifa Gestiona", { min: 0.01 }),
      opening: num(x.opening, "el saldo inicial", { min: -1_000_000_000 }),
      openingDate: iso(x.openingDate, true),
      fx: num(x.fx, "el tipo de cambio", { optional: true, min: 0.000001, max: 10000 }),
    };
  }
  if (kind === "platforms") {
    return {
      name: str(x.name) || problem("Escribe el nombre de la plataforma."),
      category: choice(x.category, CATEGORIES.expense, "la categoría"),
      currency: choice(x.currency, ["MXN", "USD"] as const, "la moneda"),
      amount: num(x.amount, "el importe", { min: 0.01 }),
      due: iso(x.due),
      frequency: choice(x.frequency, FREQUENCIES, "la periodicidad"),
      active: !!x.active,
      notes: str(x.notes, 1200),
    };
  }
  if (kind === "budgets") {
    iso(`${x.month}-01`);
    return { month: String(x.month), category: choice(x.category, CATEGORIES.expense, "la categoría"), amount: num(x.amount, "el presupuesto") };
  }
  const type = choice(x.type, ["income", "expense", "capital"] as const, "el tipo de movimiento");
  const category = choice(x.category, CATEGORIES[type], "la categoría");
  const status = choice(x.status, STATUSES, "el estado");
  const due = iso(x.due);
  const paid = iso(x.paid, status !== "Aplicado");
  if (status === "Aplicado" && paid > todayMx()) problem("La fecha real no puede ser posterior a hoy.");
  const currency = choice(x.currency, ["MXN", "USD"] as const, "la moneda");
  const rate = num(x.fx, "el tipo de cambio", { optional: true, min: 0.000001, max: 10000 });
  const row = {
    type, category, status, due,
    paid: status === "Aplicado" ? paid : "",
    currency,
    fx: currency === "USD" ? rate : "",
    concept: str(x.concept) || problem("Escribe el concepto."),
    party: str(x.party),
    amount: num(x.amount, "el importe", { min: 0.01 }),
    fee: num(x.fee, "la comisión", { optional: true }),
    tax: num(x.tax, "el impuesto", { optional: true }),
    real: num(x.real, "el total real en MXN", { optional: true }),
    method: str(x.method),
    cost: type === "expense" ? choice(x.cost, COST_TYPES, "el tipo de gasto") : "",
    notes: str(x.notes, 1200),
    reference: str(x.reference, 250),
    // Un movimiento ya vinculado conserva su recurrencia; uno sin vínculo puede vincularse al editarlo.
    platform: str((old?.platform as string) || x.platform, 60),
    occurrence: (old?.occurrence as string) || iso(x.occurrence, true),
    // Los comprobantes solo se cambian desde receipts.ts; editar el registro no los toca.
    files: (old?.files as ReceiptFile[] | undefined) ?? [],
  };
  if (row.platform && (row.type !== "expense" || !row.occurrence)) problem("Revisa el gasto de la plataforma.");
  if (row.status === "Aplicado") {
    const c = cash(row as unknown as LedgerRow);
    if (c === null || c < 0) problem("Registra el tipo de cambio o el total real de banco. El neto debe ser positivo o cero.");
  }
  return row;
}
