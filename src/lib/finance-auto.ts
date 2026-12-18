import { createServiceClient } from "@/lib/supabase/service";
import { getStripe } from "@/lib/stripe";
import {
  DEFAULT_SETTINGS, cents, monthAdd, type BudgetRow, type FinanceSettings, type LedgerRow, type PlatformRow,
} from "@/lib/finance-model";

export type DiscountRow = {
  id: string;
  date: string;
  party: string;
  list: number; // precio de lista
  discount: number; // descuento aplicado
  paid: number; // lo que realmente se cobró
  coupon: string;
};

// Datos del panel financiero: lo capturado a mano (tabla finance_records) más
// los ingresos que Lemy ya conoce solo: suscripciones cobradas en Stripe y
// comisiones de los pagos con tarjeta (card_payments). Las filas automáticas
// llevan auto: true y el panel no las deja editar.

export type FinanceData = {
  ledger: LedgerRow[];
  platforms: PlatformRow[];
  budgets: BudgetRow[];
  settings: FinanceSettings;
  discounts: DiscountRow[];
  mrr: { base: number; plus: number };
  credits: CreditReportRow[];
  // Próximos cobros por terapeuta, ya con descuentos y créditos (neto estimado de la comisión de Stripe).
  upcoming: { name: string; charges: { date: string; gross: number; net: number; note: string }[] }[];
  autoNotes: string[];
};

// Créditos Lemy (tabla lemy_credits): se asignan desde Admin → Usuarios; aquí solo se reportan.
export type CreditReportRow = {
  id: string;
  therapistId: string;
  therapist: string;
  amount: number;
  remaining: number;
  reason: string;
  status: "active" | "exhausted" | "expired" | "cancelled";
  createdAt: string;
  expiresAt: string;
};

async function loadCredits(db: ReturnType<typeof createServiceClient>, notes: string[]): Promise<CreditReportRow[]> {
  const { data, error } = await db
    .from("lemy_credits")
    .select("id, therapist_id, amount_cents, remaining_cents, reason, status, created_at, expires_at")
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error) {
    notes.push("Falta correr la migración 0070 en Supabase (créditos Lemy).");
    return [];
  }
  const ids = [...new Set((data ?? []).map((r) => r.therapist_id as string))];
  const names = new Map<string, string>();
  if (ids.length) {
    const { data: ts } = await db.from("therapists").select("id, display_name").in("id", ids);
    for (const t of ts ?? []) names.set(t.id as string, (t.display_name as string) || "—");
  }
  return (data ?? []).map((r) => ({
    id: r.id as string,
    therapistId: r.therapist_id as string,
    therapist: names.get(r.therapist_id as string) ?? "—",
    amount: (r.amount_cents as number) / 100,
    remaining: (r.remaining_cents as number) / 100,
    reason: r.reason as string,
    status: r.status as CreditReportRow["status"],
    createdAt: mxDate(new Date(r.created_at as string)),
    expiresAt: mxDate(new Date(r.expires_at as string)),
  }));
}

