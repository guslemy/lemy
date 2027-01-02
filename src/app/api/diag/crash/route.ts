import { NextResponse, type NextRequest } from "next/server";

export const dynamic = "force-dynamic";

// Recibe el aviso de CrashWatch: la página anterior se cerró estando a la vista (probable falta de
// memoria en el celular). Solo se escribe en los logs (nivel error, para que lo recoja la revisión de
// alertas); sin datos personales.
export async function POST(req: NextRequest) {
  try {
    const raw = (await req.text()).slice(0, 600);
    const b = JSON.parse(raw) as { path?: string; secondsAgo?: number; ua?: string; nodes?: number; imgs?: number; mem?: number };
    const path = String(b.path ?? "").slice(0, 120);
    const ua = String(b.ua ?? "").slice(0, 160);
    const size = `elementos ${Number(b.nodes) || "?"}, fotos ${Number.isFinite(Number(b.imgs)) ? Number(b.imgs) : "?"}, RAM ${Number(b.mem) || "?"}GB`;
    console.error(`[crash-detectado] página cerrada sola: ${path} (hace ${Number(b.secondsAgo) || 0}s) · ${size} · ${ua}`);
  } catch {
    /* ignorar */
  }
  return NextResponse.json({ ok: true });
}
