import { createServiceClient } from "@/lib/supabase/service";
import { dispatch, emailOf } from "@/lib/notifications/engine";
import { uuidFromString } from "@/lib/notifications/ids";
import { onboardingNudge } from "@/lib/notifications/emailTemplates";
import { getOnboardingState } from "@/lib/onboarding";

// "No terminaste de configurar": a quien no terminó el onboarding se le recuerda a
// las 24 h y otra vez a los 4 días (una vez por recordatorio; el registro de
// envíos evita repetir). Solo entre 9:00 y 20:00 hora CDMX. Respeta el permiso de
// correos de la persona. Nunca lanza.
export async function sendOnboardingNudges(): Promise<number> {
  let sent = 0;
  try {
    const hour = Number(
      new Intl.DateTimeFormat("en-GB", { timeZone: "America/Mexico_City", hour: "2-digit", hourCycle: "h23" }).format(new Date())
    );
    if (hour < 9 || hour >= 20) return 0;

    const supabase = createServiceClient();
    const now = Date.now();
    const { data: rows } = await supabase
      .from("profiles")
      .select("id, role, full_name, created_at")
      .is("onboarding_completed_at", null)
      .is("deactivated_at", null)
      .is("account_closed_at", null)
      .in("role", ["patient", "therapist"])
      .lt("created_at", new Date(now - 24 * 3600 * 1000).toISOString())
      .gt("created_at", new Date(now - 30 * 24 * 3600 * 1000).toISOString())
      .limit(200);

    for (const p of rows ?? []) {
      const ageMs = now - new Date(p.created_at as string).getTime();
      const second = ageMs >= 4 * 24 * 3600 * 1000;
      const isTherapist = p.role === "therapist";

      const email = await emailOf(supabase, p.id as string);
      if (!email) continue;

      let extra: { doneCount?: number; totalCount?: number; nextLabel?: string } = {};
      if (isTherapist) {
        const st = await getOnboardingState(supabase, p.id as string);
        if (st && !st.blocking) continue; // ya no le falta nada
        extra = { doneCount: st?.doneCount, totalCount: st?.totalCount, nextLabel: st?.nextStep?.label };
      }

      const { subject, html } = onboardingNudge({
        name: (p.full_name as string | null) ?? "",
        isTherapist,
        second,
        ...extra,
      });
      await dispatch({
        supabase,
        type: second ? "onboarding_nudge_2" : "onboarding_nudge_1",
        relatedId: uuidFromString(`onboarding-nudge-${second ? 2 : 1}-${p.id}`),
        recipientId: p.id as string,
        email,
        phone: null,
        subject,
        html,
        emailOnly: true,
      });
      sent++;
    }
  } catch (err) {
    console.error("Error en los recordatorios de onboarding:", err);
  }
  return sent;
}
