"use server";

import { queueEvent } from "@/lib/analytics-server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { cleanCityInput, ESTADOS, CIUDADES_POR_ESTADO } from "@/lib/ciudades";
import { getOnboardingState, SKIPPABLE_STEPS, type TherapistStepKey } from "@/lib/onboarding";

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

const HEARD = [
  "Psicowork",
  "Google",
  "Instagram",
  "Facebook",
  "TikTok",
  "ChatGPT u otra IA",
  "Búsqueda en Google / internet",
  "Instagram / redes sociales",
  "Recomendación de un(a) amigo(a) o familiar",
  "Recomendación de otro profesional de salud",
  "Recomendación de mi profesional de la salud", // versión para pacientes
  "Otro",
];
const PATIENT_REASONS = [
  "Ansiedad o estrés",
  "Estado de ánimo (tristeza, desánimo)",
  "Pareja o familia",
  "Duelo o una pérdida",
  "Crecimiento personal",
  "Otro",
];
const THERAPIST_REASONS = [
  "Conseguir pacientes nuevos",
  "Organizar mi agenda y mis cobros",
  "Dejar mi plataforma actual",
  "Tener mi perfil profesional en línea",
  "Otro",
];

// Guarda las dos preguntas obligatorias (cómo nos conociste / qué te trajo).
// Paciente: con esto termina el onboarding. Terapeuta: sigue con su perfil.
export async function saveOrigin(formData: FormData) {
  const { supabase, user } = await requireUser();
  const heard = String(formData.get("heard") || "");
  const reason = String(formData.get("reason") || "");
  const isTherapist = formData.get("role") === "therapist";
  if (!HEARD.includes(heard) || !(isTherapist ? THERAPIST_REASONS : PATIENT_REASONS).includes(reason)) {
    redirect("/bienvenida?error=origen");
  }
  // Primera vez que contesta las dos preguntas = registro completado (solo se mide una vez por cuenta).
  const { data: prior } = await supabase.from("profiles").select("how_heard_about_lemy").eq("id", user.id).maybeSingle();
  await supabase.from("profiles").update({ how_heard_about_lemy: heard, visit_reason: reason }).eq("id", user.id);
  if (!prior?.how_heard_about_lemy) await queueEvent("registro_completado", { rol: isTherapist ? "terapeuta" : "paciente" });
  if (!isTherapist) {
    // Ciudad del paciente (para mostrar terapeutas cercanos y avisar al reservar
    // presencial en otra ciudad).
    const pState = String(formData.get("state") || "");
    const rawCity = String(formData.get("city") || "").trim();
    const pCity = (CIUDADES_POR_ESTADO[pState] ?? []).includes(rawCity) ? rawCity : cleanCityInput(rawCity);
    if (!ESTADOS.includes(pState) || pCity.length < 2) redirect("/bienvenida?error=ciudad");
    await supabase.from("profiles").update({ state: pState, city: pCity }).eq("id", user.id);
    await supabase.from("profiles").update({ onboarding_completed_at: new Date().toISOString() }).eq("id", user.id);
    revalidatePath("/dashboard");
    // Si venía de una reserva a medias, regresa a confirmarla (solo rutas internas).
    const next = String(formData.get("next") || "");
    if (next.startsWith("/reservar/continuar")) redirect(next);
    // Si creó la cuenta por otro camino (p. ej. "Crear cuenta" del menú estando en el
    // perfil de un terapeuta), se le regresa ahí: la reserva a medias o el perfil que veía.
    const jar = await cookies();
    const back = decodeURIComponent(jar.get("lemy_volver_a")?.value ?? "");
    if (back) {
      jar.delete("lemy_volver_a");
      if (back.startsWith("/reservar/continuar")) redirect(back);
      if (/^\/[a-z0-9-]+$/i.test(back)) redirect(`${back}#agenda`);
    }
    redirect("/dashboard");
  }
  redirect("/bienvenida");
}

