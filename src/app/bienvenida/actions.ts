"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getOnboardingState } from "@/lib/onboarding";

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

const HEARD = [
  "Búsqueda en Google / internet",
  "Instagram / redes sociales",
  "Recomendación de un(a) amigo(a) o familiar",
  "Recomendación de otro profesional de salud",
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
  await supabase.from("profiles").update({ how_heard_about_lemy: heard, visit_reason: reason }).eq("id", user.id);
  if (!isTherapist) {
    await supabase.from("profiles").update({ onboarding_completed_at: new Date().toISOString() }).eq("id", user.id);
    revalidatePath("/dashboard");
    // Si venía de una reserva a medias, regresa a confirmarla (solo rutas internas).
    const next = String(formData.get("next") || "");
    redirect(next.startsWith("/reservar/continuar") ? next : "/dashboard");
  }
  redirect("/bienvenida");
}

// Perfil básico del terapeuta (lo mínimo para poder avanzar).
export async function saveBasicProfile(formData: FormData) {
  const { supabase, user } = await requireUser();
  const displayName = String(formData.get("display_name") || "").trim();
  const profession = String(formData.get("profession") || "").trim();
  const city = String(formData.get("city") || "").trim();
  if (displayName.length < 2 || profession.length < 2 || city.length < 2) redirect("/bienvenida?error=perfil");
  await supabase.from("therapists").update({ display_name: displayName, profession, city }).eq("id", user.id);
  redirect("/bienvenida");
}

export async function skipStep(formData: FormData) {
  const { supabase, user } = await requireUser();
  const step = String(formData.get("step") || "");
  if (!["google", "plan"].includes(step)) redirect("/bienvenida");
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