const mxDate = (d: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

const blank = {
  fx: "" as const, fee: "" as const, tax: "" as const, real: "" as const, method: "Tarjeta (Stripe)",
  cost: "", notes: "", reference: "", platform: "", occurrence: "", currency: "MXN" as const, status: "Aplicado" as const,
};

const idOf = (x: unknown): string => (typeof x === "string" ? x : ((x as { id?: string } | null)?.id ?? ""));

// Suscripciones cobradas en Stripe (cuenta de Lemy). Trae solo lo que hace falta
// para que NO haya que capturar nada a mano:
//  - Cobros: importe pagado y comisión real de Stripe (neto = pagado − comisión).
//  - Reembolsos: filas negativas con la fecha del reembolso (ya no cuentan como ingreso).
//  - Descuentos: precio de lista, descuento y nombre del cupón de cada factura.
async function subscriptionIncome(notes: string[]): Promise<{ rows: LedgerRow[]; discounts: DiscountRow[] }> {
  try {
    const stripe = getStripe();
    const since = Math.floor(Date.now() / 1000) - 400 * 24 * 3600;

    // Comisión real de Stripe por cobro, indexada por PaymentIntent.
    const feeByIntent = new Map<string, number>();
    let charges = 0;
    for await (const ch of stripe.charges.list({ created: { gte: since }, limit: 100, expand: ["data.balance_transaction"] })) {
      if (++charges > 2000) break;
      const bt = ch.balance_transaction;
      const pi = idOf(ch.payment_intent);
      if (pi && bt && typeof bt !== "string") feeByIntent.set(pi, (feeByIntent.get(pi) ?? 0) + bt.fee / 100);
    }

    const couponNames = new Map<string, string>();
    for await (const c of stripe.coupons.list({ limit: 100 })) {
      couponNames.set(c.id, c.name || (c.percent_off ? `${c.percent_off}% de descuento` : c.id));
    }

    const rows: LedgerRow[] = [];
    const discounts: DiscountRow[] = [];
    const partyByInvoice = new Map<string, string>();
    const partyByIntent = new Map<string, string>();
    let count = 0;
    for await (const inv of stripe.invoices.list({
      status: "paid",
      created: { gte: since },
      limit: 100,
      expand: ["data.payments", "data.total_discount_amounts.discount"],
    })) {
      if (++count > 1000) break;
      const paidAt = inv.status_transitions?.paid_at;
      if (!paidAt || (inv.currency ?? "mxn") !== "mxn") continue;
      const day = mxDate(new Date(paidAt * 1000));
      const paid = (inv.amount_paid ?? 0) / 100;
      const party = inv.customer_name || inv.customer_email || "";
      const intents = (inv.payments?.data ?? []).map((p) => idOf(p.payment?.payment_intent)).filter(Boolean);
      if (inv.id) partyByInvoice.set(inv.id, party);
      for (const pi of intents) partyByIntent.set(pi, party);

      const discount = sumDiscount(inv.total_discount_amounts);
      if (discount > 0) {
        const first = (inv.total_discount_amounts ?? [])[0]?.discount;
        const couponId = first && typeof first !== "string" && "source" in first ? idOf(first.source?.coupon) : "";
        discounts.push({
          id: inv.id ?? "", date: day, party,
          list: cents((inv.subtotal ?? 0) / 100), discount, paid,
          coupon: couponNames.get(couponId) || couponId || "Descuento",
        });
      }
      if (paid <= 0) continue;
      const kind = inv.billing_reason === "subscription_create";
      const fee = intents.reduce((t, pi) => t + (feeByIntent.get(pi) ?? 0), 0);
      rows.push({
        ...blank,
        id: `auto-inv-${inv.id}`,
        type: "income",
        category: kind ? "Inscripción" : "Renovación",
        due: day,
        paid: day,
        concept: `${kind ? "Primer cobro" : "Renovación"} de suscripción`,
        party,
        amount: paid,
        fee: fee > 0 ? cents(fee) : "",
        reference: inv.number || inv.id || "",
        auto: true,
      });
    }

    // Reembolsos de suscripciones hechos desde Stripe: restan, con la fecha en que se hicieron.
    let refunds = 0;
    for await (const r of stripe.refunds.list({ created: { gte: since }, limit: 100 })) {
      if (++refunds > 500) break;
      if (r.status !== "succeeded" || (r.currency ?? "mxn") !== "mxn" || !r.amount) continue;
      const day = mxDate(new Date(r.created * 1000));
      rows.push({
        ...blank,
        id: `auto-ref-${r.id}`,
        type: "income",
        category: "Reembolso",
        due: day,
        paid: day,
        concept: "Reembolso de suscripción",
        party: partyByIntent.get(idOf(r.payment_intent)) ?? "",
        amount: r.amount / 100,
        reference: r.id,
        auto: true,
      });
    }
    return { rows, discounts };
  } catch (e) {
    console.error("[finanzas] Stripe:", e instanceof Error ? e.message : e);
    notes.push("No se pudieron leer los cobros de suscripción de Stripe. Se muestran solo los demás datos.");
    return { rows: [], discounts: [] };
  }
}

const sumDiscount = (list: { amount: number }[] | null | undefined) =>
  cents((list ?? []).reduce((t, d) => t + d.amount, 0) / 100);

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
  // Terapeuta al que pertenece el paciente que pagó (cita → terapeuta).
  const apptIds = [...new Set((data ?? []).map((r) => r.appointment_id as string).filter(Boolean))];
  const therapistByAppt = new Map<string, string>();
  for (let i = 0; i < apptIds.length; i += 200) {
    const { data: appts } = await db.from("appointments").select("id, therapist_id").in("id", apptIds.slice(i, i + 200));
    const ids = [...new Set((appts ?? []).map((a) => a.therapist_id as string))];
    const { data: ths } = ids.length ? await db.from("therapists").select("id, display_name").in("id", ids) : { data: [] };
    const names = new Map((ths ?? []).map((t) => [t.id as string, (t.display_name as string) || "Terapeuta"]));
    for (const a of appts ?? []) therapistByAppt.set(a.id as string, names.get(a.therapist_id as string) ?? "");
  }
  return (data ?? []).map((r) => {
    const day = mxDate(new Date(r.paid_at as string));
    const therapist = therapistByAppt.get(r.appointment_id as string);
    return {
      ...blank,
      id: `auto-fee-${r.appointment_id}`,
      type: "income" as const,
      category: "Comisión de cobros",
      due: day,
      paid: day,
      concept: therapist ? `Comisión por cobro con tarjeta · paciente de ${therapist}` : "Comisión por cobro con tarjeta",
      party: therapist || "Pago de consulta",
      amount: (r.lemy_fee_cents as number) / 100,
      reference: r.appointment_id as string,
      auto: true,
    };
  });
}

