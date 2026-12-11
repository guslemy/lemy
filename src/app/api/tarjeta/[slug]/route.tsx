import { ImageResponse } from "next/og";
import { createServiceClient } from "@/lib/supabase/service";

export const dynamic = "force-dynamic";

// Imagen vertical (1080×1920, formato historias de Instagram/Facebook/TikTok) con la tarjeta
// pública del terapeuta: foto, insignia de verificado, calificación, frase, ubicación y botón de agendar.
// Solo usa datos que ya son públicos en su perfil.
const FOREST = "#21382B";
const ROSE = "#C1786A";

// Tipografías de la marca (Fraunces para títulos, Inter para texto), tomadas de Google Fonts y
// guardadas en memoria. Si no se pueden descargar, la imagen sale con la tipografía por defecto.
const fontCache = new Map<string, ArrayBuffer>();
async function loadFont(family: string, weight: number): Promise<ArrayBuffer | null> {
  const key = `${family}-${weight}`;
  const hit = fontCache.get(key);
  if (hit) return hit;
  try {
    const css = await (
      await fetch(`https://fonts.googleapis.com/css2?family=${family}:wght@${weight}`, {
        // UA antiguo: Google responde con TTF (Satori no lee WOFF2).
        headers: { "User-Agent": "Mozilla/5.0 (Windows NT 6.1) AppleWebKit/534.24 (KHTML, like Gecko) Chrome/11.0.696.50 Safari/534.24" },
        signal: AbortSignal.timeout(5000),
      })
    ).text();
    const url = css.match(/src:\s*url\(([^)]+)\)\s*format\('(?:truetype|opentype)'\)/)?.[1];
    if (!url) return null;
    const data = await (await fetch(url, { signal: AbortSignal.timeout(5000) })).arrayBuffer();
    fontCache.set(key, data);
    return data;
  } catch {
    return null;
  }
}

