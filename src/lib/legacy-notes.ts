import type { SupabaseClient } from "@supabase/supabase-js";
import { decryptClinicalNote, isClinicalNotesEncryptionConfigured } from "@/lib/clinical-notes-crypto";

// Notas del historial simple (tabla clinical_notes: la usan los terapeutas del plan Empieza).
// Se descifran aquí, del lado del servidor.
export async function listLegacyNotes(
  supabase: SupabaseClient,
  therapistId: string,
  patientId: string
): Promise<{ createdAtIso: string; content: string }[]> {
  if (!isClinicalNotesEncryptionConfigured()) return [];
  const { data } = await supabase
    .from("clinical_notes")
    .select("ciphertext, iv, auth_tag, created_at")
    .eq("therapist_id", therapistId)
    .eq("patient_id", patientId)
    .is("deleted_at", null)
    .order("created_at", { ascending: true });
  return (data ?? []).map((n) => {
    let content: string;
    try {
      content = decryptClinicalNote({ ciphertext: n.ciphertext as string, iv: n.iv as string, authTag: n.auth_tag as string });
    } catch {
      content = "[No se pudo descifrar esta nota]";
    }
    return { createdAtIso: n.created_at as string, content };
  });
}
