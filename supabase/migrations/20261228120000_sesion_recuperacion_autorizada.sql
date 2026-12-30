-- Migración L: autorización explícita de sesiones de recuperación de contraseña.
--
-- GoTrue v2.200.0 verifica los enlaces token_hash de recuperación con
-- verifyOtp({ type: 'recovery' }) pero registra la sesión con AMR `otp`.
-- Para no debilitar el aislamiento de sesiones, la app registra en una tabla
-- privada únicamente la sesión exacta emitida tras un verifyOtp de recuperación
-- exitoso. La autorización vence sola y se revoca al cambiar la contraseña;
-- la sesión registrada sigue restringida aunque la autorización venza o se
-- revoque, hasta que Supabase elimine la sesión.
--
-- Requiere las migraciones A–K aplicadas. No modifica migraciones anteriores,
-- no expone la tabla a la API y no toca datos personales existentes.

create schema if not exists private;

revoke all on schema private from public, anon, authenticated, service_role;

-- 1. Registro privado de sesiones de recuperación autorizadas. Se vincula al
-- user_id y session_id exactos de Supabase Auth. Sin políticas RLS y con todos
-- los privilegios directos revocados, incluso para service_role: solo las RPC
-- SECURITY DEFINER pueden leer o escribir esta tabla.
create table if not exists private.sesiones_recuperacion (
  session_id uuid primary key references auth.sessions (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  creada_en timestamptz not null default clock_timestamp(),
  expira_en timestamptz not null,
  revocada_en timestamptz,
  constraint sesiones_recuperacion_expira_en_check check (expira_en > creada_en)
);

create index if not exists sesiones_recuperacion_user_expira_idx
  on private.sesiones_recuperacion (user_id, expira_en);

alter table private.sesiones_recuperacion enable row level security;

revoke all on table private.sesiones_recuperacion
  from public, anon, authenticated, service_role;

-- 2. Predicado de autorización vigente para la app. A diferencia de
-- sesion_es_recuperacion(), este RPC solo devuelve true cuando el AMR es
-- `recovery` o existe una autorización no vencida ni revocada para el usuario
-- y session_id exactos del JWT. Ante AMR malformado o claims sin sesión
-- devuelve false; los errores inesperados de base se propagan para que la app
-- deniegue de forma segura en lugar de degradar una sesión a normal.
create or replace function public.sesion_recuperacion_autorizada()
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_amr jsonb;
  v_entrada jsonb;
  v_tipo text;
  v_metodo text;
  v_tiene_recovery boolean := false;
  v_user_id uuid;
  v_session_id_texto text;
  v_session_id uuid;
begin
  v_amr := auth.jwt() -> 'amr';

  if v_amr is null then
    return false;
  end if;

  v_tipo := jsonb_typeof(v_amr);

  if v_tipo is distinct from 'array' then
    return false;
  end if;

  if jsonb_array_length(v_amr) = 0 then
    return false;
  end if;

  for v_entrada in
    select value
    from jsonb_array_elements(v_amr)
  loop
    v_tipo := jsonb_typeof(v_entrada);

    if v_tipo = 'string' then
      v_metodo := lower(btrim(v_entrada #>> '{}'));
    elsif v_tipo = 'object' then
      if jsonb_typeof(v_entrada -> 'method') is distinct from 'string' then
        return false;
      end if;
      v_metodo := lower(btrim(v_entrada ->> 'method'));
    else
      return false;
    end if;

    if v_metodo is null or v_metodo = '' then
      return false;
    end if;

    if v_metodo = 'recovery' then
      v_tiene_recovery := true;
    end if;
  end loop;

  if v_tiene_recovery then
    return true;
  end if;

  v_user_id := auth.uid();
  v_session_id_texto := auth.jwt() ->> 'session_id';

  if v_user_id is null then
    return false;
  end if;

  if v_session_id_texto is null then
    return false;
  end if;

  if v_session_id_texto !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;

  begin
    v_session_id := v_session_id_texto::uuid;
  exception
    when others then
      return false;
  end;

  return exists (
    select 1
    from private.sesiones_recuperacion r
    where r.session_id = v_session_id
      and r.user_id = v_user_id
      and r.revocada_en is null
      and r.expira_en > clock_timestamp()
  );
end;
$$;

revoke all on function public.sesion_recuperacion_autorizada()
  from public, anon, authenticated, service_role;
grant execute on function public.sesion_recuperacion_autorizada() to authenticated;

-- 3. Predicado que identifica si la sesión exacta del JWT fue registrada como
-- recuperación, aunque su autorización ya haya vencido o se haya revocado.
-- Permite a la app tratar esas sesiones como inválidas en lugar de degradarlas
-- a sesiones normales. Ante claims sin sesión devuelve false; los errores
-- inesperados de base se propagan para denegar de forma segura.
create or replace function public.sesion_recuperacion_registrada()
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_session_id_texto text;
  v_session_id uuid;
begin
  v_user_id := auth.uid();
  v_session_id_texto := auth.jwt() ->> 'session_id';

  if v_user_id is null then
    return false;
  end if;

  if v_session_id_texto is null then
    return false;
  end if;

  if v_session_id_texto !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;

  begin
    v_session_id := v_session_id_texto::uuid;
  exception
    when others then
      return false;
  end;

  return exists (
    select 1
    from private.sesiones_recuperacion r
    where r.session_id = v_session_id
      and r.user_id = v_user_id
  );
end;
$$;

revoke all on function public.sesion_recuperacion_registrada()
  from public, anon, authenticated, service_role;
grant execute on function public.sesion_recuperacion_registrada() to authenticated;

-- 4. Predicado de restricción usado por RLS y RPC. Mantiene el fail-closed
-- anterior para AMR ausente/vacío/malformado, reconoce AMR `recovery` y
-- reconoce cualquier sesión registrada como recuperación para el usuario y
-- session_id exactos del JWT. Una sesión registrada sigue restringida aunque
-- su autorización haya vencido o se haya revocado. Ante cualquier error
-- restringe (true).
create or replace function public.sesion_es_recuperacion()
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_amr jsonb;
  v_entrada jsonb;
  v_tipo text;
  v_metodo text;
  v_tiene_recovery boolean := false;
  v_user_id uuid;
  v_session_id_texto text;
  v_session_id uuid;
begin
  v_amr := auth.jwt() -> 'amr';

  if v_amr is null then
    return true;
  end if;

  v_tipo := jsonb_typeof(v_amr);

  if v_tipo is distinct from 'array' then
    return true;
  end if;

  if jsonb_array_length(v_amr) = 0 then
    return true;
  end if;

  for v_entrada in
    select value
    from jsonb_array_elements(v_amr)
  loop
    v_tipo := jsonb_typeof(v_entrada);

    if v_tipo = 'string' then
      v_metodo := lower(btrim(v_entrada #>> '{}'));
    elsif v_tipo = 'object' then
      if jsonb_typeof(v_entrada -> 'method') is distinct from 'string' then
        return true;
      end if;
      v_metodo := lower(btrim(v_entrada ->> 'method'));
    else
      return true;
    end if;

    if v_metodo is null or v_metodo = '' then
      return true;
    end if;

    if v_metodo = 'recovery' then
      v_tiene_recovery := true;
    end if;
  end loop;

  if v_tiene_recovery then
    return true;
  end if;

  v_user_id := auth.uid();
  v_session_id_texto := auth.jwt() ->> 'session_id';

  if v_user_id is null then
    return false;
  end if;

  if v_session_id_texto is null then
    return false;
  end if;

  if v_session_id_texto !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;

  begin
    v_session_id := v_session_id_texto::uuid;
  exception
    when others then
      return false;
  end;

  return exists (
    select 1
    from private.sesiones_recuperacion r
    where r.session_id = v_session_id
      and r.user_id = v_user_id
  );
exception
  when others then
    return true;
end;
$$;

revoke all on function public.sesion_es_recuperacion()
  from public, anon, authenticated, service_role;
grant execute on function public.sesion_es_recuperacion() to authenticated;

-- 5. Escritura privilegiada del registro. Solo service_role puede ejecutarla
-- desde el servidor. Verifica que la sesión exista en auth.sessions y que
-- pertenezca exactamente al user_id recibido. La vigencia es corta (15 min).
-- No borra registros vencidos/revocados: se conservan para seguir bloqueando
-- esa sesión hasta que auth.sessions la elimine por la FK.
create or replace function public.recuperacion_registrar_sesion(
  p_user_id uuid,
  p_session_id uuid
)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ahora timestamptz;
  v_expira_en timestamptz;
begin
  if p_user_id is null or p_session_id is null then
    raise exception 'Sesión inválida' using errcode = '22023';
  end if;

  if not exists (
    select 1
    from auth.sessions s
    where s.id = p_session_id
      and s.user_id = p_user_id
  ) then
    raise exception 'Sesión no encontrada' using errcode = 'P0002';
  end if;

  v_ahora := clock_timestamp();
  v_expira_en := v_ahora + interval '15 minutes';

  insert into private.sesiones_recuperacion (
    session_id,
    user_id,
    creada_en,
    expira_en,
    revocada_en
  )
  values (
    p_session_id,
    p_user_id,
    v_ahora,
    v_expira_en,
    null
  )
  on conflict (session_id) do update
  set
    user_id = excluded.user_id,
    creada_en = excluded.creada_en,
    expira_en = excluded.expira_en,
    revocada_en = excluded.revocada_en;

  return v_expira_en;
end;
$$;

revoke all on function public.recuperacion_registrar_sesion(uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.recuperacion_registrar_sesion(uuid, uuid)
  to service_role;

-- 6. Invalidación explícita de la autorización de una sesión exacta. Marca la
-- fila como revocada en lugar de eliminarla para que la sesión no pueda
-- degradarse a normal mientras el cookie/JWT siga existiendo. También solo
-- puede invocarse desde el servidor con service_role.
create or replace function public.recuperacion_invalidar_sesion(
  p_user_id uuid,
  p_session_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user_id is null or p_session_id is null then
    return false;
  end if;

  update private.sesiones_recuperacion r
  set revocada_en = coalesce(r.revocada_en, clock_timestamp())
  where r.user_id = p_user_id
    and r.session_id = p_session_id;

  return found;
end;
$$;

revoke all on function public.recuperacion_invalidar_sesion(uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.recuperacion_invalidar_sesion(uuid, uuid)
  to service_role;

-- 7. Defensa en base: cualquier cambio efectivo de contraseña revoca todas las
-- autorizaciones de recuperación del usuario, incluso si el servidor no
-- alcanza a llamar a la RPC de invalidación después de updateUser. Las filas se
-- conservan revocadas para bloquear esas sesiones hasta que se eliminen.
create or replace function private.invalidar_recuperacion_al_cambiar_password()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.encrypted_password is distinct from old.encrypted_password then
    update private.sesiones_recuperacion r
    set revocada_en = coalesce(r.revocada_en, clock_timestamp())
    where r.user_id = new.id;
  end if;

  return new;
end;
$$;

revoke all on function private.invalidar_recuperacion_al_cambiar_password()
  from public, anon, authenticated, service_role;

drop trigger if exists invalidar_recuperacion_al_cambiar_password on auth.users;
create trigger invalidar_recuperacion_al_cambiar_password
  after update of encrypted_password on auth.users
  for each row
  execute function private.invalidar_recuperacion_al_cambiar_password();
