import { TrackSearch } from "@/components/track-search";
import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { Button } from "@/components/ui/button";
import { Pill } from "@/components/ui/pill";
import { TherapistCard, type TherapistCardData } from "@/components/therapist-card";
import { QuizFloatingTab } from "@/components/quiz-floating-tab";
import { createClient } from "@/lib/supabase/server";
import { OTRA_CIUDAD, sameCity } from "@/lib/ciudades";
import { SHOW_EDUCATIONAL_VIDEOS } from "@/lib/feature-flags";
import {
  getCachedPublishedTherapists,
  getCachedRatings,
  getCachedSpecialties,
  getCachedVideoRows,
  type PublicTherapist,
} from "@/lib/catalogo-publico";

// Buscador con filtros — corazón del diferenciador.
// Filtros (texto libre + especialidad) se resuelven por query params, así el
// resultado siempre es enlazable y funciona sin JavaScript en el cliente.

type Specialty = { slug: string; nombre_coloquial: string };

// (2026-11-15) Los datos del directorio (especialidades, terapeutas, reseñas,
// videos) ahora salen de lib/catalogo-publico.ts, guardados 5 minutos, en vez
// de consultar Supabase en cada visita — un rastreador llegó a pedir esta
// página ~465 mil veces en una semana. Ver el comentario de ese archivo.

type EducationalVideo = { id: string; title: string; platform: string; url: string };

// Los videos se relacionan con especialidades vía una tabla puente (un video
// puede hablar de varios temas). Se traen todos una vez (cacheados) y aquí se
// filtran los que tocan las especialidades elegidas, los 3 más recientes.
async function getVideosForSpecialties(specialtyIds: string[]): Promise<EducationalVideo[]> {
  const rows = await getCachedVideoRows();
  return rows
    .filter((v) =>
      (v.educational_content_specialties ?? []).some((es) => specialtyIds.includes(es.specialty_id))
    )
    .slice(0, 3)
    .map((v) => ({ id: v.id, title: v.title, platform: v.platform, url: v.url }));
}

// Las pills ahora son acumulativas (2026-10-09): cada clic suma o quita una
// especialidad de la lista (?especialidad=ansiedad,duelo). Entre más
// específico es lo que la persona siente, más específica la sugerencia.
// El texto de la barra sigue siendo independiente: al tocar una pill se
// limpia (la barra se vuelve a montar vacía, ver `key` del input), y al
// buscar por texto se limpian las pills — así nunca se queda en la barra
// una palabra que ya no está filtrando nada.
function parseSlugs(raw: string): string[] {
  return [...new Set(raw.split(",").map((x) => x.trim()).filter(Boolean))];
}

function pillHref(selected: string[], toggleSlug: string) {
  if (!toggleSlug) return "/buscar";
  const next = selected.includes(toggleSlug)
    ? selected.filter((x) => x !== toggleSlug)
    : [...selected, toggleSlug];
  return next.length ? `/buscar?especialidad=${next.map(encodeURIComponent).join(",")}` : "/buscar";
}

