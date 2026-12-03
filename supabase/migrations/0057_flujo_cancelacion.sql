-- Flujo de cancelación v1: motivo de baja (solo lo lee el servidor) y marca del
-- recordatorio previo al corte. Idempotente.
create table if not exists public.subscription_cancel_feedback (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  therapist_id uuid references public.profiles(id) on delete cascade,
  reason text not null,
  comment text
);
create index if not exists subscription_cancel_feedback_created_idx on public.subscription_cancel_feedback (created_at desc);
alter table public.subscription_cancel_feedback enable row level security;

alter table public.therapists add column if not exists cancel_reminder_sent_for timestamptz;
