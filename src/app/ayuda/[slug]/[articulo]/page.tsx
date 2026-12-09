import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { JsonLd, inline, renderCuerpo, stripMd } from "@/components/ayuda-rich";
import {
  AYUDA_ACTUALIZADO,
  AYUDA_ARTICULOS,
  PUBLICO_INFO,
  articuloPorRuta,
  ayudaUrl,
  type Publico,
} from "@/content/ayuda";

// /ayuda/<público>/<artículo>. Si el artículo existe pero bajo el otro público, redirige (301).
export function generateStaticParams() {
  return AYUDA_ARTICULOS.map((a) => ({ slug: a.publico, articulo: a.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string; articulo: string }>;
}): Promise<Metadata> {
  const { slug, articulo } = await params;
  const a = articuloPorRuta(slug, articulo);
  if (!a) return {};
  return {
    title: a.seoTitulo,
    description: a.resumen,
    alternates: { canonical: ayudaUrl(a) },
    openGraph: { title: a.seoTitulo, description: a.resumen, type: "article", locale: "es_MX" },
  };
}

export default async function AyudaArticuloPage({ params }: { params: Promise<{ slug: string; articulo: string }> }) {
  const { slug, articulo } = await params;
  const a = articuloPorRuta(slug, articulo);
  if (!a) {
    const otro = AYUDA_ARTICULOS.find((x) => x.slug === articulo || x.slugsAntiguos?.includes(articulo));
    if (otro) permanentRedirect(ayudaUrl(otro));
    notFound();
  }
  const publico: Publico = a.publico;
  const relacionados = (a.relacionados ?? [])
    .map((s) => articuloPorRuta(publico, s))
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  return (
    <>
      <SiteHeader />
      <main className="px-6 py-16 sm:px-8 md:py-20">
        <article className="mx-auto max-w-[720px]">
          <nav aria-label="Migas de pan" className="text-[0.85rem] text-[#5A665F]">
            <Link href="/ayuda" className="text-forest underline">Centro de ayuda</Link> ›{" "}
            <Link href={`/ayuda/${publico}`} className="text-forest underline">{PUBLICO_INFO[publico].nombre}</Link>
          </nav>
          <p className="mt-5 font-mono text-[0.72rem] uppercase tracking-[0.14em] text-rose-deep">{a.categoria}</p>
          <h1 className="mt-2.5 font-display text-[1.9rem] font-medium leading-tight text-forest sm:text-[2.2rem]">{a.titulo}</h1>
          <p className="mt-3 text-[0.95rem] text-[#5A665F]">{a.resumen}</p>

          {a.pasos && (
            <ol className="mt-6 list-decimal space-y-2 pl-5 text-[0.95rem] leading-relaxed text-[#3E4B44]">
              {a.pasos.map((p) => (
                <li key={p}>{inline(p)}</li>
              ))}
            </ol>
          )}

          <div className="mt-6 space-y-3 text-[0.95rem] leading-relaxed text-[#3E4B44]">{renderCuerpo(a.cuerpo)}</div>

          {a.faq && a.faq.length > 0 && (
            <section className="mt-10">
              <h2 className="font-display text-[1.25rem] text-forest">Preguntas frecuentes</h2>
              <div className="mt-3 space-y-4">
                {a.faq.map((f) => (
                  <div key={f.pregunta}>
                    <h3 className="font-medium text-forest">{f.pregunta}</h3>
                    <p className="mt-1 text-[0.95rem] leading-relaxed text-[#3E4B44]">{inline(f.respuesta)}</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {relacionados.length > 0 && (
            <section className="mt-10">
              <h2 className="font-display text-[1.25rem] text-forest">Te puede interesar</h2>
              <ul className="mt-3 space-y-2 text-[0.92rem]">
                {relacionados.map((r) => (
                  <li key={r.slug}>
                    <Link href={ayudaUrl(r)} className="text-forest underline underline-offset-2 hover:text-rose-deep">
                      {r.titulo}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <p className="mt-10 text-[0.85rem] text-[#5A665F]">
            ¿Sigues con dudas? Escríbenos a <a href="mailto:hola@lemy.mx" className="text-forest underline">hola@lemy.mx</a>.
          </p>
        </article>
      </main>
      <SiteFooter />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "Article",
              headline: a.titulo,
              description: a.resumen,
              inLanguage: "es-MX",
              dateModified: AYUDA_ACTUALIZADO,
              mainEntityOfPage: `https://lemy.mx${ayudaUrl(a)}`,
              author: { "@type": "Organization", name: "Lemy" },
              publisher: { "@type": "Organization", name: "Lemy", url: "https://lemy.mx" },
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: "Centro de ayuda", item: "https://lemy.mx/ayuda" },
                { "@type": "ListItem", position: 2, name: PUBLICO_INFO[publico].nombre, item: `https://lemy.mx/ayuda/${publico}` },
                { "@type": "ListItem", position: 3, name: a.titulo, item: `https://lemy.mx${ayudaUrl(a)}` },
              ],
            },
            ...(a.faq && a.faq.length
              ? [
                  {
                    "@type": "FAQPage",
                    mainEntity: a.faq.map((f) => ({
                      "@type": "Question",
                      name: f.pregunta,
                      acceptedAnswer: { "@type": "Answer", text: stripMd(f.respuesta) },
                    })),
                  },
                ]
              : []),
          ],
        }}
      />
    </>
  );
}
