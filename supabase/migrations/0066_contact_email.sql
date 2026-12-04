-- (Descartada) Se probó un "correo de contacto" en profiles y se revirtió; no hay nada que aplicar.
-- La columna se eliminó: alter table public.profiles drop column if exists contact_email;
alter table public.profiles drop column if exists contact_email;