// Perfil básico del terapeuta (lo mínimo para poder avanzar).
export async function saveBasicProfile(formData: FormData) {
  const { supabase, user } = await requireUser();
  const displayName = String(formData.get("display_name") || "").trim();
  const profession = String(formData.get("profession") || "").trim();
  const state = String(formData.get("state") || "");
  const rawCity = String(formData.get("city") || "").trim();
  const city = (CIUDADES_POR_ESTADO[state] ?? []).includes(rawCity) ? rawCity : cleanCityInput(rawCity);
  if (displayName.length < 2 || profession.length < 2 || city.length < 2 || !ESTADOS.includes(state)) {
    redirect("/bienvenida?error=perfil");
  }
  await supabase.from("therapists").update({ display_name: displayName, profession, city, state }).eq("id", user.id);
  // Si la cuenta aún no tiene nombre completo (p. ej. se creó con correo), se usa el nombre profesional.
  const { data: me } = await supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle();
  if (!me?.full_name) await supabase.from("profiles").update({ full_name: displayName }).eq("id", user.id);
  redirect("/bienvenida");
}

export async function skipStep(formData: FormData) {
  const { supabase, user } = await requireUser();
  const step = String(formData.get("step") || "");
  if (!SKIPPABLE_STEPS.includes(step as TherapistStepKey)) redirect("/bienvenida");
  const { data } = await supabase.from("profiles").select("onboarding_skipped").eq("id", user.id).maybeSingle();
  const skipped = new Set((data?.onboarding_skipped as string[] | null) ?? []);
  skipped.add(step);
  await supabase.from("profiles").update({ onboarding_skipped: [...skipped] }).eq("id", user.id);
  redirect("/bienvenida");
}

// Cierra el onboarding (todo hecho, o la persona decide terminar después).
export async function finishOnboarding() {
  const { supabase, user } = await requireUser();
  const state = await getOnboardingState(supabase, user.id);
  if (state?.blocking) redirect("/bienvenida");
  await supabase.from("profiles").update({ onboarding_completed_at: new Date().toISOString() }).eq("id", user.id);
  revalidatePath("/dashboard");
  redirect("/dashboard");
}

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

function normalizeUrl(raw: string): string | null {
  const t = raw.trim();
  if (!t) return null;
  return /^https?:\/\//i.test(t) ? t : `https://${t}`;
}

