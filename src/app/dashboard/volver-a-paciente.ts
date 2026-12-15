"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { revertEmptyTherapistToPatient } from "@/lib/revert-therapist";

// Autoservicio: quien se activó como terapeuta por error (y aún no ha construido nada) vuelve a
// ser paciente con un clic, desde el asistente de bienvenida. Si ya hizo algo, no se borra nada.
export async function switchBackToPatient() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const res = await revertEmptyTherapistToPatient(user.id);
  revalidatePath("/dashboard");
  redirect(res.ok ? "/bienvenida?rol=paciente" : "/dashboard");
}
