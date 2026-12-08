"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

// Botón de "Actualizar" para la app instalada, que no tiene recarga manual.
// hard: recarga completa de la página (en admin, donde la actualización interna de Next no se usa).
export function RefreshButton({ hard }: { hard?: boolean } = {}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() =>
        start(() => {
          if (hard) {
            window.location.reload();
            return;
          }
          router.refresh();
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        })
      }
      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-line bg-card px-3.5 py-1.5 text-[0.82rem] font-medium text-forest hover:border-forest/40 hover:bg-forest/[0.04]"
      aria-label="Actualizar"
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true" className={pending ? "animate-spin" : ""}>
        <path d="M20 12a8 8 0 1 1-2.6-5.9M20 4v5h-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {done ? "Actualizado" : "Actualizar"}
    </button>
  );
}
