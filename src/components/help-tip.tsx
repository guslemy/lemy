import Link from "next/link";

// Enlace de ayuda contextual: se coloca junto al título de una pantalla del panel y lleva al artículo
// correspondiente del Centro de ayuda (/ayuda/<slug>).
export function HelpTip({ slug, label = "¿Necesitas ayuda?" }: { slug: string; label?: string }) {
  return (
    <Link
      href={`/ayuda/${slug}`}
      target="_blank"
      className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-forest/25 px-2.5 py-0.5 text-[0.74rem] font-medium text-forest hover:bg-forest/[0.06]"
    >
      <span aria-hidden>?</span> {label}
    </Link>
  );
}
