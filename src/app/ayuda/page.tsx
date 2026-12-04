import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { AYUDA_ARTICULOS, AYUDA_FAQ } from "@/content/ayuda";

export const metadata: Metadata = {
  title: "Centro de ayuda",
  description: "Guías paso a paso y preguntas frecuentes para terapeutas y pacientes de Lemy.",
};

const CATEGORIAS = ["Empezar", "Agenda y citas", "Cobros", "Pacientes y expedientes", "Cuenta y plan"] as const;

export default function AyudaPage() {
  return (
    <>
      <SiteHeader />
      <main className="px-6 py-16 sm:px-8 md:py-20">
        <div className="mx-auto max-w-[820px]">
          <p className="font-mono text-[0.72rem] uppercase tracking-[0.14em] text-rose-deep">Centro de ayuda</p>
          <h1 className="mt-2.5 font-display text-[2rem] font-medium text-forest sm:text-[2.4rem]">¿En qué podemos ayudarte?</h1>
          <p className="mt-3 text-[0.95rem] text-[#3E4B44]">
            Guías paso a paso y respuestas rápidas. Si no encuentras lo que buscas, escríbenos a{" "}
            <a href="mailto:hola@lemy.mx" className="text-forest underline">hola@lemy.mx</a>.
          </p>

          {CATEGORIAS.map((cat) => {
            const items = AYUDA_ARTICULOS.filter((a) => a.categoria === cat);
            if (!items.length) return null;
            return (
              <section key={cat} className="mt-10">
                <h2 className="font-display text-[1.25rem] text-forest">{cat}</h2>
                <ul className="mt-3 divide-y divide-line rounded-2xl border border-line bg-card">
                  {items.map((a) => (
                    <li key={a.slug}>
                      <Link href={`/ayuda/${a.slug}`} className="block px-5 py-4 hover:bg-forest/[0.03]">
                        <p className="font-medium text-forest">
                          {a.titulo}{" "}
                          <span className="ml-1 rounded-full bg-forest/[0.08] px-2 py-0.5 font-mono text-[0.65rem] uppercase tracking-[0.05em]">
                            {a.para}
                          </span>
                        </p>
                        <p className="mt-0.5 text-[0.85rem] text-[#5A665F]">{a.resumen}</p>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}

          <section className="mt-12" id="preguntas-frecuentes">
            <h2 className="font-display text-[1.25rem] text-forest">Preguntas frecuentes</h2>
            <div className="mt-3 space-y-2">
              {AYUDA_FAQ.map((f) => (
                <details key={f.pregunta} className="rounded-2xl border border-line bg-card px-5 py-3">
                  <summary className="cursor-pointer font-medium text-forest">{f.pregunta}</summary>
                  <p className="mt-2 text-[0.92rem] leading-relaxed text-[#3E4B44]">{f.respuesta}</p>
                </details>
              ))}
            </div>
          </section>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
