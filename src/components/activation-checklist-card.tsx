import Link from "next/link";
import type { ChecklistItem } from "@/lib/notifications/lifecycle-templates";

// "Siguientes pasos" (etapa 3 del onboarding): aparece en el panel del terapeuta cuando ya terminó de
// configurar su cuenta y le faltan pasos de activación. Cada paso se tacha solo; la tarjeta
// desaparece cuando todos están completos.
export function ActivationChecklistCard({ items }: { items: ChecklistItem[] }) {
  const done = items.filter((i) => i.done).length;
  if (done === items.length) return null;
  return (
    <div className="mt-4 rounded-2xl border border-line bg-card px-5 py-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-[1.1rem] text-forest">¿Estás aprovechando Lemy al máximo?</h2>
        <span className="text-[0.8rem] font-semibold text-rose-deep">
          {done} de {items.length} completados
        </span>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-forest/10">
        <div className="h-full rounded-full bg-forest" style={{ width: `${(done / items.length) * 100}%` }} />
      </div>
      <ul className="mt-3 divide-y divide-line/60">
        {items.map((i) => (
          <li key={i.key} className="flex flex-wrap items-center gap-3 py-2.5">
            <span
              aria-hidden
              className={`flex h-5 w-5 flex-none items-center justify-center rounded-full text-[0.7rem] font-bold ${
                i.done ? "bg-forest text-white" : "border border-forest/30 text-transparent"
              }`}
            >
              ✓
            </span>
            <div className="min-w-0 flex-1">
              <p className={`text-[0.92rem] font-medium text-forest ${i.done ? "line-through opacity-60" : ""}`}>{i.label}</p>
              {!i.done && <p className="text-[0.8rem] text-[#5A665F]">{i.hint}</p>}
            </div>
            {!i.done && (
              <div className="flex flex-none items-center gap-3">
                {i.videoUrl && (
                  <a href={i.videoUrl} target="_blank" rel="noreferrer" className="text-[0.8rem] text-[#5A665F] underline underline-offset-2">
                    Ver video
                  </a>
                )}
                <Link
                  href={i.href.replace("https://lemy.mx", "")}
                  className="rounded-full border border-forest/30 px-3.5 py-1.5 text-[0.8rem] font-semibold text-forest hover:bg-forest/[0.06]"
                >
                  Hacerlo
                </Link>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
