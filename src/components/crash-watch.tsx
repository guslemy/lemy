"use client";

import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";

// Detector de "la página se cerró sola" (iOS mata la página cuando se queda sin memoria y JavaScript no
// puede avisar en ese momento). Truco: se guarda en el navegador en qué pantalla y en qué estado va la
// página (visible / en segundo plano / cerrada con normalidad). Si al abrir Lemy de nuevo el estado
// anterior quedó como "visible", esa página murió estando a la vista: se avisa al servidor UNA vez
// (solo la ruta y el navegador, sin datos personales) para verlo en los logs y saber cuánto pasa.
const KEY = "lemy-page-state";

type State = { path: string; state: "visible" | "hidden" | "gone"; ts: number };

function save(path: string, state: State["state"]) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ path, state, ts: Date.now() } satisfies State));
  } catch {
    /* sin almacenamiento */
  }
}

export function CrashWatch() {
  const pathname = usePathname();
  const search = useSearchParams();
  const tab = search.get("tab");
  const here = tab ? `${pathname}?tab=${tab}` : pathname;

  // Al abrir: revisar cómo terminó la vez anterior.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const prev = JSON.parse(raw) as State;
        if (prev.state === "visible" && Date.now() - prev.ts < 30 * 60_000) {
          navigator.sendBeacon?.(
            "/api/diag/crash",
            JSON.stringify({ path: prev.path, secondsAgo: Math.round((Date.now() - prev.ts) / 1000), ua: navigator.userAgent })
          );
        }
      }
    } catch {
      /* ignorar */
    }
  }, []);

  // Mantener el estado actual.
  useEffect(() => {
    save(here, document.visibilityState === "visible" ? "visible" : "hidden");
    const onVis = () => save(here, document.visibilityState === "visible" ? "visible" : "hidden");
    const onHide = () => save(here, "gone");
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", onHide);
    };
  }, [here]);

  return null;
}
