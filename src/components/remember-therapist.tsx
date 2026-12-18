"use client";

import { useEffect } from "react";

// Visitante sin sesión que está viendo el perfil de un terapeuta: se recuerda a
// dónde volver después de crear su cuenta (aunque la cree desde "Crear cuenta" del
// menú y no desde el botón de reservar). Lo lee el cuestionario de bienvenida
// (bienvenida/actions.ts) al terminar. No pisa una reserva ya guardada con horario.
export function RememberTherapist({ slug }: { slug: string }) {
  useEffect(() => {
    try {
      const cur = document.cookie.split("; ").find((c) => c.startsWith("lemy_volver_a="));
      if (cur && decodeURIComponent(cur.split("=")[1] ?? "").startsWith("/reservar/continuar")) return;
      document.cookie = `lemy_volver_a=${encodeURIComponent(`/${slug}`)}; path=/; max-age=21600; samesite=lax`;
    } catch {
      /* sin cookies: no pasa nada */
    }
  }, [slug]);
  return null;
}
