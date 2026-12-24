-- Migración G: recuperación de contraseña administrativa.
--
-- Crea un flujo propio, separado de la recuperación nativa de socios, con
-- tokens de un solo uso almacenados únicamente como hash SHA-256, bloqueo
-- persistente de la cuenta administrativa y RPC exclusivas para service_role.
-- Requiere las migraciones A–F aplicadas. No modifica datos personales ni las
-- migraciones anteriores.

create schema if not exists private;

-- El schema private no se expone por PostgREST ni se otorga a roles de la API.
revoke all on schema private from public, anon, authenticated, service_role;

-- 1. Procesos de recuperación administrativa. Solo guarda el hash del token,
-- nunca el token en claro. El estado activo mantiene el bloqueo aunque el
-- proceso expire o falle; solo se libera al completar o cancelar explícitamente.
create table if not exists private.recuperacion_admin_procesos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  token_hash text not null,
  estado text not null default 'pendiente',
  creada_en timestamptz not null default clock_timestamp(),
  expira_en timestamptz not null,
  token_consumido_en timestamptz,
  completada_en timestamptz,
  cancelada_en timestamptz,
  fallida_en timestamptz,
  actualizada_en timestamptz not null default clock_timestamp(),
  motivo_fallo text,
  motivo_cancelacion text,
  constraint recuperacion_admin_procesos_token_hash_unique unique (token_hash),
  constraint recuperacion_admin_procesos_token_hash_check check (
    token_hash ~ '^[0-9a-f]{64}$'
  ),
  constraint recuperacion_admin_procesos_estado_check check (
    estado in ('pendiente', 'procesando', 'completada', 'cancelada', 'fallida', 'expirada')
  ),
  constraint recuperacion_admin_procesos_expira_en_check check (expira_en > creada_en),
  constraint recuperacion_admin_procesos_motivo_fallo_check check (
    motivo_fallo is null or char_length(motivo_fallo) <= 300
  ),
  constraint recuperacion_admin_procesos_motivo_cancelacion_check check (
    motivo_cancelacion is null or char_length(motivo_cancelacion) <= 300
  )
);

-- Un solo proceso activo por administrador. Los estados terminales
-- (completada/cancelada) no reservan el índice.
create unique index if not exists recuperacion_admin_procesos_activo_uidx
  on private.recuperacion_admin_procesos (user_id)
  where estado in ('pendiente', 'procesando', 'fallida', 'expirada');

create index if not exists recuperacion_admin_procesos_user_creada_idx
  on private.recuperacion_admin_procesos (user_id, creada_en desc);

alter table private.recuperacion_admin_procesos enable row level security;

-- Sin políticas: RLS deniega por defecto. Además se revocan todos los
-- privilegios directos de los roles de la API, incluido service_role.
-- Las RPC SECURITY DEFINER de public son la única vía de acceso.
revoke all on table private.recuperacion_admin_procesos
  from public, anon, authenticated, service_role;

-- 1.b. Defensa en base para el cambio de contraseña administrativa. Cualquier
-- actualización de auth.users.encrypted_password de una cuenta con rol
-- administrativo exige un proceso en estado procesando para ese usuario. Así
-- tampoco una llamada directa a la API de Auth puede cambiar la contraseña de
-- un administrador sin consumir antes un token propio.
create or replace function private.proteger_password_administrativo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old_rol text := old.raw_app_meta_data ->> 'role';
  v_new_rol text := new.raw_app_meta_data ->> 'role';
begin
  if coalesce(v_old_rol, '') not in (
      'admin_general', 'admin_socios', 'admin_contenido'
    )
    and coalesce(v_new_rol, '') not in (
      'admin_general', 'admin_socios', 'admin_contenido'
    ) then
    return new;
  end if;

  if new.encrypted_password is not distinct from old.encrypted_password then
    return new;
  end if;

  if exists (
    select 1
    from private.recuperacion_admin_procesos p
    where p.user_id = new.id
      and p.estado = 'procesando'
      and p.token_consumido_en is not null
  ) then
    return new;
  end if;

  raise exception 'Cambio de contraseña administrativa no autorizado'
    using errcode = '42501';
