"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { logAdminAction } from "@/lib/admin-audit";
import { assignCredit, cancelCredit } from "@/lib/lemy-credits";

// Créditos Lemy: cualquier admin puede asignarlos o cancelarlos (todo queda en la bitácora).

async function requireAdmin() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  return me?.role === "admin" ? user : null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function assignLemyCredit(
  therapistId: string,
  amountMxn: number,
  reason: string
): Promise<{ ok: boolean; message: string }> {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, message: "No autorizado." };
  if (!UUID.test(therapistId)) return { ok: false, message: "Terapeuta no válido." };

  const res = await assignCredit({ therapistId, amountMxn: Number(amountMxn), reason: String(reason ?? ""), actorId: admin.id });
  if (!res.ok) return { ok: false, message: res.message };

  await logAdminAction({
    actorId: admin.id,
    action: "credit_assign",
    targetId: therapistId,
    details: { creditId: res.credit.id, amountMxn: res.credit.amount_cents / 100, reason: res.credit.reason, expiresAt: res.credit.expires_at },
  });
  revalidatePath("/dashboard/admin");
  return { ok: true, message: `Crédito de $${(res.credit.amount_cents / 100).toLocaleString("es-MX")} asignado. Se descontará solo en su siguiente cobro.` };
}

export async function cancelLemyCredit(creditId: string, note: string): Promise<{ ok: boolean; message: string }> {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, message: "No autorizado." };
  if (!UUID.test(creditId)) return { ok: false, message: "Crédito no válido." };

  const res = await cancelCredit(creditId, admin.id, String(note ?? "").trim().slice(0, 300) || null);
  if (!res.ok) return { ok: false, message: res.message };

  await logAdminAction({
    actorId: admin.id,
    action: "credit_cancel",
    targetId: null,
    details: { creditId, reversedMxn: res.reversedCents / 100, note: note || null },
  });
  revalidatePath("/dashboard/admin");
  return { ok: true, message: `Crédito cancelado. Se retiraron $${(res.reversedCents / 100).toLocaleString("es-MX")} del saldo en Stripe.` };
}
