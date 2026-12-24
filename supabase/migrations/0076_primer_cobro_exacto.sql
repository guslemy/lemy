-- Fecha exacta del primer cobro real (monto > 0) de la suscripción de Lemy, tomada de Stripe.
alter table public.therapists add column if not exists first_paid_at timestamptz;

-- Respaldo de los cobros que ya existían (fechas de pago reales de las facturas de Stripe).
update public.therapists t set first_paid_at = v.paid_at
from (values
  ('b612kenya@gmail.com', '2026-12-19T04:19:25Z'::timestamptz),
  ('vidal.lopra@gmail.com', '2026-11-24T04:07:33Z'::timestamptz),
  ('sellypsico@gmail.com', '2026-10-27T16:15:31Z'::timestamptz)
) as v(email, paid_at)
join auth.users u on lower(u.email) = v.email
where t.id = u.id and t.first_paid_at is null;
