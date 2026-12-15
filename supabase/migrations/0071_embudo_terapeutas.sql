-- Embudo de terapeutas (pipeline de avances). La etapa de cada terapeuta se CALCULA sola con datos
-- que Lemy ya tiene (src/lib/funnel.ts); aquí solo se guarda la etapa actual y el historial de
-- cambios (quién pasó de qué etapa a cuál y cuándo) para medir tiempos y reconstruir el pasado.
-- Las cuentas de prueba no se guardan. Solo service_role (RLS sin políticas).

create table if not exists public.therapist_funnel (
  therapist_id uuid primary key references public.therapists(id) on delete cascade,
  stage text not null,
  stage_since timestamptz not null default now(),
  stuck_reasons text[] not null default '{}',
  at_risk_reasons text[] not null default '{}',
  is_ambassador boolean not null default false,
  resurrections integer not null default 0,
  last_resurrected_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.therapist_stage_history (
  id uuid primary key default gen_random_uuid(),
  therapist_id uuid not null references public.therapists(id) on delete cascade,
  from_stage text,
  to_stage text not null,
  changed_at timestamptz not null default now(),
  note text
);

create index if not exists therapist_stage_history_changed_idx on public.therapist_stage_history (changed_at desc);
create index if not exists therapist_stage_history_therapist_idx on public.therapist_stage_history (therapist_id, changed_at desc);

alter table public.therapist_funnel enable row level security;
alter table public.therapist_stage_history enable row level security;