async function photoDataUrl(url: string | null): Promise<string | null> {
  if (!url) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return null;
    const type = (res.headers.get("content-type") ?? "").split(";")[0];
    // Satori solo entiende PNG/JPEG/GIF (no WebP).
    if (!["image/png", "image/jpeg", "image/gif"].includes(type)) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    return `data:${type};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const supabase = createServiceClient();
  const { data: t } = await supabase
    .from("therapists")
    .select("id, slug, display_name, profession, photo_url, tagline, city, zona, is_in_person_available, verification_status, is_published, created_at")
    .eq("slug", slug)
    .maybeSingle();
  if (!t || !t.is_published) return new Response("No encontrado", { status: 404 });

  const [{ data: reviews }, { count: sessions }, photo, logo, fraunces, inter400, inter600] = await Promise.all([
    supabase.from("reviews").select("rating").eq("therapist_id", t.id).eq("is_published", true),
    supabase
      .from("appointments")
      .select("id", { count: "exact", head: true })
      .eq("therapist_id", t.id)
      .in("status", ["confirmed", "completed"])
      .lte("scheduled_at", new Date().toISOString()),
    photoDataUrl(t.photo_url as string | null),
    // Logo de la marca (imagen, no texto): así no depende de que carguen las tipografías.
    photoDataUrl(new URL("/brand/LemyLogoHoriz_White.png", req.url).toString()),
    loadFont("Fraunces", 500),
    loadFont("Inter", 400),
    loadFont("Inter", 600),
  ]);
  const fonts = [
    ...(fraunces ? [{ name: "Fraunces", data: fraunces, weight: 500 as const, style: "normal" as const }] : []),
    ...(inter400 ? [{ name: "Inter", data: inter400, weight: 400 as const, style: "normal" as const }] : []),
    ...(inter600 ? [{ name: "Inter", data: inter600, weight: 600 as const, style: "normal" as const }] : []),
  ];
  const DISPLAY = fraunces ? "Fraunces" : "sans-serif";

  const ratings = (reviews ?? []).map((r) => r.rating as number);
  const avg = ratings.length ? ratings.reduce((a, b) => a + b, 0) / ratings.length : null;
  const years = Math.floor((Date.now() - new Date(t.created_at as string).getTime()) / (365.25 * 24 * 3600 * 1000)) + 1;
  const verified = t.verification_status === "verified";
  const location = t.is_in_person_available ? [t.zona, t.city].filter(Boolean).join(", ") : "";
  const name = (t.display_name as string) ?? "";
  const initial = name.trim().charAt(0).toUpperCase();
  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://lemy.mx").replace(/^https?:\/\//, "");

  // Estrellas y palomita como SVG (la tipografía por defecto no trae esos símbolos).
  const star = (key: number) => (
    <svg key={key} width="46" height="46" viewBox="0 0 24 24" style={{ marginRight: 4 }}>
      <polygon points="12,2 15,9 22,9.3 16.5,14 18.3,21 12,17 5.7,21 7.5,14 2,9.3 9,9" fill={ROSE} />
    </svg>
  );
  const stat = (value: string, label: string) => (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
      <div style={{ fontSize: 64, color: FOREST, fontFamily: DISPLAY }}>{value}</div>
      <div style={{ fontSize: 26, color: "#8B978F", letterSpacing: 3 }}>{label}</div>
    </div>
  );

  const image = new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          background: FOREST,
          padding: 70,
          fontFamily: inter400 ? "Inter" : "sans-serif",
        }}
      >
        {logo ? (
          // El PNG trae margen transparente alrededor; los márgenes negativos lo compensan.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logo} width={640} height={320} style={{ marginTop: -80, marginBottom: -30 }} alt="Lemy" />
        ) : (
          <div style={{ display: "flex", fontSize: 72, color: "#F2F5EF", marginBottom: 50, fontFamily: DISPLAY }}>Lemy</div>
        )}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            background: "#FAF9F4",
            borderRadius: 80,
            padding: "80px 60px",
            width: "100%",
          }}
        >
          {verified && (
            <div
              style={{
                display: "flex",
                background: "#ECEEE7",
                borderRadius: 999,
                padding: "14px 34px",
                fontSize: 30,
                color: FOREST,
                marginBottom: 44,
              }}
            >
              <svg width="34" height="34" viewBox="0 0 24 24" style={{ marginRight: 12 }}>
                <path d="M4 12.5l5 5L20 6.5" fill="none" stroke={FOREST} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              Cédula verificada
            </div>
          )}
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo} width={420} height={420} style={{ borderRadius: 999, objectFit: "cover" }} alt="" />
          ) : (
            <div
              style={{
                width: 420,
                height: 420,
                borderRadius: 999,
                background: "#DDE5D8",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 180,
                color: FOREST,
              }}
            >
              {initial}
            </div>
          )}
          <div style={{ display: "flex", fontSize: 84, color: FOREST, marginTop: 44, textAlign: "center", fontFamily: DISPLAY }}>{name}</div>
          {t.profession ? <div style={{ display: "flex", fontSize: 36, color: "#5A665F", marginTop: 10 }}>{t.profession as string}</div> : null}
          {t.tagline ? (
            <div style={{ display: "flex", fontSize: 38, color: ROSE, marginTop: 28, textAlign: "center", justifyContent: "center" }}>
              {t.tagline as string}
            </div>
          ) : null}
          {avg !== null && (
            <div style={{ display: "flex", alignItems: "center", fontSize: 44, marginTop: 30 }}>
              {Array.from({ length: Math.round(avg) }, (_, i) => star(i))}
              <span style={{ color: FOREST, marginLeft: 14 }}>{avg.toFixed(1)}</span>
              <span style={{ color: "#8B978F", fontSize: 34, marginLeft: 14 }}>
                · {ratings.length} reseña{ratings.length === 1 ? "" : "s"}
              </span>
            </div>
          )}
          <div style={{ display: "flex", gap: 90, marginTop: 44 }}>
            {stat(String(sessions ?? 0), "SESIONES")}
            {stat(String(ratings.length), ratings.length === 1 ? "RESEÑA" : "RESEÑAS")}
            {stat(String(years), years === 1 ? "AÑO" : "AÑOS")}
          </div>
          {location ? <div style={{ display: "flex", fontSize: 36, color: "#5A665F", marginTop: 40 }}>📍 {location}</div> : null}
          <div
            style={{
              display: "flex",
              marginTop: 56,
              background: FOREST,
              color: "#FFFFFF",
              borderRadius: 999,
              padding: "30px 100px",
              fontSize: 44,
            }}
          >
            Agendar consulta
          </div>
          <div style={{ display: "flex", fontSize: 32, color: "#5A665F", marginTop: 26 }}>
            {site}/{t.slug as string}
          </div>
        </div>
      </div>
    ),
    { width: 1080, height: 1920, ...(fonts.length ? { fonts } : {}) }
  );

  const download = new URL(req.url).searchParams.get("descargar");
  if (download) image.headers.set("Content-Disposition", `attachment; filename="lemy-${slug}.png"`);
  image.headers.set("Cache-Control", "public, max-age=300, s-maxage=300");
  return image;
}
