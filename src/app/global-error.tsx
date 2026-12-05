"use client";

// Último recurso: si falla el diseño raíz (layout), Next no puede mostrar ni siquiera la pantalla de
// error normal y el celular se quedaba en blanco/negro. Esta pantalla propia, sin dependencias, ofrece
// reintentar o ir al inicio. Se recarga sola una vez (con candado de 30 s para no hacer ciclos).
import { useEffect } from "react";

export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    console.error("Error global:", error);
    try {
      const last = Number(sessionStorage.getItem("lemy-global-reload") ?? "0");
      if (Date.now() - last > 30_000) {
        sessionStorage.setItem("lemy-global-reload", String(Date.now()));
        window.location.reload();
      }
    } catch {
      /* sin sessionStorage */
    }
  }, [error]);

  return (
    <html lang="es">
      <body style={{ margin: 0, background: "#f2f5ef", fontFamily: "-apple-system, Helvetica, Arial, sans-serif", color: "#21382b" }}>
        <main style={{ minHeight: "100vh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 24, textAlign: "center" }}>
          <h1 style={{ fontSize: 24, margin: "0 0 10px" }}>Algo no cargó bien</h1>
          <p style={{ margin: "0 0 20px", color: "#5A665F" }}>Intenta de nuevo. Si sigue igual, cierra y vuelve a abrir la app.</p>
          <button
            onClick={() => window.location.reload()}
            style={{ background: "#21382b", color: "#fff", border: 0, borderRadius: 999, padding: "12px 26px", fontSize: 15, fontWeight: 600 }}
          >
            Reintentar
          </button>
          <a href="/dashboard" style={{ marginTop: 14, color: "#21382b", fontSize: 14 }}>Ir a mi panel</a>
        </main>
      </body>
    </html>
  );
}
