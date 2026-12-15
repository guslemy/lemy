-- Créditos Lemy: regalos de saldo para terapeutas, asignados solo por un admin.
-- El descuento real lo hace Stripe (saldo a favor del cliente, se aplica solo en la
-- siguiente factura de la suscripción). Esta tabla guarda quién, cuánto, por qué, cuándo
-- vence y qué pasó con cada crédito, porque Stripe no lo guarda.
create table if not exists public.lemy_credits (
  id uuid primary key default gen_random_uuid(),
  therapist_id uuid not null references public.therapists(id) on delete cascade,
  amount_cents integer not null check (amount_cents > 0),
  remaining_cents integer not null check (remaining_cents >= 0),
  reason text not null,
  status text not null default 'active' check (status in ('active', 'exhausted', 'expired', 'cancelled')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  closed_at timestamptz,
  closed_by uuid references public.profiles(id) on delete set null,
  close_note text,
  stripe_grant_txn_id text,
  stripe_reverse_txn_id text
);

create index if not exists lemy_credits_therapist_idx on public.lemy_credits (therapist_id, status, expires_at);
create index if not exists lemy_credits_active_expiry_idx on public.lemy_credits (expires_at) where status = 'active';

-- Solo con service_role (acciones de admin y cron). Sin políticas = nadie más lo lee.
alter table public.lemy_credits enable row level security;
