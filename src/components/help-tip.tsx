import Link from "next/link";

// Botón de ayuda: ícono de círculo con signo de interrogación + "Ayuda". Lleva al artículo
// del Centro de ayuda (URL completa, ver ayudaHref en content/ayuda.ts), o al índice si no se da href.
export function HelpTip({ href, label = "Ayuda" }: { href?: string; label?: string }) {
  return (
    <Link
      href={href ?? "/ayuda"}
      target="_blank"
      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-line bg-card px-3.5 py-1.5 text-[0.82rem] font-medium text-forest hover:border-forest/40 hover:bg-forest/[0.04]"
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="9.25" stroke="currentColor" strokeWidth="1.6" />
        <path d="M9.6 9.4a2.5 2.5 0 1 1 3.6 2.25c-.8.4-1.2 1-1.2 1.85" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="12" cy="16.9" r="1" fill="currentColor" />
      </svg>
      {label}
    </Link>
  );
}
