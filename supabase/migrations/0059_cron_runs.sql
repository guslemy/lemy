-- Registro de cada corrida del cron de notificaciones (latido), para que el
-- reporte diario de salud detecte huecos (p. ej. si GitHub Actions dejó de correr).
-- Solo lo usa el servidor. Idempotente.
create table if not exists public.cron_runs (
  id bigserial primary key,
  ran_at timestamptz not null default now()
);
create index if not exists cron_runs_ran_at_idx on public.cron_runs (ran_at desc);
alter table public.cron_runs enable row level security;
