import type { SupabaseClient } from "@supabase/supabase-js";
import { hasGestionaPlan } from "@/lib/plan-features";
import { tutorialUrl } from "@/content/tutoriales";
import type { ChecklistItem } from "@/lib/notifications/lifecycle-templates";

// Checklist de activación (etapa 3 del onboarding): lo que sigue DESPUÉS de configurar la cuenta.
// Todo se calcula con datos reales, así que cada paso se marca solo al completarse.
// Pasos: compartir enlace, conectar Google Calendar, invitar pacientes y (solo plan Gestiona) cobros
// con tarjeta. Los videos aparecen cuando se agrega su URL en src/content/tutoriales.ts.
// ¿Se registró con Google? Solo a esas cuentas se les pide conectar Google Calendar en el checklist.
export function isGoogleAccount(user: { app_metadata?: { provider?: string; providers?: string[] } | null } | null | undefined): boolean {
  const meta = user?.app_metadata;
  return meta?.provider === "google" || Boolean(meta?.providers?.includes("google"));
}

export async function getActivationChecklist(supabase: SupabaseClient, therapistId: string, isGoogleUser: boolean): Promise<ChecklistItem[]> {
  const [{ data: t }, { count: patients }, { count: invitations }] = await Promise.all([
    supabase
      .from("therapists")
      .select("link_shared_at, google_calendar_connected, subscription_plan, subscription_status, stripe_connect_details_submitted")
      .eq("id", therapistId)
      .maybeSingle(),
    supabase.from("therapist_patients").select("patient_id", { count: "exact", head: true }).eq("therapist_id", therapistId),
    supabase.from("patient_invitations").select("patient_id", { count: "exact", head: true }).eq("therapist_id", therapistId),
  ]);
  const gestiona = hasGestionaPlan(t?.subscription_plan as string | null, t?.subscription_status as string | null);

  const items: ChecklistItem[] = [];
  if (isGoogleUser) {
    items.push({
      key: "conectar-calendar",
      label: "Conecta tu Google Calendar",
      hint: "Tus citas se crean con su evento y enlace de Meet, y evitas empalmes con tu agenda.",
      done: Boolean(t?.google_calendar_connected),
      href: "https://lemy.mx/dashboard?tab=perfil",
      videoUrl: tutorialUrl("conectar-calendar"),
    });
  }
  items.push(
    {
      key: "compartir-enlace",
      label: "Comparte tu enlace",
      hint: "Mándalo por WhatsApp o ponlo en tus redes: es lo que más acerca tu primera cita.",
      done: Boolean(t?.link_shared_at),
      href: "https://lemy.mx/dashboard",
      videoUrl: tutorialUrl("compartir-enlace"),
    },
    {
      key: "invitar-pacientes",
      label: "Invita a tus pacientes",
      hint: "Por correo, WhatsApp o importando tu lista de otra agenda.",
      done: (patients ?? 0) > 0 || (invitations ?? 0) > 0,
      href: "https://lemy.mx/dashboard/pacientes",
      videoUrl: tutorialUrl("invitar-pacientes"),
    }
  );
  if (gestiona) {
    items.push({
      key: "cobros-tarjeta",
      label: "Activa los cobros con tarjeta",
      hint: "Tus pacientes pagan al agendar y tú recibes el depósito directo.",
      done: Boolean(t?.stripe_connect_details_submitted),
      href: "https://lemy.mx/dashboard?tab=pagos",
      videoUrl: tutorialUrl("cobros-tarjeta"),
    });
  }
  return items;
}
