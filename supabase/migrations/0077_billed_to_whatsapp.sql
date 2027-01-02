-- billed_to: a qué terapeuta se le atribuye cada mensaje de WhatsApp automático (su plan lo cubre).
--
-- El código (notifications/engine.ts → whatsappGate y admin-user-detail.ts) ya cuenta los WhatsApp del mes
-- por terapeuta con esta columna para aplicar el "uso razonable", pero ninguna migración la creaba (los
-- comentarios hablaban de una 0046 que nunca la incluyó). Sin la columna, la consulta de conteo falla
-- (alerta del 31-dic-2026) y el tope mensual no se puede medir.
--
-- Idempotente: se puede correr más de una vez sin problema. Sin llave foránea a propósito (es solo un
-- dato de conteo y no debe bloquear el borrado de cuentas).

alter table public.notification_log
  add column if not exists billed_to uuid;

create index if not exists notification_log_billed_to_idx
  on public.notification_log (billed_to, channel, sent_at);
