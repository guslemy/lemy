import type { SupabaseClient } from "@supabase/supabase-js";
import { getResendClient, NOTIFICATIONS_FROM_EMAIL, NOTIFICATIONS_REPLY_TO, isResendConfigured } from "@/lib/resend";
import { birthdayGreeting } from "@/lib/notifications/import-templates";
import { PLACEHOLDER_EMAIL_DOMAIN } from "@/lib/patient-import/normalize";
import { emailIsSuppressed } from "@/lib/email-suppression";

// Felicitación de cumpleaños (terapeutas y pacientes que capturaron su fecha de nacimiento).
// Corre dentro del barrido de notificaciones (cada ~15 min) y es idempotente: una persona recibe
// su felicitación una sola vez al año (se revisa en email_log). Sale a partir de las 9:00 am
// (hora de la Ciudad de México); el barrido ya se frena de 10 pm a 8 am.
const MX_OFFSET_MS = 6 * 60 * 60 * 1000;
const PER_RUN_MAX = 30;

function mxNow() {
  return new Date(Date.now() - MX_OFFSET_MS);
}

export async function processBirthdays(supabase: SupabaseClient): Promise<number> {
  if (!isResendConfigured()) return 0;
  const mx = mxNow();
  if (mx.getUTCHours() < 9) return 0;
  const month = mx.getUTCMonth() + 1;
  const day = mx.getUTCDate();
  const year = mx.getUTCFullYear();
  const startOfYearIso = new Date(Date.UTC(year, 0, 1) + MX_OFFSET_MS).toISOString();

  const isToday = (d: unknown) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d ?? ""));
    return Boolean(m) && Number(m![2]) === month && Number(m![3]) === day;
  };
  const ageOn = (d: string) => {
    const [y, m, dd] = d.slice(0, 10).split("-").map(Number);
    return year - y - (month < m || (month === m && day < dd) ? 1 : 0);
  };

  // Candidatos: quien tiene fecha capturada y hoy es su día.
  const [{ data: ths }, { data: pats }] = await Promise.all([
    supabase.from("therapists").select("id, birth_date, display_name").not("birth_date", "is", null),
    supabase.from("patients").select("id, birth_date").not("birth_date", "is", null),
  ]);
  const candidates: { id: string; role: "therapist" | "patient"; birth: string; name: string | null }[] = [];
  for (const t of ths ?? []) {
    if (isToday(t.birth_date)) candidates.push({ id: t.id as string, role: "therapist", birth: t.birth_date as string, name: t.display_name as string | null });
  }
  for (const p of pats ?? []) {
    // Menores de edad: no se les escribe directamente.
    if (isToday(p.birth_date) && ageOn(p.birth_date as string) >= 18) {
      candidates.push({ id: p.id as string, role: "patient", birth: p.birth_date as string, name: null });
    }
  }
  if (!candidates.length) return 0;

  const ids = candidates.map((c) => c.id);
  const { data: already } = await supabase
    .from("email_log")
    .select("recipient_id")
    .eq("notification_type", "birthday")
    .gte("sent_at", startOfYearIso)
    .in("recipient_id", ids);
  const done = new Set((already ?? []).map((r) => r.recipient_id as string));

  const { data: profs } = await supabase
    .from("profiles")
    .select("id, full_name, email_whatsapp_enabled, deactivated_at, account_closed_at, is_imported, imported_claimed_at")
    .in("id", ids);
  const profById = new Map((profs ?? []).map((p) => [p.id as string, p]));

  let sent = 0;
  for (const c of candidates) {
    if (sent >= PER_RUN_MAX) break;
    if (done.has(c.id)) continue;
    const prof = profById.get(c.id);
    if (!prof || prof.deactivated_at || prof.account_closed_at) continue;
    if (prof.email_whatsapp_enabled === false) continue; // apagó los correos
    if (prof.is_imported && !prof.imported_claimed_at) continue; // cuenta importada que nunca aceptó
    try {
      const { data: u } = await supabase.auth.admin.getUserById(c.id);
      const email = u?.user?.email;
      if (!email || email.endsWith(`@${PLACEHOLDER_EMAIL_DOMAIN}`)) continue; // pacientes importados sin correo real
      if (await emailIsSuppressed(supabase, email)) continue; // ya rebotó: no se insiste
      const fullName = (c.name || (prof.full_name as string | null) || "").trim();
      const first = fullName.split(" ")[0] || "";
      const tpl = birthdayGreeting({ firstName: first, role: c.role });
      await getResendClient().emails.send({
        from: NOTIFICATIONS_FROM_EMAIL,
        replyTo: NOTIFICATIONS_REPLY_TO,
        to: email,
        subject: tpl.subject,
        html: tpl.html,
      });
      await supabase.from("email_log").insert({
        recipient_id: c.id,
        recipient_email: email,
        notification_type: "birthday",
        subject: tpl.subject,
        html: tpl.html,
      });
      sent += 1;
    } catch (err) {
      console.error(`Error enviando felicitación de cumpleaños (${c.id}):`, err instanceof Error ? err.message : err);
    }
  }
  return sent;
}
