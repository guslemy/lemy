"use server";

import { randomUUID } from "crypto";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { logAdminAction } from "@/lib/admin-audit";
import type { ReceiptFile } from "@/lib/finance-model";

// Comprobantes del panel financiero. Espacio privado "finance-receipts" (migración
// 0069): solo el servidor lo toca y solo para admins. Los archivos NO se borran desde
// aquí (conservación fiscal): un comprobante nuevo se agrega junto al anterior.

const BUCKET = "finance-receipts";
const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED = new Set(["application/pdf", "text/xml", "application/xml", "image/jpeg", "image/png", "image/webp"]);
const EXT_TYPE: Record<string, string> = { pdf: "application/pdf", xml: "application/xml", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

async function adminUserId(): Promise<string | null> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  return profile?.role === "admin" ? user.id : null;
}

const safeName = (n: string) => n.normalize("NFKD").replace(/[^\w.\- ]+/g, "").replace(/\s+/g, "_").slice(0, 80) || "comprobante";

export async function uploadFinanceReceipt(formData: FormData): Promise<Result<{ files: ReceiptFile[] }>> {
  const actor = await adminUserId();
  if (!actor) return { ok: false, error: "No autorizado." };
  const recordId = String(formData.get("recordId") ?? "");
  const file = formData.get("file");
  if (!/^[a-zA-Z0-9-]{1,64}$/.test(recordId) || !(file instanceof File)) return { ok: false, error: "Faltan datos." };
  if (!file.size || file.size > MAX_BYTES) return { ok: false, error: "El archivo debe pesar entre 1 byte y 5 MB." };
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  const type = ALLOWED.has(file.type) ? file.type : (EXT_TYPE[ext] ?? "");
  if (!type) return { ok: false, error: "Solo se aceptan PDF, XML o imágenes (JPG, PNG, WebP)." };

  const db = createServiceClient();
  const path = `${recordId}/${randomUUID()}-${safeName(file.name)}`;
  const { error: upErr } = await db.storage.from(BUCKET).upload(path, Buffer.from(await file.arrayBuffer()), { contentType: type, upsert: false });
  if (upErr) {
    console.error("[finanzas] subir comprobante:", upErr.message);
    return { ok: false, error: "No se pudo subir el archivo. Intenta de nuevo." };
  }

  // Agregar al registro con control de versión (reintenta si alguien lo editó al mismo tiempo).
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data: rec } = await db.from("finance_records").select("data, revision").eq("kind", "ledger").eq("id", recordId).maybeSingle();
    if (!rec) {
      await db.storage.from(BUCKET).remove([path]);
      return { ok: false, error: "Guarda primero el movimiento." };
    }
    const files: ReceiptFile[] = [...((rec.data as { files?: ReceiptFile[] }).files ?? []), { name: file.name.slice(0, 160), path, size: file.size, uploadedAt: new Date().toISOString() }];
    const { data: updated } = await db
      .from("finance_records")
      .update({ data: { ...(rec.data as object), files }, revision: rec.revision + 1, updated_at: new Date().toISOString() })
      .eq("kind", "ledger").eq("id", recordId).eq("revision", rec.revision)
      .select("id");
    if (updated?.length) {
      await logAdminAction({ actorId: actor, action: "finance_save", targetId: null, details: { kind: "ledger", id: recordId, comprobante: file.name } });
      return { ok: true, files };
    }
  }
  await db.storage.from(BUCKET).remove([path]);
  return { ok: false, error: "El registro cambió. Actualiza la página e intenta de nuevo." };
}

// Enlace temporal (60 s) para ver o descargar un comprobante. Solo si el archivo
// pertenece a ese movimiento: no se firma cualquier ruta que llegue del navegador.
export async function getFinanceReceiptUrl(recordId: string, path: string): Promise<Result<{ url: string }>> {
  if (!(await adminUserId())) return { ok: false, error: "No autorizado." };
  const db = createServiceClient();
  const { data: rec } = await db.from("finance_records").select("data").eq("kind", "ledger").eq("id", recordId).maybeSingle();
  const files = ((rec?.data as { files?: ReceiptFile[] } | undefined)?.files ?? []);
  if (!files.some((f) => f.path === path)) return { ok: false, error: "Comprobante no encontrado." };
  const { data, error } = await db.storage.from(BUCKET).createSignedUrl(path, 60);
  if (error || !data?.signedUrl) return { ok: false, error: "No se pudo abrir el comprobante." };
  return { ok: true, url: data.signedUrl };
}
