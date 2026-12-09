import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { JsonLd, inline, stripMd } from "@/components/ayuda-rich";
import {
  AYUDA_ACTUALIZADO,
  PUBLICO_INFO,
  articulosDe,
  ayudaUrl,
  buscarArticulo,
  faqDe,
  type Publico,
} from "@/content/ayuda";

// /ayuda/terapeutas y /ayuda/pacientes (centro de ayuda de cada público).
// El segmento también atrapa los slugs VIEJOS de artículos (/ayuda/<slug> antes de separar por público)
// y los redirige (301) a la URL nueva.
export function generateStaticParams() {
  return [{ slug: "terapeutas" }, { slug: "pacientes" }];
}

function esPublico(v: string): v is Publico {
  return v === "terapeutas" || v === "pacientes";
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  if (!esPublico(slug)) return {};
  const info = PUBLICO_INFO[slug];
  return {
    title: info.titulo,
    description: info.descripcion,
    alternates: { canonical: `/ayuda/${slug}` },
  };
}

export default async function AyudaPublicoPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!esPublico(slug)) {
    const viejo = buscarArticulo(slug);
    if (viejo) permanentRedirect(ayudaUrl(viejo));
    notFound();
  }
  const info = PUBLICO_INFO[slug];
  const otro: Publico = slug === "terapeutas" ? "pacientes" : "terapeutas";
  const articulos = articulosDe(slug);
  const faq = faqDe(slug);

  return (
    <>
      <SiteHeader />
      <main className="px-6 py-16 sm:px-8 md:py-20">
        <div className="mx-auto max-w-[820px]">
          <nav aria-label="Migas de pan" className="text-[0.85rem] text-[#5A665F]">
            <Link href="/ayuda" className="text-forest underline">Centro de ayuda</Link> › {PUBLICO_INFO[slug].nombre}
          </nav>
          <h1 className="mt-4 font-display text-[2rem] font-medium text-forest sm:text-[2.4rem]">{info.titulo}</h1>
          <p className="mt-3 text-[0.95rem] text-[#3E4B44]">{info.descripcion}</p>
          <p className="mt-2 text-[0.85rem] text-[#5A665F]">
            ¿Buscas la ayuda para {otro}?{" "}
            <Link href={`/ayuda/${otro}`} className="text-forest underline">Ir a ayuda para {otro}</Link>
          </p>

          {info.categorias.map((cat) => {
            const items = articulos.filter((a) => a.categoria === cat);
            if (!items.length) return null;
            return (
              <section key={cat} className="mt-10">
                <h2 className="font-display text-[1.25rem] text-forest">{cat}</h2>
                <ul className="mt-3 divide-y divide-line rounded-2xl border border-line bg-card">
                  {items.map((a) => (
                    <li key={a.slug}>
                      <Link href={ayudaUrl(a)} className="block px-5 py-4 hover:bg-forest/[0.03]">
                        <p className="font-medium text-forest">{a.titulo}</p>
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
              {faq.map((f) => (
                <details key={f.pregunta} className="rounded-2xl border border-line bg-card px-5 py-3">
                  <summary className="cursor-pointer font-medium text-forest">{f.pregunta}</summary>
                  <p className="mt-2 text-[0.92rem] leading-relaxed text-[#3E4B44]">{inline(f.respuesta)}</p>
                </details>
              ))}
            </div>
          </section>
        </div>
      </main>
      <SiteFooter />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "FAQPage",
              inLanguage: "es-MX",
              mainEntity: faq.map((f) => ({
                "@type": "Question",
                name: f.pregunta,
                acceptedAnswer: { "@type": "Answer", text: stripMd(f.respuesta) },
              })),
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: "Centro de ayuda", item: "https://lemy.mx/ayuda" },
                { "@type": "ListItem", position: 2, name: info.nombre, item: `https://lemy.mx/ayuda/${slug}` },
              ],
            },
          ],
          dateModified: AYUDA_ACTUALIZADO,
        }}
      />
    </>
  );
}
