-- Catálogo "En qué trabajas" depurado: sin duplicados y con los nombres definitivos.
-- Fusiona: familia→pareja, estres-laboral→estres, lgbtiiq→identidad-genero,
-- autoestima→autoconocimiento (los terapeutas y videos ligados se mueven al que se queda).
-- Agrega "Otro". Idempotente.
do $$
declare
  m record;
  old_id uuid;
  new_id uuid;
begin
  for m in select * from (values
    ('familia','pareja'),
    ('estres-laboral','estres'),
    ('lgbtiiq','identidad-genero'),
    ('autoestima','autoconocimiento')
  ) as t(old_slug, new_slug) loop
    select id into old_id from public.specialties where slug = m.old_slug;
    select id into new_id from public.specialties where slug = m.new_slug;
    if old_id is not null and new_id is not null then
      insert into public.therapist_specialties (therapist_id, specialty_id)
        select therapist_id, new_id from public.therapist_specialties where specialty_id = old_id
        on conflict do nothing;
      insert into public.educational_content_specialties (content_id, specialty_id)
        select content_id, new_id from public.educational_content_specialties where specialty_id = old_id
        on conflict do nothing;
      delete from public.specialties where id = old_id; -- borra también sus filas ligadas (cascade)
    end if;
  end loop;
end $$;

update public.specialties set nombre_coloquial = 'Maternidad, paternidad y crianza' where slug = 'crianza';
update public.specialties set nombre_coloquial = 'Identidad de género y comunidad LGBTIIQ+',
  descripcion_coloquial = 'Un espacio afirmativo para explorar tu identidad o tu expresión de género, sin juicios.' where slug = 'identidad-genero';
update public.specialties set nombre_coloquial = 'Sexualidad' where slug = 'sexualidad';
update public.specialties set nombre_coloquial = 'Neurodivergencia (TDAH, autismo, etc.)' where slug = 'neurodivergencia';
update public.specialties set nombre_coloquial = 'Ansiedad' where slug = 'ansiedad';
update public.specialties set nombre_coloquial = 'Depresión o bajo ánimo' where slug = 'depresion';
update public.specialties set nombre_coloquial = 'Problemas de pareja o familia',
  descripcion_coloquial = 'Para mejorar la comunicación y resolver conflictos en tu relación de pareja o dentro de tu familia.' where slug = 'pareja';
update public.specialties set nombre_coloquial = 'Adicciones' where slug = 'adicciones';
update public.specialties set nombre_coloquial = 'Estrés',
  descripcion_coloquial = 'Para cuando sientes que traes demasiado encima, en casa o en el trabajo, y necesitas herramientas para bajarle al acelere.' where slug = 'estres';
update public.specialties set nombre_coloquial = 'Duelo o pérdida' where slug = 'duelo';
update public.specialties set nombre_coloquial = 'Autoconocimiento y desarrollo personal',
  descripcion_coloquial = 'Para aprender a quererte, conocerte mejor y crecer hacia la persona que quieres ser.' where slug = 'autoconocimiento';
update public.specialties set nombre_coloquial = 'Estrés postraumático / Trauma' where slug = 'trauma';
update public.specialties set nombre_coloquial = 'Maltrato o violencia (en pareja, familia u otro entorno)' where slug = 'violencia';
update public.specialties set nombre_coloquial = 'Comportamiento suicida' where slug = 'comportamiento-suicida';
update public.specialties set nombre_coloquial = 'Enfermedades crónicas' where slug = 'enfermedades-cronicas';
update public.specialties set nombre_coloquial = 'Evaluación psicológica' where slug = 'evaluacion-psicologica';
update public.specialties set nombre_coloquial = 'Relación con la comida' where slug = 'alimentacion';

insert into public.specialties (nombre_tecnico, nombre_coloquial, descripcion_coloquial, slug)
select 'Otro', 'Otro', 'Otro tema que no aparece en la lista.', 'otro'
where not exists (select 1 from public.specialties where slug = 'otro');
