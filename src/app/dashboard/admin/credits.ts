"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { logAdminAction } from "@/lib/admin-audit";
import { createServiceClient } from "@/lib/supabase/service";
import { assignCredit, cancelCredit } from "@/lib/lemy-credits";
import { dispatch, emailOf } from "@/lib/notifications/engine";
import { creditGranted } from "@/lib/notifications/emailTemplates";

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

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
  // Aviso al terapeuta (mejor esfuerzo: si falla, el crédito ya quedó asignado).
  try {
    const service = createServiceClient();
    const [{ data: t }, email] = await Promise.all([
      service.from("therapists").select("display_name").eq("id", therapistId).maybeSingle(),
      emailOf(service, therapistId),
    ]);
    if (email) {
      const { subject, html } = creditGranted({
        name: (t?.display_name as string | undefined) || "ahí",
        amountLabel: `$${(res.credit.amount_cents / 100).toLocaleString("es-MX")}`,
        reason: escapeHtml(res.credit.reason),
        expiresLabel: new Date(res.credit.expires_at).toLocaleDateString("es-MX", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Mexico_City" }),
      });
      await dispatch({
        supabase: service,
        type: "credit_granted",
        relatedId: res.credit.id,
        recipientId: therapistId,
        email,
        phone: null,
        subject,
        html,
        emailOnly: true,
      });
    }
  } catch (err) {
    console.error("[creditos] no se pudo mandar el correo de aviso:", err);
  }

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
