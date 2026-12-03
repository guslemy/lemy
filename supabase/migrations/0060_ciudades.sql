-- Ciudades estandarizadas: el paciente también guarda su ciudad y estado (para
-- filtrar terapeutas presenciales y avisar si reserva fuera de su ciudad), y se
-- normalizan los valores que ya existían en terapeutas. Idempotente.
alter table public.profiles add column if not exists city text;
alter table public.profiles add column if not exists state text;

update public.therapists set city = 'Oaxaca de Juárez', state = 'Oaxaca'
where lower(trim(city)) in ('oaxaca', 'oaxaca de juarez', 'oaxaca de juárez', 'oaxaca, oaxaca')
  and (state is null or state = '' or lower(state) = 'oaxaca');
update public.therapists set city = 'Ciudad de México', state = 'Ciudad de México'
where lower(city) in ('ciudad de mexico', 'ciudad de méxico', 'cdmx');
update public.therapists set state = 'Chiapas' where city = 'Tuxtla Gutiérrez' and state is null;
