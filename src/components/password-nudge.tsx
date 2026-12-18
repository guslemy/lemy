"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

// Aviso discreto (no bloquea nada) para pacientes que entraron por una invitación y aún no tienen
// contraseña: con ella pueden volver a entrar sin depender de un enlace por correo.
// "Más tarde" lo oculta 7 días en este navegador.
const KEY = "lemy-password-nudge-hasta";

export function PasswordNudge() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      const until = Number(localStorage.getItem(KEY) || 0);
      if (Date.now() > until) setVisible(true);
    } catch {
      setVisible(true);
    }
  }, []);

  if (!visible) return null;

  function later() {
    try {
      localStorage.setItem(KEY, String(Date.now() + 7 * 24 * 60 * 60 * 1000));
    } catch {
      /* sin almacenamiento: solo se oculta ahora */
    }
    setVisible(false);
  }

  return (
    <div
      role="status"
      className="fixed bottom-4 right-4 z-40 w-[min(92vw,340px)] rounded-2xl border border-line bg-card p-4 shadow-lg"
    >
      <p className="font-display text-[1.05rem] text-forest">Establece una contraseña</p>
      <p className="mt-1 text-[0.85rem] leading-snug text-[#3E4B44]">
        Así podrás volver a entrar a tu cuenta cuando quieras, sin esperar un correo.
      </p>
      <div className="mt-3 flex items-center gap-2">
        <Link
          href="/restablecer-contrasena"
          className="rounded-full bg-forest px-4 py-1.5 text-[0.82rem] font-medium text-sage-white hover:bg-forest-deep"
        >
          Establecer contraseña
        </Link>
        <button
          type="button"
          onClick={later}
          className="cursor-pointer rounded-full px-3 py-1.5 text-[0.82rem] text-[#7C877F] hover:text-forest"
        >
          Más tarde
        </button>
      </div>
    </div>
  );
}
