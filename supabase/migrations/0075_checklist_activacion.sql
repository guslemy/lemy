-- Checklist de activación del terapeuta (etapa 3 del onboarding): se registra cuándo compartió
-- su enlace por primera vez (copiar link, WhatsApp o imagen para historias).
alter table public.therapists
  add column if not exists link_shared_at timestamptz;
