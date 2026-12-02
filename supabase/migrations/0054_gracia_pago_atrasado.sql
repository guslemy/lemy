-- Pago atrasado: el perfil sigue visible (y reservable) hasta 7 días después de
-- que el pago falla; pasado ese plazo se pausan las reservas nuevas. Las citas
-- ya agendadas nunca se tocan. `subscription_past_due_since` la mantiene el
-- webhook de Stripe (se llena al pasar a past_due, se limpia al salir).
-- Reemplaza la política de 0050_verificacion_obligatoria. Idempotente.

alter table public.therapists
  add column if not exists subscription_past_due_since timestamptz;

drop policy if exists therapists_public_read on public.therapists;
create policy therapists_public_read on public.therapists
  for select
  using (
    auth.uid() = id
    or (
      is_published = true
      and verification_status = 'verified'
      and (
        coalesce(subscription_status, 'inactive') in ('active', 'trialing')
        or (
          subscription_status = 'past_due'
          and coalesce(subscription_past_due_since, now()) + interval '7 days' > now()
        )
        or greatest(
             coalesce(trial_ends_at, '-infinity'::timestamptz),
             coalesce(visible_until, '-infinity'::timestamptz)
           ) > now()
      )
    )
  );
