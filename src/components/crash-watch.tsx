"use client";

import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";

// Detector de "la página se cerró sola" (iOS mata la página cuando se queda sin memoria y JavaScript no
// puede avisar en ese momento). Truco: se guarda en el navegador en qué pantalla y en qué estado va la
// página (visible / en segundo plano / cerrada con normalidad). Si al abrir Lemy de nuevo el estado
// anterior quedó como "visible", esa página murió estando a la vista: se avisa al servidor UNA vez
// (solo la ruta y el navegador, sin datos personales) para verlo en los logs y saber cuánto pasa.
const KEY = "lemy-page-state";

// nodes / imgs: tamaño de la página al guardar (cuántos elementos y fotos tenía). Si una pantalla se cierra
// sola en celulares, estos números dicen si es por una página demasiado pesada. Sin datos personales.
type State = { path: string; state: "visible" | "hidden" | "gone"; ts: number; nodes?: number; imgs?: number };

function save(path: string, state: State["state"]) {
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify({
        path,
        state,
        ts: Date.now(),
        nodes: document.getElementsByTagName("*").length,
        imgs: document.images.length,
      } satisfies State)
    );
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
            JSON.stringify({
              path: prev.path,
              secondsAgo: Math.round((Date.now() - prev.ts) / 1000),
              ua: navigator.userAgent,
              nodes: prev.nodes,
              imgs: prev.imgs,
              mem: (navigator as Navigator & { deviceMemory?: number }).deviceMemory,
            })
          );
        }
      }
    } catch {
      /* ignorar */
    }
  }, []);

  // Errores de JavaScript que NO cierran la página (un botón que no responde, una pantalla que no dibuja…):
  // se avisan al servidor con mensaje, archivo y ruta. Máximo 5 por visita y sin repetir el mismo.
  useEffect(() => {
    const sent = new Set<string>();
    const report = (message: string, source: string, line?: number) => {
      const msg = message.slice(0, 200);
      // Ruido que no es de Lemy ni accionable.
      if (!msg || /ResizeObserver loop|^Script error\.?$|extension:\/\/|Load failed|Failed to fetch|NetworkError|AbortError/i.test(msg)) return;
      const key = `${msg}|${line ?? ""}`;
      if (sent.has(key) || sent.size >= 5) return;
      sent.add(key);
      try {
        navigator.sendBeacon?.(
          "/api/diag/error",
          JSON.stringify({ msg, source: source.replace(/\?.*$/, "").slice(-80), line, path: window.location.pathname, ua: navigator.userAgent })
        );
      } catch {
        /* ignorar */
      }
    };
    const onError = (e: ErrorEvent) => report(e.message ?? "", e.filename ?? "", e.lineno);
    const onRejection = (e: PromiseRejectionEvent) => {
      const r = e.reason;
      report(r instanceof Error ? `${r.name}: ${r.message}` : String(r ?? ""), "promesa");
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  // Mantener el estado actual.
  useEffect(() => {
    save(here, document.visibilityState === "visible" ? "visible" : "hidden");
    const onVis = () => save(here, document.visibilityState === "visible" ? "visible" : "hidden");
    const onHide = () => save(here, "gone");
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", onHide);
    // La página crece al cargar fotos y listas: se vuelve a medir a los pocos segundos.
    const t = window.setTimeout(() => save(here, document.visibilityState === "visible" ? "visible" : "hidden"), 4000);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", onHide);
    };
  }, [here]);

  return null;
}
