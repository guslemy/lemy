-- Arregla el guardado del token de Google Calendar cuando quedó un secreto huérfano en vault
-- (mismo nombre `google_refresh_token_<uid>` sin fila en google_calendar_tokens), que hacía fallar
-- vault.create_secret con "secrets_name_idx" y dejaba la conexión sin guardarse.
create or replace function public.save_google_refresh_token(p_user_id uuid, p_refresh_token text)
returns void
language plpgsql
security definer
set search_path to 'public', 'vault'
as $$
declare
  v_secret_id uuid;
  v_name text := 'google_refresh_token_' || p_user_id::text;
begin
  select refresh_token_secret_id into v_secret_id
  from public.google_calendar_tokens
  where user_id = p_user_id;

  if v_secret_id is null then
    select id into v_secret_id from vault.secrets where name = v_name limit 1;
  end if;

  if v_secret_id is not null then
    perform vault.update_secret(v_secret_id, p_refresh_token);
  else
    select vault.create_secret(
      p_refresh_token,
      v_name,
      'Refresh token de Google Calendar del usuario ' || p_user_id::text
    ) into v_secret_id;
  end if;

  insert into public.google_calendar_tokens (user_id, refresh_token_secret_id)
  values (p_user_id, v_secret_id)
  on conflict (user_id) do update set refresh_token_secret_id = excluded.refresh_token_secret_id, updated_at = now();

  update public.therapists set google_calendar_connected = true where id = p_user_id;
end;
$$;

create or replace function public.delete_google_refresh_token(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public', 'vault'
as $$
declare
  v_secret_id uuid;
begin
  select refresh_token_secret_id into v_secret_id
  from public.google_calendar_tokens
  where user_id = p_user_id;

  delete from public.google_calendar_tokens where user_id = p_user_id;
  delete from vault.secrets
    where id = v_secret_id or name = 'google_refresh_token_' || p_user_id::text;

  update public.therapists set google_calendar_connected = false where id = p_user_id;
end;
$$;
