import { createServiceClient } from "@/lib/supabase/service";
import { dispatch, emailOf } from "@/lib/notifications/engine";
import { uuidFromString } from "@/lib/notifications/ids";

// Recordatorio interno: si un terapeuta subió su cédula e identificación y lleva
// más de 1 día en "pendiente de verificación", se avisa a los admins (una vez por
// terapeuta y por subida). Se llama desde el cron; nunca lanza.
export async function nudgePendingVerifications(): Promise<number> {
  let sent = 0;
  try {
    const supabase = createServiceClient();
    const cutoff = new Date(Date.now() - 24 * 3600 * 1000).toISOString();

    const { data: pending } = await supabase
      .from("therapists")
      .select("id, display_name")
      .eq("verification_status", "pending");
    if (!pending?.length) return 0;

    const { data: creds } = await supabase
      .from("therapist_credentials")
      .select("therapist_id, tipo, created_at")
      .in("tipo", ["cedula", "identificacion"])
      .in("therapist_id", pending.map((p) => p.id as string));

    // Por terapeuta: tiene ambos documentos y el más reciente se subió hace > 1 día.
    const byTherapist = new Map<string, { tipos: Set<string>; latest: string }>();
    for (const c of creds ?? []) {
      const id = c.therapist_id as string;
      const e = byTherapist.get(id) ?? { tipos: new Set<string>(), latest: "" };
      e.tipos.add(c.tipo as string);
      if ((c.created_at as string) > e.latest) e.latest = c.created_at as string;
      byTherapist.set(id, e);
    }
    const waiting = pending.filter((p) => {
      const e = byTherapist.get(p.id as string);
      return e && e.tipos.has("cedula") && e.tipos.has("identificacion") && e.latest < cutoff;
    });
    if (!waiting.length) return 0;

    const { data: admins } = await supabase.from("profiles").select("id").eq("role", "admin");
    for (const t of waiting) {
      const latest = byTherapist.get(t.id as string)!.latest;
      const name = ((t.display_name as string | null) ?? "Un terapeuta").replace(/</g, "&lt;");
      const subject = `Verificación pendiente hace más de 1 día: ${name}`;
      const html = `<div style="font-family: Arial, sans-serif; color: #21382b; max-width: 560px; margin: 0 auto; padding: 24px;">
        <h2 style="margin: 0 0 12px;">Hay una verificación esperando</h2>
        <p><strong>${name}</strong> subió sus documentos y lleva más de 1 día sin revisión. Revísala en Admin → Verificaciones.</p>
      </div>`;
      for (const a of admins ?? []) {
        const email = await emailOf(supabase, a.id as string);
        if (!email) continue;
        await dispatch({
          supabase,
          type: "verification_pending_nudge",
          relatedId: uuidFromString(`verif-nudge-${t.id}-${latest}-${a.id}`),
          recipientId: a.id as string,
          email,
          phone: null,
          subject,
          html,
          emailOnly: true,
        });
        sent++;
      }
    }
  } catch (err) {
    console.error("Error en los recordatorios de verificaciones pendientes:", err);
  }
  return sent;
}
