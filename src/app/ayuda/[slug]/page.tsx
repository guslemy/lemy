import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { AYUDA_ARTICULOS } from "@/content/ayuda";

export function generateStaticParams() {
  return AYUDA_ARTICULOS.map((a) => ({ slug: a.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const a = AYUDA_ARTICULOS.find((x) => x.slug === slug);
  return a ? { title: `${a.titulo} · Ayuda`, description: a.resumen } : {};
}

export default async function AyudaArticuloPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const a = AYUDA_ARTICULOS.find((x) => x.slug === slug);
  if (!a) notFound();
  return (
    <>
      <SiteHeader />
      <main className="px-6 py-16 sm:px-8 md:py-20">
        <div className="mx-auto max-w-[720px]">
          <Link href="/ayuda" className="text-[0.85rem] text-forest underline">← Centro de ayuda</Link>
          <p className="mt-5 font-mono text-[0.72rem] uppercase tracking-[0.14em] text-rose-deep">{a.categoria}</p>
          <h1 className="mt-2.5 font-display text-[1.9rem] font-medium text-forest sm:text-[2.2rem]">{a.titulo}</h1>
          <p className="mt-3 text-[0.95rem] text-[#5A665F]">{a.resumen}</p>
          {a.pasos && (
            <ol className="mt-6 list-decimal space-y-2 pl-5 text-[0.95rem] leading-relaxed text-[#3E4B44]">
              {a.pasos.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ol>
          )}
          <div className="mt-6 space-y-3 text-[0.95rem] leading-relaxed text-[#3E4B44]">
            {a.cuerpo.map((p) => (
              <p key={p}>{p}</p>
            ))}
          </div>
          <p className="mt-10 text-[0.85rem] text-[#5A665F]">
            ¿Sigues con dudas? Escríbenos a <a href="mailto:hola@lemy.mx" className="text-forest underline">hola@lemy.mx</a>.
          </p>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
