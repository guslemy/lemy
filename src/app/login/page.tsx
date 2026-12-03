import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { GoogleLoginButton } from "@/components/google-login-button";
import { GoogleCalendarDisclosure } from "@/components/google-calendar-disclosure";
import { EmailAuthForm } from "@/components/email-auth-form";

// Antes esta página tenía su propio estilo hardcodeado (verde azulado y
// crema, sin header/footer del sitio) y un único copy genérico ("Entra a
// Lemy") sin importar de dónde viniera alguien. Se sentía "agresiva" para
// quien solo estaba tratando de confirmar una cita — como si le estuvieran
// pidiendo crear una cuenta de la nada. Ahora usa el mismo sistema visual
// que el resto del sitio, y cuando `next` indica que se llegó desde el flujo
// de reservar (perfil de terapeuta o completar-perfil), el copy se enfoca
// en la cita, no en "crear una cuenta".
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; flujo?: string; cuenta_cerrada?: string; desactivada?: string; modo?: string }>;
}) {
  const { next: nextParam, flujo, cuenta_cerrada, desactivada, modo } = await searchParams;
  // Quien llega desde "Crear mi perfil" ya dijo que es terapeuta: se le salta la
  // pregunta de rol en el asistente de bienvenida.
  const next =
    nextParam ??
    (flujo === "terapeuta" ? "/bienvenida?rol=terapeuta" : flujo === "paciente" ? "/bienvenida?rol=paciente" : undefined);

  // Si ya hay sesión iniciada, no tiene sentido mostrar el login: se manda a
  // donde iba (`next`) o al dashboard. Pasa, por ejemplo, con alguien que ya
  // creó su cuenta y vuelve a tocar "Crear mi perfil" en la home — desde el
  // dashboard puede activar su cuenta de terapeuta. `next` solo se respeta si
  // es una ruta interna (empieza con "/" y no con "//"), para que nadie pueda
  // usar este redirect para mandar a otro sitio.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) {
    redirect(next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard");
  }
  // El perfil del terapeuta ahora vive en la raíz (/[slug]), así que su URL
  // ya no se distingue de cualquier otra ruta del sitio con un startsWith —
  // por eso requestAppointment manda flujo=reserva explícito al redirigir
  // aquí (ver src/app/[slug]/actions.ts).
  const isBookingFlow = Boolean(flujo === "reserva" || next === "/completar-perfil");
  // flujo=terapeuta lo manda el botón "Crear mi perfil" (ver app/page.tsx) —
  // es la única señal de intención que tenemos ANTES de que exista una
  // cuenta con rol therapist, así que es lo que decide si vale la pena
  // pedir el scope de Calendar de una vez (ver GoogleLoginButton). Nadie más
  // debería recibir esa pantalla de permisos de Google.
  const wantsTherapist = flujo === "terapeuta";

  return (
    <>
      <SiteHeader />
      <main className="px-6 py-16 sm:px-8 md:py-24">
        <div className="mx-auto max-w-[440px] text-center">
          <p className="font-mono text-[0.72rem] uppercase tracking-[0.14em] text-rose-deep">
            {isBookingFlow ? "Un último paso" : "Bienvenid@"}
          </p>
          <h1 className="mt-2.5 font-display text-[1.9rem] font-medium text-forest sm:text-[2.2rem]">
            {isBookingFlow ? "Antes de confirmar tu cita" : "Entra a Lemy"}
          </h1>
          <p className="mt-3 text-[0.95rem] text-[#3E4B44]">
            {isBookingFlow
              ? "Solo necesitamos saber que eres tú, para poder guardar tu solicitud y avisarte cuando tu terapeuta la confirme."
              : "Con Google o con tu correo — lo que se te haga más fácil."}
          </p>

          {/* /auth/callback manda aquí con estos parámetros cuando alguien entra
              con Google a una cuenta cerrada o desactivada. Antes la página los
              ignoraba y se veía como si el botón no hiciera nada. */}
          {cuenta_cerrada === "1" && (
            <p className="mt-6 rounded-2xl border border-rose-deep/40 bg-rose/10 px-5 py-3 text-left text-[0.9rem] text-rose-deep">
              Esta cuenta fue cerrada, así que no se puede iniciar sesión con ella. Si fue un error o
              quieres volver a Lemy, escríbenos a{" "}
              <a href="mailto:hola@lemy.mx" className="underline">
                hola@lemy.mx
              </a>{" "}
              y vemos cómo ayudarte.
            </p>
          )}
          {desactivada === "1" && (
            <p className="mt-6 rounded-2xl border border-rose-deep/40 bg-rose/10 px-5 py-3 text-left text-[0.9rem] text-rose-deep">
              Esta cuenta está archivada y tu información está a salvo. Si quieres recuperarla o crees que es un error,
              escríbenos a{" "}
              <a href="mailto:hola@lemy.mx" className="underline">
                hola@lemy.mx
              </a>
              .
            </p>
          )}

          <div className="signature-corner mt-8 flex flex-col items-center gap-5 rounded-[28px] border border-line bg-card p-7">
            <GoogleLoginButton next={next} includeCalendarScopes={wantsTherapist} />
            {wantsTherapist && (
              <div className="max-w-sm space-y-2 text-center">
                <p className="text-[0.78rem] text-[#7C877F]">
                  Google te va a pedir marcar una casilla para dar acceso a tu Calendar — sin eso no
                  vamos a poder crear tus citas automáticamente ahí.
                </p>
                <GoogleCalendarDisclosure />
              </div>
            )}

            <div className="flex w-full items-center gap-3 text-[0.78rem] text-[#9AA59D]">
              <div className="h-px flex-1 bg-line" />
              o con tu correo
              <div className="h-px flex-1 bg-line" />
            </div>

            <EmailAuthForm next={next} startInSignup={modo === "registro" || flujo === "terapeuta" || flujo === "paciente"} />
          </div>

          <p className="mx-auto mt-6 max-w-sm text-center text-[0.78rem] text-[#7C877F]">
            Al continuar aceptas nuestro{" "}
            <Link href="/privacidad" className="underline">
              Aviso de Privacidad
            </Link>{" "}
            y{" "}
            <Link href="/terminos" className="underline">
              Términos de Uso
            </Link>
            .
          </p>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
