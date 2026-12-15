-- (0072; la 0071_embudo_terapeutas.sql la creó otra sesión y define antes therapist_stage_history)
-- Pipeline de terapeutas: etapa actual de cada terapeuta (se recalcula a diario y al abrir
-- Insights) e historial de cambios de etapa. Todo se calcula con datos que Lemy ya tiene;
-- nadie mueve nada a mano. Solo service_role (RLS activo y sin políticas).
create table if not exists public.therapist_pipeline (
  therapist_id uuid primary key references public.therapists(id) on delete cascade,
  stage text not null,
  stage_since timestamptz not null default now(),
  exit_reason text,
  resurrected_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.therapist_stage_history (
  id bigint generated always as identity primary key,
  therapist_id uuid not null references public.therapists(id) on delete cascade,
  from_stage text,
  to_stage text not null,
  changed_at timestamptz not null default now(),
  details jsonb not null default '{}'::jsonb
);
create index if not exists therapist_stage_history_t_idx on public.therapist_stage_history (therapist_id, changed_at desc);
create index if not exists therapist_stage_history_at_idx on public.therapist_stage_history (changed_at desc);

alter table public.therapist_pipeline enable row level security;
alter table public.therapist_stage_history enable row level security;

-- (2026-12-15) Otra migración (0071_embudo_terapeutas) creó antes therapist_stage_history sin esta
-- columna; se agrega para que el historial pueda guardar el detalle (motivo, resurrección…).
alter table public.therapist_stage_history add column if not exists details jsonb not null default '{}'::jsonb;
