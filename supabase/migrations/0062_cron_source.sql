-- Guarda quién disparó cada corrida del cron (User-Agent) para detectar si hay
-- dos programadores activos (GitHub Actions y cron-job.org). Idempotente.
alter table public.cron_runs add column if not exists source text;
