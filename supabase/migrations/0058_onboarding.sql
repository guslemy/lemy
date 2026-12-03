-- Onboarding obligatorio (etapa 1). Las cuentas que ya existían se marcan como
-- completadas para que solo las cuentas nuevas pasen por el asistente.
-- Idempotente.
alter table public.profiles add column if not exists onboarding_completed_at timestamptz;
alter table public.profiles add column if not exists onboarding_skipped text[] not null default '{}';
alter table public.profiles add column if not exists visit_reason text; -- "¿Qué te trajo a Lemy?"

update public.profiles set onboarding_completed_at = coalesce(onboarding_completed_at, now())
where onboarding_completed_at is null and created_at < '2026-12-03T00:00:00Z'; -- correr solo una vez
