"use client";

import { useState } from "react";

// Comparte la imagen vertical de la tarjeta del terapeuta (historias de Instagram, Facebook, TikTok…).
// En celulares abre el menú de compartir del sistema con la imagen; en computadora la descarga.
export function ShareCardButtons({ slug }: { slug: string }) {
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const url = `/api/tarjeta/${slug}`;
  const profileLink = `${typeof window !== "undefined" ? window.location.origin : "https://lemy.mx"}/${slug}`;

  async function share() {
    setBusy(true);
    try {
      const res = await fetch(url);
      const blob = await res.blob();
      // Instagram/TikTok no permiten que una imagen lleve un enlace incrustado: se copia el link al
      // portapapeles para pegarlo en la historia con el sticker de "Enlace".
      try {
        await navigator.clipboard.writeText(profileLink);
        setCopied(true);
      } catch {
        /* sin permiso del portapapeles */
      }
      const file = new File([blob], `lemy-${slug}.png`, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] });
      } else {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `lemy-${slug}.png`;
        a.click();
        URL.revokeObjectURL(a.href);
      }
    } catch {
      /* cancelado por la persona */
    }
    setBusy(false);
  }

  return (
    <>
      <button
        type="button"
        onClick={share}
        disabled={busy}
        className="mt-3 inline-flex cursor-pointer items-center justify-center gap-2 rounded-full border border-forest/30 px-6 py-2.5 text-sm font-semibold text-forest transition-all hover:bg-forest/[0.06] active:scale-95 disabled:opacity-60"
      >
        {busy ? "Preparando imagen…" : "Compartir imagen para historias"}
      </button>
      {copied && (
        <p className="mt-2 text-[0.8rem] text-[#5A665F]">
          Copiamos el enlace de tu página. Al subir la historia, agrégalo con el sticker de «Enlace» (Instagram y Facebook).
        </p>
      )}
    </>
  );
}