// Guarda una sección del perfil del terapeuta dentro del asistente. A diferencia
// de saveTherapistProfile (que reemplaza el perfil completo), esta solo toca los
// campos de la sección enviada.
export async function saveOnboardingSection(formData: FormData) {
  const { supabase, user } = await requireUser();
  const section = String(formData.get("section") || "");
  const fail = () => redirect(`/bienvenida?error=campos`);

  if (section === "presentacion") {
    const tagline = String(formData.get("tagline") || "").trim();
    const bio = String(formData.get("bio") || "").trim();
    if (tagline.length < 5 || bio.length < 30) fail();

    const patch: Record<string, unknown> = { tagline, bio };
    const photo = formData.get("photo") as File | null;
    if (photo && photo.size > 0) {
      if (!photo.type.startsWith("image/")) redirect("/bienvenida?error=foto");
      if (photo.size > MAX_PHOTO_BYTES) redirect("/bienvenida?error=foto_grande");
      const ext = photo.name.split(".").pop()?.toLowerCase() || "jpg";
      const path = `${user.id}/foto.${ext}`;
      const { error: upErr } = await supabase.storage
        .from("therapist-photos")
        .upload(path, photo, { upsert: true, contentType: photo.type });
      if (upErr) redirect("/bienvenida?error=foto");
      const { data: pub } = supabase.storage.from("therapist-photos").getPublicUrl(path);
      patch.photo_url = `${pub.publicUrl}?v=${Date.now()}`;
    } else {
      // Sin foto nueva: solo se acepta si ya tenía una.
      const { data: cur } = await supabase.from("therapists").select("photo_url").eq("id", user.id).maybeSingle();
      if (!cur?.photo_url) redirect("/bienvenida?error=foto_falta");
    }
    await supabase.from("therapists").update(patch).eq("id", user.id);
  } else if (section === "enfoque") {
    const specialties = formData.getAll("specialties").map(String);
    const approaches = formData.getAll("approaches").map(String);
    const niches = formData.getAll("client_niches").map(String);
    const therapyTypes = formData.getAll("therapy_types").map(String);
    const checked = formData.getAll("languages").map(String);
    const otros = String(formData.get("languages_otro") || "")
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean);
    const languages = [...checked, ...otros];
    if (!specialties.length || !approaches.length || !niches.length) fail();

    await supabase
      .from("therapists")
      .update({
        client_niches: niches,
        therapy_types: therapyTypes,
        languages: languages.length ? languages : ["Español"],
      })
      .eq("id", user.id);
    await supabase.from("therapist_specialties").delete().eq("therapist_id", user.id);
    await supabase
      .from("therapist_specialties")
      .insert(specialties.map((specialty_id) => ({ therapist_id: user.id, specialty_id })));
    await supabase.from("therapist_approaches").delete().eq("therapist_id", user.id);
    await supabase
      .from("therapist_approaches")
      .insert(approaches.map((approach_id) => ({ therapist_id: user.id, approach_id })));
  } else if (section === "formacion") {
    const license = String(formData.get("professional_license_number") || "").trim();
    const university = String(formData.get("university") || "").trim();
    const year = formData.get("graduation_year") ? Number(formData.get("graduation_year")) : null;
    const gender = String(formData.get("gender") || "").trim() || null;
    if (license.length < 4 || university.length < 2) fail();
    await supabase
      .from("therapists")
      .update({
        professional_license_number: license,
        university,
        graduation_year: year && year > 1950 && year <= new Date().getFullYear() ? year : null,
        gender,
      })
      .eq("id", user.id);
  } else if (section === "modalidad") {
    const online = formData.get("is_online_available") === "on";
    const inPerson = formData.get("is_in_person_available") === "on";
    const address = inPerson ? String(formData.get("address") || "").trim() || null : null;
    // Servicios adicionales con su propio precio y duración (misma regla que el
    // panel: precio > 0 y duración 30/45/60). Solo se tocan si la tabla se abrió.
    const hasServices = formData.get("has_services") === "1";
    const serviceRows = hasServices
      ? formData
          .getAll("service_ids")
          .map(String)
          .map((service_id) => ({
            therapist_id: user.id,
            service_id,
            price: Number(formData.get(`price_${service_id}`)),
            duration_min: Number(formData.get(`duration_${service_id}`)),
          }))
          .filter((r) => r.price > 0 && [30, 45, 60].includes(r.duration_min))
      : [];
    // Si dejó vacío el precio general pero puso precios en sus servicios, el precio
    // que se muestra en su tarjeta es el más bajo de ellos.
    let priceMin = Number(formData.get("price_min"));
    if (!(priceMin > 0) && serviceRows.length) priceMin = Math.min(...serviceRows.map((r) => r.price));
    if ((!online && !inPerson) || !(priceMin > 0)) fail();
    if (inPerson && !address) fail();
    await supabase
      .from("therapists")
      .update({
        is_online_available: online,
        is_in_person_available: inPerson,
        address,
        price_min: priceMin,
        price_max: null,
        // Se publica sola en cuanto el equipo verifique el perfil (la verificación
        // y la prueba/plan siguen siendo requisito, ver políticas de visibilidad).
        is_published: formData.get("is_published") === "on",
      })
      .eq("id", user.id);

    if (hasServices) {
      await supabase.from("therapist_services").delete().eq("therapist_id", user.id);
      if (serviceRows.length) await supabase.from("therapist_services").insert(serviceRows);
    }
  } else if (section === "redes") {
    // El WhatsApp es obligatorio (con al menos 10 dígitos).
    const wa = String(formData.get("whatsapp_public") || "").replace(/\D/g, "");
    if (wa.length < 10) redirect("/bienvenida?error=redes");
    // El mismo número sirve para que Lemy se comunique con el terapeuta.
    await supabase.from("profiles").update({ phone: String(formData.get("whatsapp_public") || "").trim() }).eq("id", user.id);
    await supabase
      .from("therapists")
      .update({
        instagram_url: normalizeUrl(String(formData.get("instagram_url") || "")),
        facebook_url: normalizeUrl(String(formData.get("facebook_url") || "")),
        tiktok_url: normalizeUrl(String(formData.get("tiktok_url") || "")),
        whatsapp_public: String(formData.get("whatsapp_public") || "").trim() || null,
        booking_policy_url: normalizeUrl(String(formData.get("booking_policy_url") || "")),
      })
      .eq("id", user.id);
  } else {
    redirect("/bienvenida");
  }

  revalidatePath("/dashboard");
  revalidatePath("/buscar");
  redirect("/bienvenida");
}

