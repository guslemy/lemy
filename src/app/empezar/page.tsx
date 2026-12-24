import { TrackClick } from "@/components/track-click";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";

// "¿Primera vez?": se pregunta el rol ANTES de crear la cuenta, para llevar a
// cada quien por su camino (terapeuta: permiso de Google Calendar y perfil
// profesional; paciente: buscar y agendar).
export const metadata = { title: "¿Primera vez en Lemy?" };

export default async function EmpezarPage({ searchParams }: { searchParams: Promise<{ sin_cuenta?: string }> }) {
  const { sin_cuenta } = await searchParams;
  return (
    <>
      <SiteHeader />
      <main className="px-6 py-16 sm:px-8 md:py-24">
        <div className="mx-auto max-w-[560px] text-center">
          <p className="font-mono text-[0.72rem] uppercase tracking-[0.14em] text-rose-deep">Bienvenid@</p>
          <h1 className="mt-2.5 font-display text-[1.9rem] font-medium text-forest sm:text-[2.2rem]">
            ¿Eres terapeuta o buscas terapia?
          </h1>
          {sin_cuenta === "1" && (
            <p className="mt-5 rounded-2xl border border-rose-deep/40 bg-rose/10 px-5 py-3 text-left text-[0.88rem] text-rose-deep">
              No encontramos una cuenta de Lemy con ese Google. Si es tu primera vez, elige cómo quieres empezar y la
              creamos.
            </p>
          )}
          <p className="mt-3 text-[0.95rem] text-[#3E4B44]">Así te llevamos por el camino correcto.</p>

          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            <Link
              href="/login?modo=registro&flujo=paciente"
              className="signature-corner rounded-[28px] border border-line bg-card p-7 text-left transition-all hover:-translate-y-0.5"
            >
              <p className="text-[1.15rem] text-forest">Busco terapia</p>
              <p className="mt-2 text-[0.88rem] text-[#42504A]">Encuentra a tu terapeuta y agenda tu primera sesión.</p>
            </Link>
            <TrackClick event="cta_crear_perfil" props={{ ubicacion: "empezar" }}>
              <Link
                href="/login?modo=registro&flujo=terapeuta"
                className="signature-corner rounded-[28px] border border-line bg-card p-7 text-left transition-all hover:-translate-y-0.5"
              >
                <p className="text-[1.15rem] text-forest">Soy terapeuta</p>
                <p className="mt-2 text-[0.88rem] text-[#42504A]">Crea tu perfil, recibe pacientes y gestiona tu práctica.</p>
              </Link>
            </TrackClick>
          </div>

          <p className="mt-8 text-[0.85rem] text-[#7C877F]">
            ¿Ya tienes cuenta?{" "}
            <Link href="/login" className="underline">
              Inicia sesión
            </Link>
          </p>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