// Cada especialidad filtrada es una URL propia e indexable — el título y la
// descripción cambian según lo que se busque, en el mismo lenguaje coloquial
// que usa la gente real al buscar en Google (no jerga clínica).
// Lugar que se nombra en el título y la descripción: la ciudad que la persona está
// buscando (?ciudad=...) o, si no hay, "México". Nunca se fija una ciudad en el código.
function placeFromParam(raw: string | undefined): string {
  const c = (raw ?? "").trim().replace(/\s+/g, " ").slice(0, 60);
  return c && c.toLowerCase() !== "todas" ? c : "México";
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ especialidad?: string; ciudad?: string }>;
}): Promise<Metadata> {
  const { especialidad = "", ciudad: ciudadParam } = await searchParams;
  const place = placeFromParam(ciudadParam);
  const slugs = parseSlugs(especialidad);
  if (slugs.length === 0) {
    return {
      title: `Buscar terapeuta en ${place}`,
      description: `Filtra terapeutas verificados en ${place} por lo que necesitas trabajar: ansiedad, pareja, duelo, autoestima y más.`,
    };
  }

  const catalog = await getCachedSpecialties();

  // Combinaciones de varias especialidades: útiles para la persona, pero no
  // para Google (serían miles de URLs casi idénticas) — noindex, y el título
  // simplemente las nombra.
  if (slugs.length > 1) {
    const names = catalog.filter((x) => slugs.includes(x.slug)).map((x) => x.nombre_coloquial);
    return {
      title: `Terapeuta para ${names.join(" + ").toLowerCase()} en ${place}`,
      robots: { index: false, follow: true },
    };
  }

  const specialty = catalog.find((x) => x.slug === slugs[0]);

  if (!specialty) return { title: `Buscar terapeuta en ${place}` };

  return {
    title: `Terapeuta para ${specialty.nombre_coloquial.toLowerCase()} en ${place}`,
    description:
      specialty.descripcion_coloquial ??
      `Encuentra terapeutas verificados en ${place} especializados en ${specialty.nombre_coloquial.toLowerCase()}.`,
  };
}

