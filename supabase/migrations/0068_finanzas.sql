-- Panel financiero del Admin: libro de caja de Lemy (gastos, capital, ingresos
-- manuales, plataformas recurrentes, presupuestos y configuración).
--
-- Una sola tabla de registros (kind = ledger | platforms | budgets | settings),
-- igual que el portal de control financiero original. Los ingresos por
-- suscripción y las comisiones de tarjeta NO se guardan aquí: se leen de
-- Stripe y de card_payments en tiempo real (ver src/lib/finance-auto.ts).
--
-- Solo la lee y escribe el servidor (service role): RLS activado y SIN
-- políticas, así que nadie puede verla desde el navegador. Idempotente.

create table if not exists public.finance_records (
  kind text not null check (kind in ('ledger', 'platforms', 'budgets', 'settings')),
  id text not null,
  data jsonb not null,
  revision integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (kind, id)
);

-- Un presupuesto por mes y categoría.
create unique index if not exists finance_monthly_budget
  on public.finance_records ((data->>'month'), (data->>'category'))
  where kind = 'budgets';

-- Un cargo por plataforma y fecha de vencimiento.
create unique index if not exists finance_platform_occurrence
  on public.finance_records ((data->>'platform'), (data->>'occurrence'))
  where kind = 'ledger' and coalesce(data->>'platform', '') <> '' and coalesce(data->>'occurrence', '') <> '';

alter table public.finance_records enable row level security;
