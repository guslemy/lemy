import type { SupabaseClient } from "@supabase/supabase-js";

// Filtro propio contra rebotes: antes de mandar un correo se revisa si esa dirección ya rebotó.
// Cada rebote que provocamos sube la tasa de rebote de Lemy en Resend (el límite sano es 4 %), y
// insistir en un buzón lleno solo genera más rebotes sin que la persona reciba nada.
//  - Rebote PERMANENTE (la dirección no existe): no se vuelve a enviar durante 1 año.
//  - Rebote TEMPORAL (buzón lleno, servidor caído…): se espera 5 días desde el último rebote; pasado ese
//    tiempo se manda un correo de prueba. Si rebota otra vez, el plazo se reinicia.
// El aviso dentro de la app y el push NO dependen de esto: siguen llegando. Si la consulta falla, se envía
// (nunca se pierde un correo por un error de este filtro).
const TRANSIENT_COOLDOWN_DAYS = 5;
const PERMANENT_DAYS = 365;

export async function emailIsSuppressed(supabase: SupabaseClient, email: string | null | undefined): Promise<boolean> {
  const to = (email ?? "").trim().toLowerCase();
  if (!to) return false;
  try {
    const since = new Date(Date.now() - PERMANENT_DAYS * 86400000).toISOString();
    const { data, error } = await supabase
      .from("email_bounces")
      .select("bounce_type, created_at")
      .eq("email", to)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(20);
    if (error || !data?.length) return false;
    if (data.some((b) => b.bounce_type === "Permanent")) return true;
    const last = new Date(data[0].created_at as string).getTime();
    return Date.now() - last < TRANSIENT_COOLDOWN_DAYS * 86400000;
  } catch {
    return false;
  }
}
