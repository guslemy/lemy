// Gracia por pago atrasado: cuántos días sigue visible/reservable el perfil de
// un terapeuta cuyo cobro de suscripción falló. Las citas ya agendadas NUNCA se
// tocan. OJO: el mismo número vive en la política de Supabase
// `therapists_public_read` (migración 0055: interval '4 days'); si lo cambias
// aquí, cambia también esa política.
export const GRACE_DAYS = 4;

const DAY_MS = 24 * 60 * 60 * 1000;

// Días de gracia que le quedan (0 = ya se agotó). `pastDueSince` es
// therapists.subscription_past_due_since; si falta (dato anterior a la
// migración), se asume que acaba de empezar.
export function graceDaysLeft(pastDueSince: string | null | undefined, nowMs: number): number {
  const since = pastDueSince ? new Date(pastDueSince).getTime() : nowMs;
  const left = Math.ceil((since + GRACE_DAYS * DAY_MS - nowMs) / DAY_MS);
  return Math.max(0, Math.min(GRACE_DAYS, left));
}
