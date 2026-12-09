import { NextResponse, type NextRequest } from "next/server";

export const dynamic = "force-dynamic";

// Recibe errores de JavaScript del navegador (ver components/crash-watch.tsx). Solo se escribe en los
// logs (nivel error, para que la revisión de alertas lo recoja); sin datos personales.
export async function POST(req: NextRequest) {
  try {
    const raw = (await req.text()).slice(0, 900);
    const b = JSON.parse(raw) as { msg?: string; source?: string; line?: number; path?: string; ua?: string };
    console.error(
      `[js-error] ${String(b.msg ?? "").slice(0, 200)} · ${String(b.source ?? "").slice(0, 80)}:${Number(b.line) || 0} · ${String(b.path ?? "").slice(0, 100)} · ${String(b.ua ?? "").slice(0, 160)}`
    );
  } catch {
    /* ignorar */
  }
  return NextResponse.json({ ok: true });
}
