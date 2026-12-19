"use client";

import { useState } from "react";

// "Invita y ahorra": va hasta arriba del panel del terapeuta, en todas las pestañas, para que
// siempre esté a la mano. Fondo oscuro de marca para que se distinga del resto de las tarjetas.
export function ReferralBanner({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Si el navegador bloquea el portapapeles, el campo sigue ahí para copiar a mano.
    }
  }

  return (
    <div className="mt-6 overflow-hidden rounded-[28px] bg-forest-deep px-6 py-5 text-sage-white shadow-[0_10px_30px_-12px_rgba(23,38,32,0.55)] sm:px-7">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <div className="min-w-[220px] flex-1">
          <p className="font-mono text-[0.7rem] uppercase tracking-[0.14em] text-[#D9B8A6]">Invita y ahorra</p>
          <h2 className="mt-1.5 text-[1.15rem] font-medium leading-snug text-white">
            Invita a otra u otro terapeuta y tu siguiente mensualidad baja 30%
          </h2>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2.5 sm:w-auto sm:flex-nowrap">
          <input
            type="text"
            readOnly
            value={link}
            onFocus={(e) => e.target.select()}
            className="min-w-0 flex-1 rounded-full border border-white/20 bg-white/10 px-4 py-2.5 text-[0.82rem] text-white outline-none placeholder:text-white/50 sm:w-[270px] sm:flex-none"
          />
          <button
            type="button"
            onClick={handleCopy}
            className="shrink-0 cursor-pointer rounded-full bg-[#D9B8A6] px-5 py-2.5 text-sm font-semibold text-forest-deep transition-all duration-200 hover:bg-[#E6C9B9] active:scale-95"
          >
            {copied ? "¡Copiado!" : "Copiar link"}
          </button>
        </div>
      </div>
      <details className="mt-3 text-[0.8rem] text-white/75">
        <summary className="cursor-pointer select-none underline underline-offset-2 hover:text-white">¿Cómo funciona?</summary>
        <p className="mt-2 max-w-[640px]">
          Comparte tu link personal. En cuanto la persona que invitaste empiece a pagar su suscripción, tu siguiente
          mensualidad baja 30%. Para aprovechar el descuento, tu propia suscripción debe estar activa (no solo en periodo
          de prueba) cuando tu invitado se suscriba.
        </p>
      </details>
    </div>
  );
}
