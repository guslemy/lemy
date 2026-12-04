import { createClient } from "@/lib/supabase/server";
import { buildRecordsWorkbook, EXPORT_HEADERS } from "@/lib/records-export";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

// El terapeuta descarga en cualquier momento, y en cualquier plan, todo su historial (Excel).
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new Response("No autorizado", { status: 401 });
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (profile?.role !== "therapist") return new Response("No autorizado", { status: 403 });

  const { buffer } = await buildRecordsWorkbook(supabase, user.id);
  const day = new Date().toISOString().slice(0, 10);
  return new Response(new Uint8Array(buffer), { headers: EXPORT_HEADERS(`lemy-expedientes-${day}.xlsx`) });
}
