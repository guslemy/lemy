-- Protege el historial de un paciente (pagos, notas, expediente, citas, reseñas) contra un
-- borrado accidental de su perfil.
--
-- Contexto: cerrar una cuenta desde Lemy NO borra el perfil (se anonimiza y solo se borra la
-- credencial de acceso; ver dashboard/cerrar-cuenta). Pero borrar la fila de `profiles` por SQL
-- arrastra en cascada pagos con tarjeta, notas privadas del terapeuta y el expediente, y deja
-- citas y reseñas huérfanas. Esto lo impide mientras el paciente tenga historial: lo correcto es
-- archivar la cuenta (conserva nombre y datos para NOM-004 y para los tableros).
--
-- Una cuenta sin historial (p. ej. de prueba) se sigue pudiendo eliminar. Si algún día hace falta
-- borrar a propósito a un paciente con historial (solicitud legal de supresión), se salta con:
--   set local lemy.allow_patient_delete = 'on';  (dentro de la misma transacción)

create or replace function public.guard_patient_profile_delete()
returns trigger
language plpgsql
as $$
declare
  has_history boolean;
begin
  if old.role is distinct from 'patient' then
    return old;
  end if;
  if coalesce(current_setting('lemy.allow_patient_delete', true), '') = 'on' then
    return old;
  end if;

  select
    exists (select 1 from public.appointments where patient_id = old.id)
    or exists (select 1 from public.reviews where patient_id = old.id)
    or exists (select 1 from public.card_payments where patient_id = old.id)
    or exists (select 1 from public.therapist_patient_notes where patient_id = old.id)
    or exists (select 1 from public.clinical_notes where patient_id = old.id)
    or exists (select 1 from public.session_notes where patient_id = old.id)
    or exists (select 1 from public.patient_clinical_history where patient_id = old.id)
    or exists (select 1 from public.patient_clinical_profile where patient_id = old.id)
    or exists (select 1 from public.patient_evaluations where patient_id = old.id)
    or exists (select 1 from public.patient_documents where patient_id = old.id)
    or exists (select 1 from public.patient_history_links where patient_id = old.id)
  into has_history;

  if has_history then
    raise exception 'Este paciente tiene historial (citas, pagos, notas o expediente) y no se puede eliminar. Archívalo en su lugar.'
      using errcode = 'P0001';
  end if;

  return old;
end;
$$;

drop trigger if exists guard_patient_profile_delete on public.profiles;
create trigger guard_patient_profile_delete
  before delete on public.profiles
  for each row execute function public.guard_patient_profile_delete();