export default async function BuscarPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; especialidad?: string; ciudad?: string }>;
}) {
  const { q = "", especialidad = "", ciudad: ciudadParam } = await searchParams;

  // Ciudad del visitante: la que eligió en el filtro o, si ya inició sesión, la de
  // su cuenta. "Todas" (ciudad=todas) desactiva el filtro.
  let ciudad = ciudadParam && ciudadParam !== "todas" ? ciudadParam : "";
  if (!ciudadParam) {
    try {
      const sb = await createClient();
      const {
        data: { user },
      } = await sb.auth.getUser();
      if (user) {
        const { data: me } = await sb.from("profiles").select("city").eq("id", user.id).maybeSingle();
        ciudad = (me?.city as string | null) ?? "";
      }
    } catch {
      /* sin sesión: sin filtro */
    }
  }
  const [specialties, rawList, ratingsById] = await Promise.all([
    getCachedSpecialties(),
    getCachedPublishedTherapists(),
    getCachedRatings(),
  ]);

  const selectedSlugs = parseSlugs(especialidad).filter((slug) => specialties.some((s) => s.slug === slug));
  const activeSpecialties = specialties.filter((s) => selectedSlugs.includes(s.slug));

  const videos =
    activeSpecialties.length > 0
      ? await getVideosForSpecialties(activeSpecialties.map((s) => s.id))
      : null;

  const therapists = rawList.map((t: PublicTherapist) => {
    const specs = (t.therapist_specialties ?? [])
      .map((ts) => ts.specialty)
      .filter((s): s is Specialty => Boolean(s));
    const rating = ratingsById.get(t.id);

    const card: TherapistCardData & { specialtySlugs: string[] } = {
      slug: t.slug,
      display_name: t.display_name,
      tagline: t.tagline,
      city: t.city,
      price_min: t.price_min,
      price_max: t.price_max,
      is_online_available: t.is_online_available,
      is_in_person_available: t.is_in_person_available,
      photo_url: t.photo_url,
      verified: t.verification_status === "verified",
      specialties: specs.map((s) => s.nombre_coloquial),
      specialtySlugs: specs.map((s) => s.slug),
      avgRating: rating?.avg ?? 0,
      reviewsCount: rating?.count ?? 0,
    };
    return card;
  });

  const term = q.trim().toLowerCase();
  // Con varias pills: se muestra quien coincide con AL MENOS una, ordenado de
  // mayor a menor número de coincidencias — así más pills = sugerencia más
  // precisa arriba, sin quedarse en cero resultados mientras el directorio
  // es chico. (Para exigir TODAS las pills, cambiar `>= 1` por
  // `=== selectedSlugs.length`.)
  const matchCount = (t: { specialtySlugs: string[] }) =>
    selectedSlugs.filter((slug) => t.specialtySlugs.includes(slug)).length;

  const filtered = therapists
    .filter((t) => {
    const matchesEspecialidad = selectedSlugs.length === 0 || matchCount(t) >= 1;
    const matchesQ =
      !term ||
      t.display_name.toLowerCase().includes(term) ||
      (t.tagline ?? "").toLowerCase().includes(term) ||
      (t.city ?? "").toLowerCase().includes(term) ||
      t.specialties.some((s) => s.toLowerCase().includes(term));
    // Ciudad: en línea sale siempre; presencial solo si es de la ciudad elegida.
    const matchesCiudad =
      !ciudad ||
      t.is_online_available ||
      (ciudad !== OTRA_CIUDAD && t.is_in_person_available && sameCity(t.city, ciudad));
    return matchesEspecialidad && matchesQ && matchesCiudad;
    })
    .sort((a, b) => matchCount(b) - matchCount(a));

  // Ciudades con terapeutas presenciales (para el menú del filtro).
  const ciudadesConPresencial = Array.from(
    new Map(
      rawList
        .filter((t: PublicTherapist) => t.is_in_person_available && t.city)
        .map((t: PublicTherapist) => [t.city as string, t.city as string])
    ).values()
  ).sort((a, b) => a.localeCompare(b, "es"));

  return (
    <>
      <SiteHeader />
      <QuizFloatingTab />

      <main>
        <TrackSearch motivo={selectedSlugs.length ? selectedSlugs.join(",") : q.trim() ? "texto_libre" : ""} />
        <section className="px-6 pb-10 pt-16 sm:px-8 md:pt-20">
          <div className="mx-auto max-w-[1180px]">
            <p className="font-mono text-[0.72rem] uppercase tracking-[0.14em] text-rose-deep">Directorio</p>
            <h1 className="mt-2.5 font-display text-[2rem] font-medium leading-[1.12] text-forest sm:text-[2.6rem]">
              Encuentra a quien sí va a <em className="not-italic italic text-rose-deep">escucharte</em>
            </h1>
            <p className="mt-3.5 max-w-[560px] text-[1.02rem] text-[#3E4B44]">
              Filtra por lo que necesitas trabajar. Cada perfil incluye formación, enfoque y modalidad. Todos los terapeutas del directorio están verificados: revisamos su cédula, identificación y título antes de publicarlos.
            </p>

            <form
              action="/buscar"
              className="mt-8 flex max-w-[520px] gap-2 rounded-full border border-line bg-card py-1.5 pl-5 pr-1.5 shadow-[var(--shadow-signature)]"
            >
              <input
                type="text"
                name="q"
                // key: al cambiar la búsqueda o las pills, el input se vuelve a
                // montar — sin esto, en navegación del lado del cliente
                // conservaba lo escrito antes ("Duelo") aunque ya se hubiera
                // elegido otra pill.
                key={`${q}|${especialidad}`}
                defaultValue={q}
                placeholder="¿Qué te gustaría trabajar? Ej. ansiedad, pareja…"
                className="flex-1 bg-transparent text-[0.98rem] text-ink outline-none placeholder:text-[#8B978F]"
              />
              <Button type="submit" variant="primary">
                Buscar
              </Button>
            </form>

            <form action="/buscar" className="mt-5 flex flex-wrap items-center gap-2.5">
              {q && <input type="hidden" name="q" value={q} />}
              {especialidad && <input type="hidden" name="especialidad" value={especialidad} />}
              <label className="text-[0.85rem] text-[#42504A]" htmlFor="ciudad">
                ¿Dónde estás?
              </label>
              <select
                id="ciudad"
                name="ciudad"
                defaultValue={ciudad || "todas"}
                className="rounded-full border border-line bg-card px-4 py-2 text-[0.85rem] text-forest"
              >
                <option value="todas">Todas (mostrar todos)</option>
                {ciudadesConPresencial.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
                <option value={OTRA_CIUDAD}>Otra ciudad (solo en línea)</option>
              </select>
              <Button type="submit" variant="ghost">
                Aplicar
              </Button>
            </form>
            {ciudad && (
              <p className="mt-2 text-[0.8rem] text-[#7C877F]">
                {ciudad === OTRA_CIUDAD
                  ? "Mostrando terapeutas que atienden en línea."
                  : `Mostrando terapeutas en línea y terapeutas con consulta presencial en ${ciudad}.`}
              </p>
            )}

            <div className="mt-5 flex flex-wrap gap-2.5">
              <Pill href={pillHref([], "")} active={selectedSlugs.length === 0}>
                Todos
              </Pill>
              {/* Aparece solo cuando hay pills elegidas: quita todas de un clic. */}
              {selectedSlugs.length > 0 && (
                <Pill href={pillHref([], "")} tone="accent">
                  Limpiar ({selectedSlugs.length}) ✕
                </Pill>
              )}
              {(specialties ?? []).map((s) => (
                <Pill key={s.slug} href={pillHref(selectedSlugs, s.slug)} active={selectedSlugs.includes(s.slug)}>
                  {s.nombre_coloquial}
                </Pill>
              ))}
            </div>
          </div>
        </section>

        <section className="py-12 md:py-16">
          <div className="mx-auto max-w-[1180px] px-6 sm:px-8">
            {SHOW_EDUCATIONAL_VIDEOS && activeSpecialties.length > 0 && videos && videos.length > 0 && (
              <div className="mb-11">
                <p className="mb-3 font-mono text-[0.72rem] uppercase tracking-[0.14em] text-rose-deep">
                  Antes de agendar
                </p>
                <h2 className="mb-5 font-display text-[1.3rem] text-forest">
                  Entiende mejor cómo te sientes
                </h2>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  {videos.map((v) => (
                    <a
                      key={v.id}
                      href={v.url}
                      target="_blank"
                      rel="noreferrer"
                      className="signature-corner rounded-[20px] border border-line bg-card p-5 transition-all duration-200 hover:-translate-y-1 hover:shadow-[var(--shadow-signature)]"
                    >
                      <span className="font-mono text-[0.7rem] uppercase tracking-[0.08em] text-rose-deep">
                        {v.platform}
                      </span>
                      <p className="mt-2 text-[0.92rem] text-forest">{v.title}</p>
                      <p className="mt-3 text-[0.82rem] font-semibold text-forest">Ver video ↗</p>
                    </a>
                  ))}
                </div>
              </div>
            )}

            <p className="mb-6 text-[0.9rem] text-[#5A665F]">
              {filtered.length} {filtered.length === 1 ? "terapeuta encontrado" : "terapeutas encontrados"}
            </p>

            {filtered.length === 0 ? (
              <div className="signature-corner rounded-[28px] border border-line bg-card p-10 text-center">
                <p className="font-display text-[1.3rem] text-forest">No encontramos nada con esas búsqueda.</p>
                <p className="mx-auto mt-2.5 max-w-[440px] text-[0.95rem] text-[#42504A]">
                  Usa otras palabras para describir lo que sientes, o usa nuestro{" "}
                  <Link href="/test" className="font-semibold text-rose-deep underline">
                    Test de afinidad
                  </Link>
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {filtered.map((t, i) => (
                  <div key={t.slug}>
                    {selectedSlugs.length > 1 && (
                      <p className="mb-2 pl-1 font-mono text-[0.7rem] text-rose-deep">
                        Coincide con {matchCount(t)} de {selectedSlugs.length}
                      </p>
                    )}
                    <TherapistCard t={t} index={i} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </main>

      <SiteFooter />
    </>
  );
}
