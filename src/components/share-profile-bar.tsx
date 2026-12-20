"use client";

import { useState } from "react";
import { markLinkShared } from "@/app/dashboard/checklist-actions";

// Barra compacta, arriba del panel del terapeuta: copiar el link de su página, mandarlo por
// WhatsApp o compartir la imagen para historias. Antes vivía en una tarjeta hasta el final de la página.
export function ShareProfileBar({ slug, siteUrl }: { slug: string; siteUrl: string }) {
  const link = `${siteUrl}/${slug}`;
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [storyHint, setStoryHint] = useState(false);
  const [menu, setMenu] = useState(false);

  async function copy() {
    void markLinkShared();
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* sin permiso del portapapeles */
    }
  }

  async function story(mode: "share" | "download") {
    void markLinkShared();
    setMenu(false);
    setBusy(true);
    try {
      const blob = await (await fetch(`/api/tarjeta/${slug}`)).blob();
      const file = new File([blob], `lemy-${slug}.png`, { type: "image/png" });
      try {
        await navigator.clipboard.writeText(link);
        setStoryHint(true);
      } catch {
        /* sin permiso del portapapeles */
      }
      if (mode === "share" && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] });
      } else {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `lemy-${slug}.png`;
        a.click();
        URL.revokeObjectURL(a.href);
      }
    } catch {
      /* cancelado */
    }
    setBusy(false);
  }

  const btn =
    "inline-flex cursor-pointer items-center justify-center rounded-full px-4 py-2 text-[0.82rem] font-semibold transition-all active:scale-95";
  return (
    <div className="mt-4 rounded-2xl border border-line bg-card px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[0.9rem] font-semibold text-forest">Comparte tu página de reservas</p>
          <p className="truncate text-[0.8rem] text-[#5A665F]">{link.replace(/^https?:\/\//, "")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={copy} className={`${btn} bg-forest text-sage-white hover:bg-forest-deep`}>
            {copied ? "¡Copiado!" : "Copiar link"}
          </button>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(`Hola, aquí puedes ver mi perfil y reservar tu consulta conmigo: ${link}`)}`}
            target="_blank"
            rel="noreferrer"
            onClick={() => void markLinkShared()}
            className={`${btn} bg-[#25D366] text-white hover:bg-[#1fbd59]`}
          >
            WhatsApp
          </a>
          <div className="relative">
            <button
              type="button"
              onClick={() => setMenu((m) => !m)}
              disabled={busy}
              className={`${btn} border border-forest/30 text-forest hover:bg-forest/[0.06] disabled:opacity-60`}
            >
              {busy ? "Preparando…" : "Imagen para historias ⌄"}
            </button>
            {menu && (
              <div className="absolute right-0 z-10 mt-1 w-44 overflow-hidden rounded-2xl border border-line bg-card shadow-lg">
                <button type="button" onClick={() => story("share")} className="block w-full cursor-pointer px-4 py-2.5 text-left text-[0.85rem] text-forest hover:bg-forest/[0.06]">
                  Compartir
                </button>
                <button type="button" onClick={() => story("download")} className="block w-full cursor-pointer border-t border-line px-4 py-2.5 text-left text-[0.85rem] text-forest hover:bg-forest/[0.06]">
                  Descargar
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
      {storyHint && (
        <p className="mt-2 text-[0.78rem] text-[#5A665F]">
          Copiamos el enlace de tu página: al subir la historia, agrégalo con el sticker de «Enlace» (Instagram y Facebook).
        </p>
      )}
    </div>
  );
}
