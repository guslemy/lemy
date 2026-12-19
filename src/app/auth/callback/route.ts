import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { ensureProfile } from "@/lib/supabase/ensure-profile";
import { hasCompleteProfile } from "@/lib/supabase/profile-completeness";
import { activateTherapistAccount } from "@/lib/activate-therapist";
import { googleCalendarScopesOk } from "@/lib/google-scopes";
import { NextResponse, type NextRequest } from "next/server";

// Recibe el redirect de Google OAuth, intercambia el código por sesión
// y crea el registro en `profiles` si es la primera vez que este usuario entra.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next") ?? "/dashboard";

  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error && data.user) {
      // (2026-12-03) "Iniciar sesión" con Google desde un login simple NO debe
      // crear cuentas: si Google acaba de crear una cuenta nueva y la persona no
      // venía de un registro (sin `next`: /empezar, "Crear mi perfil" o una
      // reserva siempre lo traen), se borra esa cuenta recién creada y se le
      // manda a /empezar a elegir su camino. Se hace antes de crear el perfil o
      // guardar tokens, así que no queda nada.
      const createdMs = new Date(data.user.created_at).getTime();
      const lastSignInMs = new Date(data.user.last_sign_in_at ?? data.user.created_at).getTime();
      const isBrandNew = Date.now() - createdMs < 2 * 60 * 1000 && lastSignInMs - createdMs < 15 * 1000;
      const hasRegistrationIntent = searchParams.has("next") && searchParams.get("next") !== "/dashboard";
      if (isBrandNew && !hasRegistrationIntent) {
        try {
          const service = createServiceClient();
          await service.from("profiles").delete().eq("id", data.user.id);
          await service.auth.admin.deleteUser(data.user.id);
        } catch (err) {
          console.error("No se pudo borrar la cuenta nueva creada desde un login simple:", err);
        }
        await supabase.auth.signOut();
        return NextResponse.redirect(`${origin}/empezar?sin_cuenta=1`);
      }

      await ensureProfile(supabase, data.user);

      // Cuenta desactivada desde /dashboard/admin (item 2 del panel de
      // admin) — no la borramos, pero tampoco la dejamos entrar.
      const { data: profileRow } = await supabase
        .from("profiles")
        .select("deactivated_at, account_closed_at, role")
        .eq("id", data.user.id)
        .maybeSingle();
      if (profileRow?.deactivated_at) {
        await supabase.auth.signOut();
        return NextResponse.redirect(`${origin}/login?desactivada=1`);
      }
      // Cuenta cerrada por el propio usuario (ver dashboard/cerrar-cuenta) —
      // distinto de deactivated_at (acción de admin, reversible): esta no se
      // reactiva desde el panel, solo existe mientras dura la retención de
      // 90 días de terapeuta antes de la purga real (ver notifications/engine.ts).
      if (profileRow?.account_closed_at) {
        await supabase.auth.signOut();
        return NextResponse.redirect(`${origin}/login?cuenta_cerrada=1`);
      }

      // Si Google mandó un refresh token (pedimos access_type=offline +
      // prompt=consent en el login), lo guardamos cifrado en Vault para
      // poder crear eventos en su Google Calendar más adelante sin pedirle
      // que inicie sesión de nuevo. Con service_role porque la tabla/función
      // están bloqueadas incluso para el propio usuario.
      // Antes de guardarlo se revisa que haya concedido los permisos de calendario: Google deja
      // desmarcarlos uno por uno y, sin ellos, las citas quedaban sin evento (ver google-scopes.ts).
      // Si faltan, NO se guarda ni se marca como conectado, y al terapeuta se le avisa abajo.
      const refreshToken = data.session?.provider_refresh_token;
      let googleScopesMissing = false;
      if (refreshToken) {
        if (await googleCalendarScopesOk(data.session?.provider_token)) {
          const serviceClient = createServiceClient();
          const { error: tokenError } = await serviceClient.rpc("save_google_refresh_token", {
            p_user_id: data.user.id,
            p_refresh_token: refreshToken,
          });
          if (tokenError) {
            console.error("No se pudo guardar el refresh token de Google:", tokenError.message);
          } else {
            // Reconexión de un terapeuta que ya tenía cuenta: el token nuevo ya está guardado, así
            // que también se vuelve a marcar el calendario como conectado. Antes solo se hacía al
            // activar la cuenta de terapeuta, y quien reconectaba seguía viendo "conéctalo" (bug
            // reportado con eduardotest93, dic 2026). Si no es terapeuta, el UPDATE no toca nada.
            await serviceClient
              .from("therapists")
              .update({ google_calendar_connected: true, google_calendar_freebusy_ok: true })
              .eq("id", data.user.id);
          }
        } else {
          googleScopesMissing = true;
          console.error(`[google-permisos] ${data.user.id} inició con Google sin conceder todos los permisos de calendario.`);
        }
      }

      // Quien eligió "Soy terapeuta" antes de crear su cuenta se activa como
      // terapeuta aquí mismo (antes de cualquier otra pantalla): así nunca queda
      // como paciente a medias, aunque cierre la ventana a la mitad.
      const therapistIntent = next.startsWith("/bienvenida") && next.includes("rol=terapeuta");
      let isTherapistNow = profileRow?.role === "therapist";
      if (therapistIntent && profileRow?.role === "patient") {
        isTherapistNow = await activateTherapistAccount(supabase, data.user);
      }

      // Google casi nunca manda teléfono en el perfil de OAuth, así que
      // ensureProfile lo deja en null — sin este empujón, nadie que entra
      // por primera vez con Google ve jamás un aviso pidiéndoselo. Un
      // paciente lo alcanza a rescatar más tarde vía el gate de reservar
      // (requestAppointment → /completar-perfil), pero un terapeuta que
      // nunca reserva no tiene ningún otro momento en el que se le pida —
      // se queda con phone=null para siempre y sus pacientes/Lemy no
      // pueden contactarlo. No aplica a cuentas del equipo (admin).
      // Excepción: si venía de una reserva a medias, esa pantalla ya se encarga de
      // pedir nombre y teléfono y retomar la reserva sin perder lo elegido.
      const resumingBooking = next.startsWith("/reservar/continuar");
      // Terapeutas dentro del asistente (/bienvenida): nombre y WhatsApp se piden ahí
      // mismo, así que no se les muestra "Un último paso".
      const therapistInWizard = next.startsWith("/bienvenida") && isTherapistNow;
      if (
        profileRow?.role !== "admin" &&
        !resumingBooking &&
        !therapistInWizard &&
        !(await hasCompleteProfile(supabase, data.user.id))
      ) {
        // Quien viene del onboarding (/bienvenida?rol=…) conserva su camino: al
        // guardar sus datos regresa ahí y no se le vuelve a preguntar el rol.
        const toWizard = next.startsWith("/bienvenida") ? `?next=${encodeURIComponent(next)}` : "";
        return NextResponse.redirect(`${origin}/completar-perfil${toWizard}`);
      }

      // Terapeuta que no concedió los permisos: se le avisa en su panel (solo a terapeutas;
      // un paciente no necesita el calendario).
      if (googleScopesMissing && isTherapistNow && !next.includes("google_permisos")) {
        const sep = next.includes("?") ? "&" : "?";
        return NextResponse.redirect(`${origin}${next}${sep}google_permisos=1`);
      }

      return NextResponse.redirect(`${origin}${next}`);
    }
  }

  return NextResponse.redirect(`${origin}/auth/error`);
}