// Disponibilidad completa desde el asistente: reemplaza TODOS los bloques
// semanales por los que llegan del editor (uno o varios por día) y guarda la
// duración de sesión, el descanso y la ventana de reserva. Primero inserta lo
// nuevo y solo después borra lo anterior, para no perder nada si algo falla.
export async function saveOnboardingAvailability(formData: FormData) {
  const { supabase, user } = await requireUser();
  const bad = () => redirect("/bienvenida?error=horario");

  let parsed: Record<string, { start: string; end: string }[]>;
  try {
    parsed = JSON.parse(String(formData.get("schedule") || "{}"));
  } catch {
    return bad();
  }

  const rows: { therapist_id: string; day_of_week: number; start_time: string; end_time: string; is_recurring: boolean }[] = [];
  for (const [dayKey, blocks] of Object.entries(parsed)) {
    const day = Number(dayKey);
    if (!Number.isInteger(day) || day < 0 || day > 6 || !Array.isArray(blocks)) return bad();
    const clean = blocks
      .map((b) => ({ start: String(b.start || "").slice(0, 5), end: String(b.end || "").slice(0, 5) }))
      .filter((b) => /^\d{2}:\d{2}$/.test(b.start) && /^\d{2}:\d{2}$/.test(b.end));
    if (clean.length !== blocks.length) return bad();
    clean.sort((a, b) => a.start.localeCompare(b.start));
    for (let i = 0; i < clean.length; i++) {
      if (clean[i].start >= clean[i].end) return bad();
      if (i > 0 && clean[i].start < clean[i - 1].end) return bad(); // se encimarían
      rows.push({ therapist_id: user.id, day_of_week: day, start_time: clean[i].start, end_time: clean[i].end, is_recurring: true });
    }
  }
  if (rows.length === 0) return bad();

  const duration = Number(formData.get("session_duration_min"));
  const buffer = Number(formData.get("buffer_min"));
  const leadAmount = Number(formData.get("booking_lead_amount"));
  const leadUnit = String(formData.get("booking_lead_unit") || "dias");
  const maxAmount = Number(formData.get("booking_max_amount"));
  const maxUnit = String(formData.get("booking_max_unit") || "meses");
  const leadDays = leadAmount * (leadUnit === "horas" ? 1 / 24 : leadUnit === "semanas" ? 7 : leadUnit === "meses" ? 30 : 1);
  const maxDays = maxAmount * (maxUnit === "semanas" ? 7 : maxUnit === "meses" ? 30 : 1);
  if (
    ![30, 45, 50, 60, 75, 90].includes(duration) ||
    ![0, 10, 15, 30, 60].includes(buffer) ||
    !(leadAmount >= 0 && leadAmount <= 30) ||
    !["horas", "dias", "semanas", "meses"].includes(leadUnit) ||
    leadDays > 365 ||
    !(maxAmount >= 1 && maxAmount <= 90) ||
    !["dias", "semanas", "meses"].includes(maxUnit) ||
    maxDays > 365
  ) {
    return bad();
  }

  const { data: old } = await supabase
    .from("availability_slots")
    .select("id")
    .eq("therapist_id", user.id)
    .eq("is_recurring", true);

  const { error: insertError } = await supabase.from("availability_slots").insert(rows);
  if (insertError) {
    console.error("saveOnboardingAvailability: no se pudo guardar", { userId: user.id, error: insertError.message });
    return bad();
  }
  const oldIds = (old ?? []).map((r) => r.id as string);
  if (oldIds.length) await supabase.from("availability_slots").delete().in("id", oldIds).eq("therapist_id", user.id);

  await supabase
    .from("therapists")
    .update({
      session_duration_min: duration,
      buffer_min: buffer,
      booking_lead_amount: leadAmount,
      booking_lead_unit: leadUnit,
      booking_max_amount: maxAmount,
      booking_max_unit: maxUnit,
    })
    .eq("id", user.id);

  revalidatePath("/dashboard");
  redirect("/bienvenida");
}
