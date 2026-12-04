import { ImageResponse } from "next/og";
import { createServiceClient } from "@/lib/supabase/service";

export const dynamic = "force-dynamic";

// Imagen vertical (1080×1920, formato historias de Instagram/Facebook/TikTok) con la tarjeta
// pública del terapeuta: foto, insignia de verificado, calificación, frase, ubicación y botón de agendar.
// Solo usa datos que ya son públicos en su perfil.
const FOREST = "#21382B";
const ROSE = "#C1786A";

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

  const [{ data: reviews }, { count: sessions }, photo] = await Promise.all([
    supabase.from("reviews").select("rating").eq("therapist_id", t.id).eq("is_published", true),
    supabase
      .from("appointments")
      .select("id", { count: "exact", head: true })
      .eq("therapist_id", t.id)
      .in("status", ["confirmed", "completed"])
      .lte("scheduled_at", new Date().toISOString()),
    photoDataUrl(t.photo_url as string | null),
  ]);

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
      <div style={{ fontSize: 64, color: FOREST }}>{value}</div>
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
        }}
      >
        <div style={{ display: "flex", fontSize: 54, color: "#F2F5EF", marginBottom: 50, letterSpacing: 2 }}>Lemy</div>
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
          <div style={{ display: "flex", fontSize: 80, color: FOREST, marginTop: 44, textAlign: "center" }}>{name}</div>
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
    { width: 1080, height: 1920 }
  );

  const download = new URL(req.url).searchParams.get("descargar");
  if (download) image.headers.set("Content-Disposition", `attachment; filename="lemy-${slug}.png"`);
  image.headers.set("Cache-Control", "public, max-age=300, s-maxage=300");
  return image;
}
