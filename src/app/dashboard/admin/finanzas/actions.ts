"use server";

import { randomUUID } from "crypto";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { logAdminAction } from "@/lib/admin-audit";
import { FINANCE_KINDS, isInvalid, normalize, type FinanceKind } from "@/lib/finance-model";

// Acciones del panel financiero. Devuelven { ok } / { error } en vez de
// redirigir, porque se llaman desde un componente de cliente sin recargar.

type Result = { ok: true; id: string } | { ok: false; error: string };

async function adminUserId(): Promise<string | null> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  return profile?.role === "admin" ? user.id : null;
}

export async function saveFinanceRecord(kind: FinanceKind, id: string | null, payload: Record<string, unknown>, revision: number | null): Promise<Result> {
  const actor = await adminUserId();
  if (!actor) return { ok: false, error: "No autorizado." };
  if (!FINANCE_KINDS.includes(kind)) return { ok: false, error: "Tipo desconocido." };
  const recordId = kind === "settings" ? "config" : id && /^[a-zA-Z0-9-]{1,64}$/.test(id) ? id : randomUUID();

  const db = createServiceClient();
  try {
    const { data: existing } = await db.from("finance_records").select("data, revision").eq("kind", kind).eq("id", recordId).maybeSingle();
    if (existing && (revision ?? 0) !== existing.revision) return { ok: false, error: "El registro cambió. Actualiza la página." };
    if (!existing && revision) return { ok: false, error: "El registro ya no existe. Actualiza la página." };
    const data = normalize(kind, payload, (existing?.data as Record<string, unknown>) ?? null);
    if (kind === "ledger" && data.platform) {
      const { data: platform } = await db.from("finance_records").select("id").eq("kind", "platforms").eq("id", data.platform as string).maybeSingle();
      if (!platform) return { ok: false, error: "La plataforma no existe." };
    }
    if (existing) {
      const { data: updated, error } = await db
        .from("finance_records")
        .update({ data, revision: existing.revision + 1, updated_at: new Date().toISOString() })
        .eq("kind", kind).eq("id", recordId).eq("revision", existing.revision)
        .select("id");
      if (error) throw error;
      if (!updated?.length) return { ok: false, error: "El registro cambió. Actualiza la página." };
    } else {
      const { error } = await db.from("finance_records").insert({ kind, id: recordId, data });
      if (error) throw error;
    }
    await logAdminAction({ actorId: actor, action: "finance_save", targetId: null, details: { kind, id: recordId, concept: data.concept ?? data.name ?? data.category ?? null } });
    return { ok: true, id: recordId };
  } catch (e) {
    if (isInvalid(e)) return { ok: false, error: e.message };
    const msg = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
    if (/duplicate key|unique/i.test(msg)) return { ok: false, error: "Ya existe un registro para ese periodo o categoría. Abre el existente para editarlo." };
    console.error("[finanzas] guardar:", msg);
    return { ok: false, error: "No se pudo guardar. Intenta de nuevo." };
  }
}

export async function deleteFinanceRecord(kind: FinanceKind, id: string, revision: number): Promise<Result> {
  const actor = await adminUserId();
  if (!actor) return { ok: false, error: "No autorizado." };
  if (kind !== "budgets" && kind !== "platforms" && kind !== "ledger") return { ok: false, error: "No se puede eliminar." };
  const db = createServiceClient();
  if (kind === "platforms") {
    const { data: used } = await db.from("finance_records").select("id").eq("kind", "ledger").eq("data->>platform", id).limit(1);
    if (used?.length) return { ok: false, error: "La plataforma tiene movimientos. Puedes desactivarla." };
  }
  const { data: gone, error } = await db.from("finance_records").delete().eq("kind", kind).eq("id", id).eq("revision", revision).select("id");
  if (error) return { ok: false, error: "No se pudo eliminar." };
  if (!gone?.length) return { ok: false, error: "El registro cambió. Actualiza la página." };
  await logAdminAction({ actorId: actor, action: "finance_delete", targetId: null, details: { kind, id } });
  return { ok: true, id };
}