export async function loadFinance(): Promise<FinanceData> {
  const db = createServiceClient();
  const notes: string[] = [];
  const [records, subs, fees, therapists, credits] = await Promise.all([
    db.from("finance_records").select("kind, id, data, revision"),
    subscriptionIncome(notes),
    cardCommissions(db, notes),
    db.from("therapists").select("display_name, subscription_plan, subscription_status, subscription_current_period_end, subscription_cancel_at, stripe_billing_subscription_id"),
    loadCredits(db, notes),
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
    ledger: [...manual.ledger, ...subs.rows, ...fees],
    platforms: manual.platforms,
    budgets: manual.budgets,
    settings,
    discounts: subs.discounts.sort((a, b) => b.date.localeCompare(a.date)),
    mrr: {
      base: active.filter((t) => t.subscription_plan !== "plus").length,
      plus: active.filter((t) => t.subscription_plan === "plus").length,
    },
    upcoming: await upcomingRenewals(
      active.concat((therapists.data ?? []).filter((t) => t.subscription_status === "trialing")),
      settings,
      notes,
    ),
    credits,
    autoNotes: notes,
  };
}

const PREVIEW_MONTHS = 12;
// Comisión de Stripe estimada por cobro (3.6 % + $3 + IVA) para llevar lo proyectado a neto, como lo cobrado.
const stripeNet = (gross: number) => (gross > 0 ? cents(gross - (gross * 0.036 + 3) * 1.16) : 0);

// Próximos cobros de cada suscripción vigente, tal como los calcula Stripe: ya con cupones
// (fundador, referido, 100 %) y con el saldo a favor (Créditos Lemy) aplicado al siguiente cobro.
// Los cobros posteriores repiten el precio de lista, salvo que el cupón sea permanente o aún dure.
// Si Stripe no responde para alguien, se usa la tarifa de lista de Configuración.
async function upcomingRenewals(
  rows: { display_name: unknown; subscription_plan: unknown; subscription_current_period_end: unknown; subscription_cancel_at: unknown; stripe_billing_subscription_id?: unknown }[],
  settings: FinanceSettings,
  notes: string[],
): Promise<FinanceData["upcoming"]> {
  const stripe = getStripe();
  const coupons = new Map<string, { duration: string; percent: number | null }>();
  let failed = 0;
  const out = await Promise.all(
    rows.filter((t) => t.subscription_current_period_end).map(async (t) => {
      const name = (t.display_name as string | null) || "Terapeuta";
      const listPrice = t.subscription_plan === "plus" ? settings.gestiona : settings.empieza;
      const next = mxDay(t.subscription_current_period_end as string);
      const cancelAt = t.subscription_cancel_at ? mxDay(t.subscription_cancel_at as string) : null;
      let first = listPrice;
      let later = listPrice;
      let laterUntil: string | null = null; // el descuento sigue hasta esta fecha (o "forever")
      let laterDiscounted = false;
      let note = "";
      const subId = t.stripe_billing_subscription_id as string | null | undefined;
      if (subId) {
        try {
          const inv = await stripe.invoices.createPreview({ subscription: subId, expand: ["total_discount_amounts.discount"] });
          const total = (inv.total ?? 0) / 100;
          const due = (inv.amount_due ?? 0) / 100;
          const subtotal = (inv.subtotal ?? 0) / 100;
          first = due;
          const credit = cents(total - due);
          const disc = cents(subtotal - total);
          const bits: string[] = [];
          if (disc > 0) bits.push(subtotal > 0 && disc >= subtotal ? "100 % de descuento" : `descuento ${mx(disc)}`);
          if (credit > 0) bits.push(`crédito ${mx(credit)}`);
          note = bits.join(" · ");
          const d = (inv.total_discount_amounts ?? [])[0]?.discount;
          if (d && typeof d !== "string") {
            const src = (d as { source?: { coupon?: unknown }; end?: number | null }).source?.coupon;
            const id = typeof src === "string" ? src : ((src as { id?: string } | null)?.id ?? "");
            let c = coupons.get(id);
            if (!c && id) {
              const full = await stripe.coupons.retrieve(id);
              c = { duration: full.duration, percent: full.percent_off ?? null };
              coupons.set(id, c);
            }
            const end = (d as { end?: number | null }).end;
            if (c?.duration === "forever") { laterDiscounted = true; laterUntil = "forever"; }
            else if (c?.duration === "repeating" && end) { laterDiscounted = true; laterUntil = mxDay(new Date(end * 1000).toISOString()); }
            if (laterDiscounted) later = c?.percent ? cents(listPrice * (1 - c.percent / 100)) : cents(Math.max(0, total));
          }
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          // Stripe no tiene próxima factura (suscripción ya terminada o por terminar): no hay renovación que proyectar.
          if (/no upcoming invoices/i.test(msg)) return { name, charges: [] };
          failed++;
          console.error("[finanzas] preview de factura:", msg);
        }
      }
      const charges: { date: string; gross: number; net: number; note: string }[] = [];
      for (let n = 0; n < PREVIEW_MONTHS; n++) {
        const date = monthAdd(next, n);
        if (cancelAt && date >= cancelAt) break; // cancelada: no se renueva
        const gross = n === 0 ? first : laterDiscounted && (laterUntil === "forever" || (laterUntil != null && date < laterUntil)) ? later : listPrice;
        charges.push({ date, gross, net: stripeNet(gross), note: n === 0 ? note : gross < listPrice ? "con descuento" : "" });
      }
      return { name, charges };
    }),
  );
  if (failed) notes.push(`No se pudo leer el próximo cobro de ${failed} suscripción(es) en Stripe; se proyectan a tarifa de lista.`);
  return out;
}

const mx = (n: number) => new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(n);

const mxDay = (iso: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
