"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";

// El paciente captura (o borra) su fecha de nacimiento para recibir la felicitación de Lemy.
// Es opcional. Se guarda con el cliente de servicio, pero solo en la fila de quien llama.
export async function savePatientBirthDate(formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const raw = String(formData.get("birth_date") || "").trim();
  let value: string | null = null;
  if (raw) {
    const ok = /^\d{4}-\d{2}-\d{2}$/.test(raw);
    const t = ok ? Date.parse(`${raw}T12:00:00Z`) : NaN;
    if (!ok || Number.isNaN(t) || t > Date.now() || t < Date.parse("1900-01-01T00:00:00Z")) {
      redirect("/dashboard?cumple=error");
    }
    value = raw;
  }

  const db = createServiceClient();
  await db.from("patients").update({ birth_date: value }).eq("id", user.id);
  revalidatePath("/dashboard");
  redirect(`/dashboard?cumple=${value ? "ok" : "borrado"}`);
}