end;
$$;

revoke all on function private.proteger_password_administrativo()
  from public, anon, authenticated, service_role;

drop trigger if exists proteger_password_administrativo on auth.users;
create trigger proteger_password_administrativo
  before update of encrypted_password on auth.users
  for each row
  execute function private.proteger_password_administrativo();

-- 2. Chequeo centralizado de bloqueo administrativo. Es fail-closed: sin
-- usuario, sin iat numérico válido, positivo y no futuro (con margen de reloj),
-- o ante cualquier error de lectura se considera bloqueado. Un proceso activo
-- (incluidos vencido y fallido) bloquea la cuenta; una recuperación completada
-- invalida las sesiones emitidas antes de completarla.
create or replace function public.acceso_administrativo_bloqueado()
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_iat_texto text;
  v_iat numeric;
  v_ahora numeric;
  v_ultima_completada timestamptz;
begin
  v_user_id := auth.uid();

  if v_user_id is null then
    return true;
  end if;

  v_iat_texto := auth.jwt() ->> 'iat';

  if v_iat_texto is null or v_iat_texto !~ '^[0-9]+(\.[0-9]+)?$' then
    return true;
  end if;

  v_iat := v_iat_texto::numeric;
  v_ahora := extract(epoch from now());

  if v_iat <= 0 or v_iat > v_ahora + 300 then
    return true;
  end if;

  if exists (
    select 1
    from private.recuperacion_admin_procesos p
    where p.user_id = v_user_id
      and p.estado in ('pendiente', 'procesando', 'fallida', 'expirada')
  ) then
    return true;
  end if;

  select max(p.completada_en)
  into v_ultima_completada
  from private.recuperacion_admin_procesos p
  where p.user_id = v_user_id
    and p.estado = 'completada'
    and p.completada_en is not null;

  if v_ultima_completada is not null
    and v_iat < extract(epoch from v_ultima_completada)::numeric
  then
    return true;
  end if;

  return false;
exception
  when others then
    return true;
end;
$$;

revoke all on function public.acceso_administrativo_bloqueado()
  from public, anon, authenticated, service_role;
grant execute on function public.acceso_administrativo_bloqueado() to authenticated;

-- 3. El rol de personal deja de estar disponible durante una sesión de
-- recuperación nativa o mientras la cuenta administrativa esté bloqueada.
-- Como los helpers de permisos y las RPC administrativas derivan de esta
-- función, el bloqueo también aplica a RLS y a llamadas RPC directas.
create or replace function public.rol_personal_actual()
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select case
    when public.sesion_es_recuperacion()
      or public.acceso_administrativo_bloqueado() then null
    else (
      select v.rol
      from (select auth.jwt() -> 'app_metadata' ->> 'role' as rol) as v
      where v.rol in ('admin_general', 'admin_socios', 'admin_contenido')
    )
  end;
$$;

revoke all on function public.rol_personal_actual()
  from public, anon, authenticated, service_role;
grant execute on function public.rol_personal_actual() to authenticated;

-- 4. RPC internas del flujo. Todas son SECURITY DEFINER, usan search_path
-- vacío y solo pueden ser ejecutadas por service_role desde el servidor.
-- No reciben user_id del cliente: la identidad se resuelve desde auth.users
-- o desde la fila del proceso ya validada en base.

