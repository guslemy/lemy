import { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { buildRecordsWorkbook, EXPORT_HEADERS } from "@/lib/records-export";
import { logAdminAction } from "@/lib/admin-audit";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

// Solo admin, y solo con motivo documentado (orden legal, solicitud del paciente, cierre de cuenta).
// Queda registrado en la bitácora de acciones del admin.
export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new Response("No autorizado", { status: 401 });
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (me?.role !== "admin") return new Response("No autorizado", { status: 403 });

  const therapistId = req.nextUrl.searchParams.get("therapist_id") ?? "";
  const motivo = (req.nextUrl.searchParams.get("motivo") ?? "").trim();
  if (!therapistId || motivo.length < 5) return new Response("Falta el terapeuta o el motivo (mínimo 5 caracteres).", { status: 400 });

  const service = createServiceClient();
  const { buffer, patients } = await buildRecordsWorkbook(service, therapistId);
  await logAdminAction({ actorId: user.id, action: "export_records", targetId: therapistId, details: { motivo, patients } });
  const day = new Date().toISOString().slice(0, 10);
  return new Response(new Uint8Array(buffer), { headers: EXPORT_HEADERS(`lemy-expedientes-${therapistId.slice(0, 8)}-${day}.xlsx`) });
}
