import { NextResponse, type NextRequest } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";

// Enlace del correo de invitación a un paciente importado. Se usa un enlace
// PROPIO (en vez del de recuperación de Supabase, que caduca en poco tiempo)
// y aquí, al hacer clic, se genera uno fresco al momento y se redirige. El
// token de la invitación solo existe en el correo de esa persona.
export async function GET(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const { origin } = new URL(request.url);

  if (!/^[a-f0-9]{48}$/.test(token)) return NextResponse.redirect(`${origin}/auth/error`);

  const supabase = createServiceClient();
  const { data: inv } = await supabase
    .from("patient_invitations")
    .select("id, email, status, patient_id, therapist_id")
    .eq("token", token)
    .maybeSingle();
  if (!inv || (inv.status !== "sent" && inv.status !== "pending")) {
    return NextResponse.redirect(`${origin}/auth/error`);
  }

  const { data, error } = await supabase.auth.admin.generateLink({
    type: "recovery",
    email: inv.email as string,
  });
  const hashed = data?.properties?.hashed_token;
  if (error || !hashed) return NextResponse.redirect(`${origin}/auth/error`);

  // Destino: el perfil de quien los invitó, con la agenda a la vista. Ya entran con sesión (el enlace
  // los autentica), y el onboarding y la contraseña se piden al reservar, no antes. Si el terapeuta ya
  // no tiene perfil público, se cae al flujo anterior (definir contraseña).
  const { data: th } = await supabase.from("therapists").select("slug").eq("id", inv.therapist_id).maybeSingle();
  const slug = th?.slug as string | null | undefined;
  const next = slug && /^[a-z0-9-]+$/i.test(slug) ? `/${slug}?invitado=1#agenda` : "/restablecer-contrasena";

  return NextResponse.redirect(
    `${origin}/auth/confirm?token_hash=${encodeURIComponent(hashed)}&type=recovery&next=${encodeURIComponent(next)}`
  );
}
