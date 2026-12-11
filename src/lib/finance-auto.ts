import { createServiceClient } from "@/lib/supabase/service";
import { getStripe } from "@/lib/stripe";
import {
  DEFAULT_SETTINGS, type BudgetRow, type FinanceSettings, type LedgerRow, type PlatformRow,
} from "@/lib/finance-model";

// Datos del panel financiero: lo capturado a mano (tabla finance_records) más
// los ingresos que Lemy ya conoce solo: suscripciones cobradas en Stripe y
// comisiones de los pagos con tarjeta (card_payments). Las filas automáticas
// llevan auto: true y el panel no las deja editar.

export type FinanceData = {
  ledger: LedgerRow[];
  platforms: PlatformRow[];
  budgets: BudgetRow[];
  settings: FinanceSettings;
  mrr: { base: number; plus: number };
  autoNotes: string[];
};

const mxDate = (d: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

const blank = {
  fx: "" as const, fee: "" as const, tax: "" as const, real: "" as const, method: "Tarjeta (Stripe)",
  cost: "", notes: "", reference: "", platform: "", occurrence: "", currency: "MXN" as const, status: "Aplicado" as const,
};

async function subscriptionIncome(notes: string[]): Promise<LedgerRow[]> {
  try {
    const stripe = getStripe();
    const since = Math.floor(Date.now() / 1000) - 400 * 24 * 3600;
    const rows: LedgerRow[] = [];
    for await (const inv of stripe.invoices.list({ status: "paid", created: { gte: since }, limit: 100 })) {
      if (rows.length >= 1000) break;
      const paidAt = inv.status_transitions?.paid_at;
      const amount = (inv.amount_paid ?? 0) / 100;
      if (!paidAt || amount <= 0 || (inv.currency ?? "mxn") !== "mxn") continue;
      const day = mxDate(new Date(paidAt * 1000));
      const first = inv.billing_reason === "subscription_create";
      rows.push({
        ...blank,
        id: `auto-inv-${inv.id}`,
        type: "income",
        category: first ? "Inscripción" : "Renovación",
        due: day,
        paid: day,
        concept: `${first ? "Primer cobro" : "Renovación"} de suscripción`,
        party: inv.customer_name || inv.customer_email || "",
        amount,
        reference: inv.number || inv.id || "",
        auto: true,
      });
    }
    return rows;
  } catch (e) {
    console.error("[finanzas] facturas de Stripe:", e instanceof Error ? e.message : e);
    notes.push("No se pudieron leer los cobros de suscripción de Stripe. Se muestran solo los demás datos.");
    return [];
  }
}

async function cardCommissions(db: ReturnType<typeof createServiceClient>, notes: string[]): Promise<LedgerRow[]> {
  const { data, error } = await db
    .from("card_payments")
    .select("appointment_id, lemy_fee_cents, paid_at, status")
    .gt("lemy_fee_cents", 0)
    .neq("status", "refunded")
    .order("paid_at", { ascending: false })
    .limit(2000);
  if (error) {
    notes.push("No se pudieron leer las comisiones de pagos con tarjeta.");
    return [];
  }
  return (data ?? []).map((r) => {
    const day = mxDate(new Date(r.paid_at as string));
    return {
      ...blank,
      id: `auto-fee-${r.appointment_id}`,
      type: "income" as const,
      category: "Comisión de cobros",
      due: day,
      paid: day,
      concept: "Comisión por cobro con tarjeta",
      party: "Pago de consulta",
      amount: (r.lemy_fee_cents as number) / 100,
      reference: r.appointment_id as string,
      auto: true,
    };
  });
}

export async function loadFinance(): Promise<FinanceData> {
  const db = createServiceClient();
  const notes: string[] = [];
  const [records, subs, fees, therapists] = await Promise.all([
    db.from("finance_records").select("kind, id, data, revision"),
    subscriptionIncome(notes),
    cardCommissions(db, notes),
    db.from("therapists").select("subscription_plan, subscription_status"),
  ]);
  if (records.error) notes.push("Falta correr la migración 0068 en Supabase (tabla de finanzas).");

  const manual = { ledger: [] as LedgerRow[], platforms: [] as PlatformRow[], budgets: [] as BudgetRow[] };
  let settings = { ...DEFAULT_SETTINGS };
  for (const r of records.data ?? []) {
    const row = { ...(r.data as object), id: r.id, revision: r.revision };
    if (r.kind === "settings") settings = { ...settings, ...(r.data as Partial<FinanceSettings>) };
    else if (r.kind === "ledger") manual.ledger.push(row as LedgerRow);
    else if (r.kind === "platforms") manual.platforms.push(row as PlatformRow);
    else if (r.kind === "budgets") manual.budgets.push(row as BudgetRow);
  }

  const active = (therapists.data ?? []).filter((t) => t.subscription_status === "active");
  return {
    ledger: [...manual.ledger, ...subs, ...fees],
    platforms: manual.platforms,
    budgets: manual.budgets,
    settings,
    mrr: {
      base: active.filter((t) => t.subscription_plan !== "plus").length,
      plus: active.filter((t) => t.subscription_plan === "plus").length,
    },
    autoNotes: notes,
  };
}