create or replace function public.admin_recuperacion_solicitar(
  p_email text,
  p_token_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
  v_user_id uuid;
  v_ahora timestamptz;
  v_proceso_id uuid;
  v_expira_en timestamptz;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Token inválido' using errcode = '22023';
  end if;

  v_email := lower(btrim(coalesce(p_email, '')));

  if v_email = '' or char_length(v_email) > 254 then
    return jsonb_build_object('resultado', 'no_encontrado');
  end if;

  select u.id
  into v_user_id
  from auth.users u
  where lower(btrim(coalesce(u.email, ''))) = v_email
    and u.email_confirmed_at is not null
    and u.raw_app_meta_data ->> 'role' in (
      'admin_general',
      'admin_socios',
      'admin_contenido'
    )
  limit 1;

  if v_user_id is null then
    return jsonb_build_object('resultado', 'no_encontrado');
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('recuperacion_admin:' || v_user_id::text, 0)
  );

  v_ahora := clock_timestamp();

  if exists (
    select 1
    from private.recuperacion_admin_procesos p
    where p.user_id = v_user_id
      and p.estado = 'procesando'
      and p.expira_en > v_ahora
  ) then
    return jsonb_build_object('resultado', 'en_proceso');
  end if;

  update private.recuperacion_admin_procesos p
  set
    estado = 'cancelada',
    cancelada_en = v_ahora,
    motivo_cancelacion = 'Reemplazada por una nueva solicitud de recuperación',
    actualizada_en = v_ahora
  where p.user_id = v_user_id
    and (
      p.estado in ('pendiente', 'fallida', 'expirada')
      or (p.estado = 'procesando' and p.expira_en <= v_ahora)
    );

  v_expira_en := v_ahora + interval '20 minutes';

  insert into private.recuperacion_admin_procesos (
    user_id,
    token_hash,
    estado,
    creada_en,
    expira_en,
    actualizada_en
  )
  values (
    v_user_id,
    p_token_hash,
    'pendiente',
    v_ahora,
    v_expira_en,
    v_ahora
  )
  returning id into v_proceso_id;

  return jsonb_build_object(
    'resultado', 'creado',
    'proceso_id', v_proceso_id,
    'expira_en', v_expira_en
  );
end;
$$;

