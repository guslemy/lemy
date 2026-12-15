import { createServiceClient } from "@/lib/supabase/service";
import { getStripe } from "@/lib/stripe";

// Créditos Lemy: regalos de saldo para terapeutas (descuentos, promociones, compensaciones).
//
// Cómo funciona:
//  - Un admin asigna un crédito. Se guarda en lemy_credits (con vencimiento a 3 meses) y se SUMA
//    como saldo a favor en el Customer de Stripe del terapeuta. Stripe lo descuenta solo, de
//    inmediato, en la siguiente factura de su suscripción.
//  - Stripe no sabe de motivos ni de vencimientos, solo guarda un número. Por eso Lemy lleva su
//    propia lista y "concilia": compara lo que Lemy cree que queda con el saldo real de Stripe;
//    la diferencia es lo que ya se usó, y se reparte entre los créditos por orden de vencimiento
//    (primero se gasta el que vence antes).
//  - Al vencer o cancelarse un crédito, se RESTA de Stripe solo lo que aún no se había usado.

export const CREDIT_VALID_MONTHS = 3;
export const CREDIT_MAX_MXN = 5000;

export type CreditRow = {
  id: string;
  therapist_id: string;
  amount_cents: number;
  remaining_cents: number;
  reason: string;
  status: "active" | "exhausted" | "expired" | "cancelled";
  created_by: string | null;
  created_at: string;
  expires_at: string;
  closed_at: string | null;
  close_note: string | null;
};

const COLS = "id, therapist_id, amount_cents, remaining_cents, reason, status, created_by, created_at, expires_at, closed_at, close_note";

type Db = ReturnType<typeof createServiceClient>;

// Devuelve el Customer de Stripe del terapeuta; lo crea si todavía no tiene (quien aún no se suscribe).
async function ensureCustomerId(db: Db, therapistId: string): Promise<string | null> {
  const { data: t } = await db
    .from("therapists")
    .select("stripe_billing_customer_id, display_name")
    .eq("id", therapistId)
    .maybeSingle();
  if (!t) return null;
  if (t.stripe_billing_customer_id) return t.stripe_billing_customer_id as string;
  const { data: u } = await db.auth.admin.getUserById(therapistId);
  const customer = await getStripe().customers.create({
    email: u?.user?.email ?? undefined,
    name: (t.display_name as string | null) ?? undefined,
    metadata: { lemy_user_id: therapistId },
  });
  await db.from("therapists").update({ stripe_billing_customer_id: customer.id }).eq("id", therapistId);
  return customer.id;
}

// Saldo a favor real en Stripe, en centavos (Stripe lo guarda negativo).
async function stripeCreditCents(customerId: string): Promise<number> {
  const c = await getStripe().customers.retrieve(customerId);
  if ("deleted" in c && c.deleted) return 0;
  return Math.max(0, -(c.balance ?? 0));
}

// Reparte lo ya usado (según Stripe) entre los créditos activos, primero el que vence antes.
export async function reconcileCredits(therapistId: string, db: Db = createServiceClient()): Promise<void> {
  const { data: active } = await db
    .from("lemy_credits")
    .select("id, remaining_cents")
    .eq("therapist_id", therapistId)
    .eq("status", "active")
    .order("expires_at", { ascending: true });
  if (!active?.length) return;

  const { data: t } = await db.from("therapists").select("stripe_billing_customer_id").eq("id", therapistId).maybeSingle();
  const customerId = t?.stripe_billing_customer_id as string | null | undefined;
  if (!customerId) return;

  const stripeCents = await stripeCreditCents(customerId);
  const lemyCents = active.reduce((s, r) => s + Number(r.remaining_cents), 0);
  let used = lemyCents - stripeCents;
  if (used <= 0) return;

  for (const row of active) {
    if (used <= 0) break;
    const take = Math.min(used, Number(row.remaining_cents));
    const left = Number(row.remaining_cents) - take;
    used -= take;
    await db
      .from("lemy_credits")
      .update(left === 0 ? { remaining_cents: 0, status: "exhausted", closed_at: new Date().toISOString() } : { remaining_cents: left })
      .eq("id", row.id)
      .eq("status", "active");
  }
}

export async function assignCredit(params: {
  therapistId: string;
  amountMxn: number;
  reason: string;
  actorId: string;
}): Promise<{ ok: true; credit: CreditRow } | { ok: false; message: string }> {
  const cents = Math.round(params.amountMxn * 100);
  if (!Number.isFinite(cents) || cents < 100) return { ok: false, message: "El monto debe ser de al menos $1." };
  if (cents > CREDIT_MAX_MXN * 100) return { ok: false, message: `El monto máximo por crédito es $${CREDIT_MAX_MXN}.` };
  const reason = params.reason.trim();
  if (reason.length < 3) return { ok: false, message: "Escribe el motivo del crédito." };

  const db = createServiceClient();
  const { data: t } = await db.from("therapists").select("id").eq("id", params.therapistId).maybeSingle();
  if (!t) return { ok: false, message: "Esa persona no es terapeuta." };

  let customerId: string | null;
  try {
    customerId = await ensureCustomerId(db, params.therapistId);
  } catch (err) {
    console.error("[creditos] no se pudo preparar el cliente de Stripe:", err);
    return { ok: false, message: "No se pudo preparar el cliente en Stripe. Intenta de nuevo." };
  }
  if (!customerId) return { ok: false, message: "No encontré al terapeuta." };

  const expires = new Date();
  expires.setMonth(expires.getMonth() + CREDIT_VALID_MONTHS);

  const { data: row, error } = await db
    .from("lemy_credits")
    .insert({
      therapist_id: params.therapistId,
      amount_cents: cents,
      remaining_cents: cents,
      reason,
      created_by: params.actorId,
      expires_at: expires.toISOString(),
    })
    .select(COLS)
    .single();
  if (error || !row) {
    console.error("[creditos] no se pudo guardar:", error?.message);
    return { ok: false, message: "No se pudo guardar el crédito." };
  }

  try {
    const txn = await getStripe().customers.createBalanceTransaction(
      customerId,
      { amount: -cents, currency: "mxn", description: `Crédito Lemy: ${reason}`.slice(0, 250), metadata: { lemy_credit_id: row.id } },
      { idempotencyKey: `lemy-credit-grant-${row.id}` }
    );
    await db.from("lemy_credits").update({ stripe_grant_txn_id: txn.id }).eq("id", row.id);
  } catch (err) {
    // Sin saldo en Stripe el crédito no serviría: se deshace para no dejar un registro engañoso.
    await db.from("lemy_credits").delete().eq("id", row.id);
    console.error("[creditos] Stripe rechazó el saldo:", err);
    return { ok: false, message: "Stripe no aceptó el saldo (no se creó el crédito). Revisa los registros de Vercel." };
  }
  return { ok: true, credit: row as CreditRow };
}

