-- Sincronización Google Calendar → Lemy (plan Gestiona).
-- google_sync_updated_min: hasta cuándo ya se revisaron cambios en el calendario del terapeuta.
-- google_event_deleted_at: el terapeuta borró en Google el evento de una cita que sigue activa en Lemy
-- (se le pide decidir: cancelar o conservar; nunca se cancela sola).
alter table public.therapists add column if not exists google_sync_updated_min timestamptz;
alter table public.appointments add column if not exists google_event_deleted_at timestamptz;
