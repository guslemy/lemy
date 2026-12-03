"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { ensurePatientShell } from "@/lib/supabase/ensure-patient";
import { isValidName, isValidPhone } from "@/lib/supabase/profile-completeness";

// Guarda nombre + teléfono del paciente y, si venía de intentar reservar una
// cita (next_slug/next_scheduled_at en el formulario), retoma esa reserva
// exacta sin que la persona tenga que volver a elegir fecha y hora.
export async function saveProfileAndContinue(formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const fullName = String(formData.get("full_name") || "").trim();
  const phone = String(formData.get("phone") || "").trim();
  const nextSlug = String(formData.get("next_slug") || "");
  const nextScheduledAt = String(formData.get("next_scheduled_at") || "");
  const nextModality = formData.get("next_modality") === "presencial" ? "presencial" : "online";
  const nextPaymentMethod = formData.get("next_payment_method") === "card" ? "card" : "cash";
  const nextServiceId = String(formData.get("next_service_id") || "") || null;
  const wizardNextRaw = String(formData.get("next") || "");
  const wizardNext = wizardNextRaw.startsWith("/bienvenida") ? wizardNextRaw : "";

  if (!isValidName(fullName) || !isValidPhone(phone)) {
    const params = new URLSearchParams({
      error: "1",
      ...(nextSlug ? { next_slug: nextSlug } : {}),
      ...(nextScheduledAt ? { next_scheduled_at: nextScheduledAt } : {}),
      ...(nextSlug ? { next_modality: nextModality } : {}),
      ...(nextServiceId ? { next_service_id: nextServiceId } : {}),
      ...(wizardNext ? { next: wizardNext } : {}),
    });
    redirect(`/completar-perfil?${params.toString()}`);
  }

  await supabase.from("profiles").update({ full_name: fullName, phone }).eq("id", user.id);

  // Permiso de WhatsApp: solo se registra si la persona marcó la casilla. Si no
  // la marca, no se toca (no se le quita un permiso que ya hubiera dado desde
  // su panel). Aparte del update de arriba a propósito: si la migración 0045
  // aún no está corrida, esto falla solo sin romper el guardado.
  if (formData.get("whatsapp_opt_in") === "on") {
    await supabase
      .from("profiles")
      .update({ whatsapp_opt_in: true, whatsapp_opt_in_at: new Date().toISOString() })
      .eq("id", user.id);
  }

  await ensurePatientShell(supabase, user.id);

  // (2026-12-03) Antes aquí la cita se creaba sola al guardar nombre y teléfono,
  // sin que la persona confirmara nada. Ahora se le lleva a la pantalla de
  // confirmación (/reservar/continuar), que además pasa antes por el onboarding.
  if (nextSlug && nextScheduledAt) {
    const params = new URLSearchParams({
      slug: nextSlug,
      scheduled_at: nextScheduledAt,
      modality: nextModality,
      payment_method: nextPaymentMethod,
      ...(nextServiceId ? { service_id: nextServiceId } : {}),
    });
    redirect(`/reservar/continuar?${params.toString()}`);
  }

  revalidatePath("/dashboard");
  if (wizardNext) redirect(wizardNext);
  redirect("/dashboard?perfil_completo=1");
}
