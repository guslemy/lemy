import { createServiceClient } from "@/lib/supabase/service";

// Regresa a "paciente" una cuenta que se activó como terapeuta pero NO ha construido nada
// (caso real: personas que tocaron "Soy terapeuta" sin querer o solo para probar, y luego
// usaron Lemy como pacientes). Por seguridad solo procede si el perfil de terapeuta está
// vacío: sin datos de perfil, documentos, disponibilidad, servicios, pacientes, citas como
// terapeuta, plan, cobros ni referidos. Si tiene algo, NO borra nada y explica qué.
//
// Efecto: se borra su fila en `therapists` (y lo que cuelga de ella) y su rol vuelve a
// "patient". Sus citas como paciente no se tocan. Libera además su lugar de "fundador".

export async function revertEmptyTherapistToPatient(userId: string): Promise<{ ok: boolean; message: string }> {
  const db = createServiceClient();
  const { data: profile } = await db.from("profiles").select("role").eq("id", userId).maybeSingle();
  if (!profile) return { ok: false, message: "No encontré la cuenta." };
  if (profile.role === "patient") return { ok: true, message: "Esa cuenta ya es de paciente." };
  if (profile.role !== "therapist") return { ok: false, message: "Solo se pueden convertir cuentas de terapeuta." };

  const { data: t } = await db
    .from("therapists")
    .select("bio, photo_url, tagline, profession, professional_license_number, is_published, verification_status, stripe_billing_subscription_id, stripe_connect_account_id")
    .eq("id", userId)
    .maybeSingle();

  const count = async (table: string, col: string) => {
    const { count: n } = await db.from(table).select("id", { count: "exact", head: true }).eq(col, userId);
    return n ?? 0;
  };
  const [appts, slots, services, docs, patients, referred] = await Promise.all([
    count("appointments", "therapist_id"),
    count("availability_slots", "therapist_id"),
    count("therapist_services", "therapist_id"),
    count("therapist_credentials", "therapist_id"),
    count("therapist_patients", "therapist_id"),
    count("therapists", "referred_by"),
  ]);

  const has: string[] = [];
  if (t?.bio || t?.photo_url || t?.tagline || t?.profession || t?.professional_license_number) has.push("datos de perfil");
  if (t?.is_published) has.push("perfil publicado");
  if (t?.verification_status && t.verification_status !== "pending") has.push("verificación");
  if (t?.stripe_billing_subscription_id) has.push("suscripción");
  if (t?.stripe_connect_account_id) has.push("cobros con tarjeta");
  if (appts) has.push("citas como terapeuta");
  if (slots) has.push("disponibilidad");
  if (services) has.push("servicios");
  if (docs) has.push("documentos");
  if (patients) has.push("pacientes");
  if (referred) has.push("terapeutas referidos");
  if (has.length) return { ok: false, message: `No se convirtió: ya tiene ${has.join(", ")}.` };

  if (t) {
    const { error } = await db.from("therapists").delete().eq("id", userId);
    if (error) return { ok: false, message: "No se pudo borrar el perfil de terapeuta." };
  }
  const { error: roleErr } = await db.from("profiles").update({ role: "patient" }).eq("id", userId);
  if (roleErr) return { ok: false, message: "Se borró el perfil de terapeuta pero no se pudo cambiar el rol. Avísale a Gustavo." };
  return { ok: true, message: "Listo: la cuenta ahora es de paciente." };
}
