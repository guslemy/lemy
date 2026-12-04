-- Rebotes de correo (webhook de Resend). Solo accesible con la llave de servicio.
create table if not exists public.email_bounces (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  bounce_type text,
  bounce_subtype text,
  message text,
  resend_email_id text,
  subject text,
  classification text not null, -- 'direccion_invalida' | 'incierto'
  created_at timestamptz not null default now()
);
alter table public.email_bounces enable row level security;
create index if not exists email_bounces_created_idx on public.email_bounces (created_at desc);
create index if not exists email_bounces_email_idx on public.email_bounces (lower(email));
