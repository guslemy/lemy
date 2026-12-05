"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

// Mantiene al día la app instalada (PWA), que no tiene botón de "recargar" ni deslizar para actualizar:
//  - al volver a la app tras estar en segundo plano más de 60 s, vuelve a pedir los datos de la pantalla;
//  - al recuperar internet, igual;
//  - mientras está abierta y a la vista, cada 5 minutos.
// router.refresh() solo actualiza los datos del servidor: no pierde lo que la persona esté escribiendo.
export function AppFreshness() {
  const router = useRouter();
  const hiddenAt = useRef<number | null>(null);

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible" && navigator.onLine) router.refresh();
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt.current = Date.now();
      } else if (hiddenAt.current && Date.now() - hiddenAt.current > 60_000) {
        hiddenAt.current = null;
        refresh();
      }
    };
    const interval = setInterval(refresh, 5 * 60_000);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", refresh);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", refresh);
    };
  }, [router]);

  return null;
}
