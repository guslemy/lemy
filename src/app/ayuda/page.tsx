import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { JsonLd } from "@/components/ayuda-rich";
import { PUBLICO_INFO, buscarAyuda, type Publico } from "@/content/ayuda";

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ q?: string }> }): Promise<Metadata> {
  const { q } = await searchParams;
  return {
    title: "Centro de ayuda para terapeutas y pacientes",
    description:
      "Guías paso a paso y preguntas frecuentes de Lemy: configura tu perfil de terapeuta, cobra con tarjeta, agenda tu cita con un psicólogo y más.",
    alternates: { canonical: "/ayuda" },
    // Las páginas de resultados de búsqueda no se indexan (evita miles de URLs repetidas).
    ...(q ? { robots: { index: false, follow: true } } : {}),
  };
}

const ORDEN: Publico[] = ["terapeutas", "pacientes"];

export default async function AyudaPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const consulta = (q ?? "").trim().slice(0, 80);
  const resultados = consulta ? buscarAyuda(consulta) : [];

  return (
    <>
      <SiteHeader />
      <main className="px-6 py-16 sm:px-8 md:py-20">
        <div className="mx-auto max-w-[900px]">
          <p className="font-mono text-[0.72rem] uppercase tracking-[0.14em] text-rose-deep">Centro de ayuda</p>
          <h1 className="mt-2.5 font-display text-[2rem] font-medium text-forest sm:text-[2.4rem]">¿En qué podemos ayudarte?</h1>
          <p className="mt-3 text-[0.95rem] text-[#3E4B44]">
            Busca por palabras clave o elige quién eres. Si no encuentras lo que buscas, escríbenos a{" "}
            <a href="mailto:hola@lemy.mx" className="text-forest underline">hola@lemy.mx</a>.
          </p>

          <form action="/ayuda" method="get" role="search" className="mt-6 flex gap-2">
            <label htmlFor="q" className="sr-only">Buscar en el centro de ayuda</label>
            <input
              id="q"
              name="q"
              type="search"
              defaultValue={consulta}
              placeholder="Ej. verificación, Google Calendar, cobrar con tarjeta, cancelar cita…"
              className="input-lemy flex-1"
              autoComplete="off"
            />
            <button
              type="submit"
              className="cursor-pointer rounded-full bg-forest px-5 py-2.5 text-[0.9rem] font-semibold text-sage-white hover:bg-forest-deep"
            >
              Buscar
            </button>
          </form>

          {consulta && (
            <section className="mt-8" aria-live="polite">
              <h2 className="font-display text-[1.25rem] text-forest">
                {resultados.length ? `Resultados para «${consulta}»` : `No encontramos resultados para «${consulta}»`}
              </h2>
              {resultados.length > 0 ? (
                <ul className="mt-3 divide-y divide-line rounded-2xl border border-line bg-card">
                  {resultados.map((r) => (
                    <li key={`${r.tipo}-${r.href}-${r.titulo}`}>
                      <Link href={r.href} className="block px-5 py-4 hover:bg-forest/[0.03]">
                        <p className="font-mono text-[0.65rem] uppercase tracking-[0.08em] text-rose-deep">
                          {r.publico === "terapeutas" ? "Terapeutas" : "Pacientes"} · {r.tipo === "pregunta" ? "Pregunta frecuente" : "Guía"}
                        </p>
                        <p className="mt-1 font-medium text-forest">{r.titulo}</p>
                        <p className="mt-0.5 line-clamp-2 text-[0.85rem] text-[#5A665F]">{r.resumen}</p>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-[0.92rem] text-[#3E4B44]">
                  Prueba con otras palabras o elige una de las opciones de abajo.
                </p>
              )}
            </section>
          )}

          <div id="preguntas-frecuentes" className="mt-10 grid gap-5 sm:grid-cols-2">
            {ORDEN.map((p) => {
              const info = PUBLICO_INFO[p];
              return (
                <section key={p} className="signature-corner flex flex-col rounded-[28px] border border-line bg-card p-7">
                  <p className="font-mono text-[0.72rem] uppercase tracking-[0.1em] text-rose-deep">
                    {p === "terapeutas" ? "Soy terapeuta" : "Busco terapia"}
                  </p>
                  <h2 className="mt-2 font-display text-[1.35rem] text-forest">{info.titulo}</h2>
                  <p className="mt-2 flex-1 text-[0.9rem] text-[#5A665F]">{info.descripcion}</p>
                  <div className="mt-5">
                    <Link
                      href={`/ayuda/${p}`}
                      className="inline-flex rounded-full bg-forest px-5 py-2.5 text-[0.88rem] font-semibold text-sage-white hover:bg-forest-deep"
                    >
                      {p === "terapeutas" ? "Ver ayuda para terapeutas" : "Ver ayuda para pacientes"}
                    </Link>
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      </main>
      <SiteFooter />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: "Centro de ayuda de Lemy",
          inLanguage: "es-MX",
          url: "https://lemy.mx/ayuda",
          potentialAction: {
            "@type": "SearchAction",
            target: "https://lemy.mx/ayuda?q={search_term_string}",
            "query-input": "required name=search_term_string",
          },
        }}
      />
    </>
  );
}
