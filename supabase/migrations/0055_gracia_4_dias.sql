-- Gracia por pago atrasado: de 7 a 4 días (ver lib/subscription-grace.ts).
-- Reemplaza la política de 0054. Idempotente.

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
          and coalesce(subscription_past_due_since, now()) + interval '4 days' > now()
        )
        or greatest(
             coalesce(trial_ends_at, '-infinity'::timestamptz),
             coalesce(visible_until, '-infinity'::timestamptz)
           ) > now()
      )
    )
  );
