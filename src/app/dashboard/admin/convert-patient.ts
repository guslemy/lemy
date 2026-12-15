"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { logAdminAction } from "@/lib/admin-audit";
import { revertEmptyTherapistToPatient } from "@/lib/revert-therapist";

// Admin: convierte a paciente una cuenta de terapeuta sin nada construido (ver revert-therapist.ts).
export async function convertToPatient(userId: string): Promise<{ ok: boolean; message: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "No autorizado." };
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (me?.role !== "admin") return { ok: false, message: "No autorizado." };
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) return { ok: false, message: "Cuenta no válida." };

  const res = await revertEmptyTherapistToPatient(userId);
  if (res.ok) {
    await logAdminAction({ actorId: user.id, action: "convert_to_patient", targetId: userId });
    revalidatePath("/dashboard/admin");
  }
  return res;
}
