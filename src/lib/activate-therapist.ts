import type { SupabaseClient, User } from "@supabase/supabase-js";
import { ensureTherapistShell } from "@/lib/supabase/ensure-therapist";
import { createServiceClient } from "@/lib/supabase/service";
import { FOUNDING_MEMBER_LIMIT, TRIAL_DAYS } from "@/lib/stripe";
import { dispatch } from "@/lib/notifications/engine";
import { therapistWelcome } from "@/lib/notifications/emailTemplates";
import { getAccessToken, queryFreeBusy } from "@/lib/google-calendar";

// Activa la cuenta como terapeuta: cambia el rol, crea el registro base en
// `therapists`, da la prueba gratis (y marca "fundador" a los primeros) y manda el
// correo de bienvenida. Es idempotente. Devuelve false si no se pudo.
// La usan "Soy terapeuta" (becomeTherapist) y el login con Google/correo cuando
// la persona ya había elegido ser terapeuta, para que NUNCA quede como paciente
// a medias.
export async function activateTherapistAccount(supabase: SupabaseClient, user: User): Promise<boolean> {
  // .select("id") para saber cuántas filas cambió el update: si la persona no
  // tiene fila en `profiles` (o RLS la bloquea), Supabase NO lanza error — solo
  // actualiza 0 filas, y antes el botón parecía "no hacer nada". Ahora se
  // registra el motivo y se avisa en pantalla.
  const { data: roleRows, error: roleError } = await supabase
    .from("profiles")
    .update({ role: "therapist" })
    .eq("id", user.id)
    .select("id");
  if (roleError || !roleRows || roleRows.length === 0) {
    console.error("becomeTherapist: no se pudo cambiar el rol", {
      userId: user.id,
      error: roleError?.message ?? "0 filas actualizadas (¿falta la fila en profiles o RLS?)",
    });
    return false;
  }

  const shellOk = await ensureTherapistShell(supabase, user);
  if (!shellOk) return false;

  const { data: existing } = await supabase
    .from("therapists")
    .select("trial_ends_at, display_name")
    .eq("id", user.id)
    .maybeSingle();

  // Solo la primera vez: si ya tenía trial asignado (reactivación), no lo
  // reiniciamos ni volvemos a mandar el correo de bienvenida.
  if (!existing?.trial_ends_at) {
    const { count: founderCount } = await supabase
      .from("therapists")
      .select("id", { count: "exact", head: true })
      .eq("is_founding_member", true);

    const isFounder = (founderCount ?? 0) < FOUNDING_MEMBER_LIMIT;
    const trialEndsAt = new Date(Date.now() + TRIAL_DAYS * 24 * 60 * 60 * 1000).toISOString();

    await supabase
      .from("therapists")
      .update({ trial_ends_at: trialEndsAt, is_founding_member: isFounder })
      .eq("id", user.id);

    // Correo 1 de la secuencia de onboarding: cuenta creada, sin pago
    // todavía — invita a elegir plan con la tabla comparativa. No debe
    // bloquear la activación de la cuenta si falla.
    //
    // OJO: no usar emailOf(supabase, user.id) aquí — ese helper llama
    // auth.admin.getUserById, que requiere la service_role key. Este
    // `supabase` es el cliente de sesión normal (clave anónima), así que esa
    // llamada fallaría en silencio (sin lanzar error) y el correo nunca se
    // mandaría. Como el usuario ya está autenticado en esta misma función,
    // user.email ya trae el dato — no hace falta ninguna llamada extra.
    try {
      const email = user.email ?? null;
      const { subject, html } = therapistWelcome({
        name: existing?.display_name || user.user_metadata?.full_name || "ahí",
      });
      // Cliente de servicio: notification_log no permite escribir con la sesión del usuario (por eso el
      // historial de este aviso no se guardaba).
      await dispatch({
        supabase: createServiceClient(),
        type: "therapist_welcome",
        relatedId: user.id,
        recipientId: user.id,
        email,
        phone: null,
        subject,
        html,
        emailOnly: true,
      });
    } catch (err) {
      console.error("Error mandando correo de bienvenida de terapeuta:", err);
    }
  }


  await syncGoogleConnectedFlag(user.id);

  return true;
}

// Si la persona ya había dado permiso de Google Calendar al iniciar sesión (el
// token se guarda antes de que exista su fila de terapeuta, así que la bandera
// quedaba apagada), se marca como conectado para no pedírselo otra vez. Solo si
// el permiso realmente funciona (quien desmarcó la casilla de Calendar sigue
// viendo el paso). Devuelve true si quedó conectado.
export async function syncGoogleConnectedFlag(userId: string): Promise<boolean> {
  try {
    const service = createServiceClient();
    const { data: refreshToken } = await service.rpc("get_google_refresh_token", { p_user_id: userId });
    if (!refreshToken) return false;
    const accessToken = await getAccessToken(refreshToken as string);
    const now = Date.now();
    await queryFreeBusy(accessToken, new Date(now).toISOString(), new Date(now + 3600 * 1000).toISOString());
    await service.from("therapists").update({ google_calendar_connected: true }).eq("id", userId);
    return true;
  } catch {
    return false;
  }
}