// Cierra un crédito activo (vencido o cancelado): resta de Stripe lo que no se había usado.
async function closeCredit(
  creditId: string,
  status: "expired" | "cancelled",
  actorId: string | null,
  note: string | null
): Promise<{ ok: boolean; message: string; reversedCents: number }> {
  const db = createServiceClient();
  const { data: first } = await db.from("lemy_credits").select("therapist_id, status").eq("id", creditId).maybeSingle();
  if (!first) return { ok: false, message: "No encontré ese crédito.", reversedCents: 0 };
  if (first.status !== "active") return { ok: false, message: "Ese crédito ya no está activo.", reversedCents: 0 };

  // Primero se concilia: así lo que ya se usó no se resta dos veces.
  await reconcileCredits(first.therapist_id as string, db);

  const { data: c } = await db.from("lemy_credits").select(COLS).eq("id", creditId).maybeSingle();
  if (!c) return { ok: false, message: "No encontré ese crédito.", reversedCents: 0 };
  if (c.status !== "active") return { ok: false, message: "Ese crédito ya se usó por completo.", reversedCents: 0 };

  const { data: t } = await db.from("therapists").select("stripe_billing_customer_id").eq("id", c.therapist_id).maybeSingle();
  const customerId = t?.stripe_billing_customer_id as string | null | undefined;
  let reverse = Number(c.remaining_cents);
  let txnId: string | null = null;

  if (customerId && reverse > 0) {
    try {
      // Nunca se resta más de lo que hay en Stripe (el saldo no puede quedar en contra).
      reverse = Math.min(reverse, await stripeCreditCents(customerId));
      if (reverse > 0) {
        const txn = await getStripe().customers.createBalanceTransaction(
          customerId,
          {
            amount: reverse,
            currency: "mxn",
            description: `${status === "expired" ? "Vencimiento" : "Cancelación"} de crédito Lemy: ${c.reason}`.slice(0, 250),
            metadata: { lemy_credit_id: creditId },
          },
          { idempotencyKey: `lemy-credit-reverse-${creditId}` }
        );
        txnId = txn.id;
      }
    } catch (err) {
      console.error("[creditos] no se pudo restar el saldo en Stripe:", err);
      return { ok: false, message: "Stripe no aceptó restar el saldo. No se cambió nada; intenta de nuevo.", reversedCents: 0 };
    }
  }

  const { error } = await db
    .from("lemy_credits")
    .update({
      status,
      closed_at: new Date().toISOString(),
      closed_by: actorId,
      close_note: note,
      stripe_reverse_txn_id: txnId,
    })
    .eq("id", creditId)
    .eq("status", "active");
  if (error) {
    console.error("[creditos] no se pudo cerrar:", error.message);
    return { ok: false, message: "Se restó el saldo en Stripe pero no se pudo guardar el cierre. Avísale a Gustavo.", reversedCents: reverse };
  }
  return { ok: true, message: "Listo.", reversedCents: reverse };
}

export function cancelCredit(creditId: string, actorId: string, note: string | null) {
  return closeCredit(creditId, "cancelled", actorId, note);
}

// Cron: vence los créditos activos cuya fecha ya pasó.
export async function expireDueCredits(): Promise<{ expired: number; failed: number }> {
  const db = createServiceClient();
  const { data: due } = await db
    .from("lemy_credits")
    .select("id")
    .eq("status", "active")
    .lte("expires_at", new Date().toISOString())
    .limit(100);
  let expired = 0;
  let failed = 0;
  for (const r of due ?? []) {
    try {
      const res = await closeCredit(r.id as string, "expired", null, "Venció a los 3 meses");
      if (res.ok) expired++;
      else failed++;
    } catch (err) {
      failed++;
      console.error("[creditos] error venciendo un crédito:", err);
    }
  }
  return { expired, failed };
}

// Para la ficha del usuario: concilia primero y regresa los créditos del terapeuta.
export async function listCreditsForTherapist(therapistId: string): Promise<CreditRow[] | null> {
  const db = createServiceClient();
  try {
    await reconcileCredits(therapistId, db);
  } catch (err) {
    console.error("[creditos] no se pudo conciliar:", err);
  }
  const { data, error } = await db
    .from("lemy_credits")
    .select(COLS)
    .eq("therapist_id", therapistId)
    .order("created_at", { ascending: false });
  if (error) return null;
  return (data ?? []) as CreditRow[];
}
