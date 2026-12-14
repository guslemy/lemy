-- Comprobantes del panel financiero (facturas, XML, recibos).
--
-- Espacio privado de Storage: NO hay políticas, así que nadie puede leerlo ni
-- escribirlo desde el navegador; solo el servidor (service role), y únicamente
-- para admins (ver src/app/dashboard/admin/finanzas/receipts.ts). Se descarga
-- con enlaces temporales. Límite de 5 MB y solo PDF, XML o imagen.
-- Los archivos de cada gasto/ingreso se listan en finance_records.data->'files'.
-- Idempotente.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('finance-receipts', 'finance-receipts', false, 5242880,
  array['application/pdf', 'text/xml', 'application/xml', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = 5242880,
      allowed_mime_types = array['application/pdf', 'text/xml', 'application/xml', 'image/jpeg', 'image/png', 'image/webp'];
