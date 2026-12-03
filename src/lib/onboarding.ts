import type { SupabaseClient } from "@supabase/supabase-js";

// Estado del onboarding calculado a partir de los datos reales (no de un
// contador guardado): así funciona igual en cualquier dispositivo y la barra
// de progreso de la etapa 3 podrá reutilizarlo.

export type TherapistStepKey = "origen" | "perfil" | "google" | "disponibilidad" | "plan" | "verificacion";

export type OnboardingStep = {
  key: TherapistStepKey;
  label: string;
  optional: boolean;
  done: boolean;
};

export type OnboardingState = {
  completed: boolean;
  role: "patient" | "therapist" | "admin";
  // Paciente: ¿ya respondió las 2 preguntas?
  patientAnswered: boolean;
  steps: OnboardingStep[]; // solo terapeutas
  // Falta algo obligatorio ANTES de poder usar el panel (origen + perfil básico).
  blocking: boolean;
  nextStep: OnboardingStep | null;
  doneCount: number;
  totalCount: number;
};

export async function getOnboardingState(supabase: SupabaseClient, userId: string): Promise<OnboardingState | null> {
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("role, onboarding_completed_at, onboarding_skipped, how_heard_about_lemy, visit_reason")
    .eq("id", userId)
    .maybeSingle();
  // Si la migración 0058 aún no corre (o no hay perfil), no se bloquea a nadie.
  if (error || !profile) return null;

  const role = profile.role as OnboardingState["role"];
  const skipped = new Set((profile.onboarding_skipped as string[] | null) ?? []);
  const completed = Boolean(profile.onboarding_completed_at);
  const patientAnswered = Boolean(profile.how_heard_about_lemy) && Boolean(profile.visit_reason);

  if (role !== "therapist") {
    return {
      completed,
      role,
      patientAnswered,
      steps: [],
      blocking: !completed && role === "patient",
      nextStep: null,
      doneCount: 0,
      totalCount: 0,
    };
  }

  const [{ data: t }, { count: slots }, { data: creds }] = await Promise.all([
    supabase
      .from("therapists")
      .select(
        "display_name, profession, city, google_calendar_connected, subscription_status, trial_ends_at, verification_status"
      )
      .eq("id", userId)
      .maybeSingle(),
    supabase.from("availability_slots").select("id", { count: "exact", head: true }).eq("therapist_id", userId),
    supabase.from("therapist_credentials").select("tipo").eq("therapist_id", userId).in("tipo", ["cedula", "identificacion"]),
  ]);

  const docTypes = new Set((creds ?? []).map((c) => c.tipo as string));
  const hasPlan = ["active", "trialing", "past_due"].includes((t?.subscription_status as string) ?? "");

  const steps: OnboardingStep[] = [
    { key: "origen", label: "Cuéntanos cómo llegaste", optional: false, done: Boolean(profile.how_heard_about_lemy) && Boolean(profile.visit_reason) },
    { key: "perfil", label: "Tu perfil básico", optional: false, done: Boolean(t?.display_name) && Boolean(t?.profession) && Boolean(t?.city) },
    { key: "google", label: "Conectar Google Calendar", optional: true, done: Boolean(t?.google_calendar_connected) || skipped.has("google") },
    { key: "disponibilidad", label: "Tu disponibilidad", optional: false, done: (slots ?? 0) > 0 },
    { key: "plan", label: "Elegir un plan", optional: true, done: hasPlan || skipped.has("plan") },
    {
      key: "verificacion",
      label: "Verificar tu identidad profesional",
      optional: false,
      done: t?.verification_status === "verified" || (docTypes.has("cedula") && docTypes.has("identificacion")),
    },
  ];

  const nextStep = steps.find((s) => !s.done) ?? null;
  // El terapeuta no puede salirse del asistente hasta terminar todos los pasos
  // (los opcionales se pueden omitir dentro del propio asistente).
  const blocking = !completed && nextStep !== null;

  return {
    completed,
    role,
    patientAnswered,
    steps,
    blocking,
    nextStep,
    doneCount: steps.filter((s) => s.done).length,
    totalCount: steps.length,
  };
}
