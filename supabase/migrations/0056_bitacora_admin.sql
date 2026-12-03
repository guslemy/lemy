-- Bitácora de acciones del admin: quién hizo qué, sobre quién y cuándo.
-- Solo la lee y escribe el servidor (service role): RLS activado y SIN políticas,
-- así que ningún usuario (ni siquiera con sesión) puede verla desde el navegador.
-- Idempotente.

create table if not exists public.admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  actor_id uuid references public.profiles(id) on delete set null,
  actor_email text,
  action text not null,
  target_id uuid,
  target_email text,
  details jsonb not null default '{}'::jsonb
);

create index if not exists admin_audit_log_created_idx on public.admin_audit_log (created_at desc);
create index if not exists admin_audit_log_target_idx on public.admin_audit_log (target_id);

alter table public.admin_audit_log enable row level security;
