-- Hora de la cita al momento de enviarse cada aviso (el historial de notificaciones no debe cambiar si la cita se mueve después).
alter table public.notification_log add column if not exists ref_scheduled_at timestamptz;
