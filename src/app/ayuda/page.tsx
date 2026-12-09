import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { JsonLd } from "@/components/ayuda-rich";
import { PUBLICO_INFO, articulosDe, ayudaUrl, type Publico } from "@/content/ayuda";

export const metadata: Metadata = {
  title: "Centro de ayuda para terapeutas y pacientes",
  description:
    "Guías paso a paso y preguntas frecuentes de Lemy: configura tu perfil de terapeuta, cobra con tarjeta, agenda tu cita con un psicólogo y más.",
  alternates: { canonical: "/ayuda" },
};

const ORDEN: Publico[] = ["terapeutas", "pacientes"];

export default function AyudaPage() {
  return (
    <>
      <SiteHeader />
      <main className="px-6 py-16 sm:px-8 md:py-20">
        <div className="mx-auto max-w-[900px]">
          <p className="font-mono text-[0.72rem] uppercase tracking-[0.14em] text-rose-deep">Centro de ayuda</p>
          <h1 className="mt-2.5 font-display text-[2rem] font-medium text-forest sm:text-[2.4rem]">¿En qué podemos ayudarte?</h1>
          <p className="mt-3 text-[0.95rem] text-[#3E4B44]">
            Elige quién eres y encuentra guías paso a paso y respuestas rápidas. Si no encuentras lo que buscas, escríbenos a{" "}
            <a href="mailto:hola@lemy.mx" className="text-forest underline">hola@lemy.mx</a>.
          </p>

          <div id="preguntas-frecuentes" className="mt-10 grid gap-5 sm:grid-cols-2">
            {ORDEN.map((p) => {
              const info = PUBLICO_INFO[p];
              const top = articulosDe(p).slice(0, 4);
              return (
                <section key={p} className="signature-corner rounded-[28px] border border-line bg-card p-7">
                  <p className="font-mono text-[0.72rem] uppercase tracking-[0.1em] text-rose-deep">
                    {p === "terapeutas" ? "Soy terapeuta" : "Busco terapia"}
                  </p>
                  <h2 className="mt-2 font-display text-[1.35rem] text-forest">{info.titulo}</h2>
                  <p className="mt-2 text-[0.9rem] text-[#5A665F]">{info.descripcion}</p>
                  <ul className="mt-4 space-y-2 text-[0.9rem]">
                    {top.map((a) => (
                      <li key={a.slug}>
                        <Link href={ayudaUrl(a)} className="text-forest underline underline-offset-2 hover:text-rose-deep">
                          {a.titulo}
                        </Link>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-5 flex flex-wrap gap-2">
                    <Link
                      href={`/ayuda/${p}`}
                      className="inline-flex rounded-full bg-forest px-4 py-2 text-[0.85rem] font-semibold text-sage-white hover:bg-forest-deep"
                    >
                      Ver toda la ayuda
                    </Link>
                    <Link
                      href={`/ayuda/${p}#preguntas-frecuentes`}
                      className="inline-flex rounded-full border border-forest/30 px-4 py-2 text-[0.85rem] font-semibold text-forest hover:bg-forest/[0.06]"
                    >
                      Preguntas frecuentes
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
        }}
      />
    </>
  );
}