create or replace function public.admin_recuperacion_consultar(
  p_token_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_proceso private.recuperacion_admin_procesos%rowtype;
  v_ahora timestamptz;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('resultado', 'invalido');
  end if;

  select *
  into v_proceso
  from private.recuperacion_admin_procesos p
  where p.token_hash = p_token_hash
  for update;

  if not found then
    return jsonb_build_object('resultado', 'invalido');
  end if;

  v_ahora := clock_timestamp();

  if v_proceso.estado = 'pendiente' and v_proceso.expira_en <= v_ahora then
    update private.recuperacion_admin_procesos
    set
      estado = 'expirada',
      actualizada_en = v_ahora
    where id = v_proceso.id
      and estado = 'pendiente';

    v_proceso.estado := 'expirada';
  end if;

  if v_proceso.estado = 'pendiente' then
    return jsonb_build_object(
      'resultado', 'valido',
      'expira_en', v_proceso.expira_en
    );
  end if;

  if v_proceso.estado in ('procesando', 'completada') then
    return jsonb_build_object('resultado', 'usado');
  end if;

  if v_proceso.estado in ('expirada', 'fallida', 'cancelada') then
    return jsonb_build_object('resultado', 'expirado');
  end if;

  return jsonb_build_object('resultado', 'invalido');
end;
$$;

create or replace function public.admin_recuperacion_consumir(
  p_token_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_proceso private.recuperacion_admin_procesos%rowtype;
  v_ahora timestamptz;
  v_autorizado boolean;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('resultado', 'invalido');
  end if;

  select *
  into v_proceso
  from private.recuperacion_admin_procesos p
  where p.token_hash = p_token_hash
  for update;

  if not found then
    return jsonb_build_object('resultado', 'invalido');
  end if;

  v_ahora := clock_timestamp();

  if v_proceso.estado = 'pendiente' and v_proceso.expira_en <= v_ahora then
    update private.recuperacion_admin_procesos
    set
      estado = 'expirada',
      actualizada_en = v_ahora
    where id = v_proceso.id
      and estado = 'pendiente';

    return jsonb_build_object('resultado', 'expirado');
  end if;

  if v_proceso.estado <> 'pendiente' then
    return jsonb_build_object('resultado', 'usado');
  end if;

  select exists (
    select 1
    from auth.users u
    where u.id = v_proceso.user_id
      and u.email_confirmed_at is not null
      and u.raw_app_meta_data ->> 'role' in (
        'admin_general',
        'admin_socios',
        'admin_contenido'
      )
  )
  into v_autorizado;

  if not v_autorizado then
    update private.recuperacion_admin_procesos
    set
      estado = 'fallida',
      fallida_en = v_ahora,
      motivo_fallo = 'La cuenta ya no tiene autorización administrativa',
      actualizada_en = v_ahora
    where id = v_proceso.id
      and estado = 'pendiente';

    return jsonb_build_object('resultado', 'no_autorizado');
  end if;

  update private.recuperacion_admin_procesos
  set
    estado = 'procesando',
    token_consumido_en = v_ahora,
    actualizada_en = v_ahora
  where id = v_proceso.id
    and estado = 'pendiente';

  if not found then
    return jsonb_build_object('resultado', 'usado');
  end if;

  return jsonb_build_object(
    'resultado', 'consumido',
    'proceso_id', v_proceso.id,
    'user_id', v_proceso.user_id,
    'expira_en', v_proceso.expira_en
  );
end;
$$;

create or replace function public.admin_recuperacion_fallar(
  p_proceso_id uuid,
  p_motivo text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_proceso private.recuperacion_admin_procesos%rowtype;
  v_motivo text;
  v_ahora timestamptz;
  v_fallida_en timestamptz;
begin
  v_motivo := nullif(btrim(coalesce(p_motivo, '')), '');

  if v_motivo is not null and char_length(v_motivo) > 300 then
    raise exception 'El motivo es demasiado largo' using errcode = '22001';
  end if;

  select *
  into v_proceso
  from private.recuperacion_admin_procesos p
  where p.id = p_proceso_id
  for update;

  if not found then
    return jsonb_build_object('resultado', 'no_encontrado');
  end if;

  if v_proceso.estado not in ('pendiente', 'procesando') then
    return jsonb_build_object('resultado', 'estado_invalido');
  end if;

  v_ahora := clock_timestamp();

  update private.recuperacion_admin_procesos
  set
    estado = 'fallida',
    fallida_en = v_ahora,
    motivo_fallo = v_motivo,
    actualizada_en = v_ahora
  where id = v_proceso.id
    and estado in ('pendiente', 'procesando')
  returning fallida_en into v_fallida_en;

  if not found then
    return jsonb_build_object('resultado', 'estado_invalido');
  end if;

  return jsonb_build_object(
    'resultado', 'fallida',
    'fallida_en', v_fallida_en
  );
end;
$$;

create or replace function public.admin_recuperacion_completar(
  p_proceso_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_proceso private.recuperacion_admin_procesos%rowtype;
  v_ahora timestamptz;
  v_completada_en timestamptz;
begin
  select *
  into v_proceso
  from private.recuperacion_admin_procesos p
  where p.id = p_proceso_id
  for update;

  if not found then
    return jsonb_build_object('resultado', 'no_encontrado');
  end if;

  if v_proceso.estado <> 'procesando' then
    return jsonb_build_object('resultado', 'estado_invalido');
  end if;

  v_ahora := clock_timestamp();

  update private.recuperacion_admin_procesos
  set
    estado = 'completada',
    completada_en = v_ahora,
    actualizada_en = v_ahora
  where id = v_proceso.id
    and estado = 'procesando'
  returning completada_en into v_completada_en;

  if not found then
    return jsonb_build_object('resultado', 'estado_invalido');
  end if;

  return jsonb_build_object(
    'resultado', 'completado',
    'completada_en', v_completada_en
  );
end;
$$;

create or replace function public.admin_recuperacion_cancelar(
  p_proceso_id uuid,
  p_motivo text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_proceso private.recuperacion_admin_procesos%rowtype;
  v_motivo text;
  v_ahora timestamptz;
  v_cancelada_en timestamptz;
begin
  v_motivo := nullif(btrim(coalesce(p_motivo, '')), '');

  if v_motivo is not null and char_length(v_motivo) > 300 then
    raise exception 'El motivo es demasiado largo' using errcode = '22001';
  end if;

  select *
  into v_proceso
  from private.recuperacion_admin_procesos p
  where p.id = p_proceso_id
  for update;

  if not found then
    return jsonb_build_object('resultado', 'no_encontrado');
  end if;

  if v_proceso.estado not in ('pendiente', 'fallida', 'expirada') then
    return jsonb_build_object('resultado', 'estado_invalido');
  end if;

  v_ahora := clock_timestamp();

  update private.recuperacion_admin_procesos
  set
    estado = 'cancelada',
    cancelada_en = v_ahora,
    motivo_cancelacion = v_motivo,
    actualizada_en = v_ahora
  where id = v_proceso.id
    and estado in ('pendiente', 'fallida', 'expirada')
  returning cancelada_en into v_cancelada_en;

  if not found then
    return jsonb_build_object('resultado', 'estado_invalido');
  end if;

  return jsonb_build_object(
    'resultado', 'cancelada',
    'cancelada_en', v_cancelada_en
  );
end;
$$;

create or replace function public.admin_recuperacion_revocar_sesiones(
  p_user_id uuid
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sesiones integer;
  v_proceso_procesando boolean;
begin
  if p_user_id is null then
    raise exception 'Usuario inválido' using errcode = '22023';
  end if;

  -- Solo revocar si el usuario tiene un proceso de recuperación en
  -- estado procesando (consumido pero aún no completado/cancelado).
  select exists (
    select 1
    from private.recuperacion_admin_procesos p
    where p.user_id = p_user_id
      and p.estado = 'procesando'
  )
  into v_proceso_procesando;

  if not v_proceso_procesando then
    return 0;
  end if;

  delete from auth.refresh_tokens rt
  where rt.user_id::text = p_user_id::text;

  delete from auth.sessions s
  where s.user_id::text = p_user_id::text;

  get diagnostics v_sesiones = row_count;
  return v_sesiones;
end;
$$;

-- 5. RPC de verificación de correo administrativo. Se usa antes de invocar
-- el flujo nativo de Supabase Auth para saber si un correo pertenece a una
-- cuenta administrativa y evitar que un atacante active `resetPasswordForEmail`
-- sobre un administrador desde el flujo de socio.
create or replace function public.admin_recuperacion_email_es_admin(
  p_email text
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_email text;
begin
  if p_email is null then
    return false;
  end if;

  v_email := lower(btrim(coalesce(p_email, '')));

  if v_email = '' or char_length(v_email) > 254 then
    return false;
  end if;

  return exists (
    select 1
    from auth.users u
    where lower(btrim(coalesce(u.email, ''))) = v_email
      and u.email_confirmed_at is not null
      and u.raw_app_meta_data ->> 'role' in (
        'admin_general',
        'admin_socios',
        'admin_contenido'
      )
    limit 1
  );
end;
$$;

revoke all on function public.admin_recuperacion_email_es_admin(text)
  from public, anon, authenticated, service_role;

grant execute on function public.admin_recuperacion_email_es_admin(text)
  to service_role;

-- 6. Privilegios: las RPC del flujo administrativo solo se otorgan a
-- service_role (uso exclusivo desde el servidor). Los roles de la API distintos
-- de service_role no pueden invocarlas ni acceder a la tabla privada.
revoke all on function public.admin_recuperacion_solicitar(text, text)
  from public, anon, authenticated, service_role;
revoke all on function public.admin_recuperacion_consultar(text)
  from public, anon, authenticated, service_role;
revoke all on function public.admin_recuperacion_consumir(text)
  from public, anon, authenticated, service_role;
revoke all on function public.admin_recuperacion_fallar(uuid, text)
  from public, anon, authenticated, service_role;
revoke all on function public.admin_recuperacion_completar(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.admin_recuperacion_cancelar(uuid, text)
  from public, anon, authenticated, service_role;
revoke all on function public.admin_recuperacion_revocar_sesiones(uuid)
  from public, anon, authenticated, service_role;

grant execute on function public.admin_recuperacion_solicitar(text, text)
  to service_role;
grant execute on function public.admin_recuperacion_consultar(text)
  to service_role;
grant execute on function public.admin_recuperacion_consumir(text)
  to service_role;
grant execute on function public.admin_recuperacion_fallar(uuid, text)
  to service_role;
grant execute on function public.admin_recuperacion_completar(uuid)
  to service_role;
grant execute on function public.admin_recuperacion_cancelar(uuid, text)
  to service_role;
grant execute on function public.admin_recuperacion_revocar_sesiones(uuid)
  to service_role;
