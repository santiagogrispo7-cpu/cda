-- Migración K: cuenta personal independiente de la solicitud de membresía.
--
-- Requiere las migraciones A–I aplicadas. No modifica datos existentes, no
-- elimina columnas ni funciones de negocio y no cambia las RPC de aprobación,
-- rechazo, reapertura, expiración o membresía.
--
-- 1. El alta en Supabase Auth crea únicamente la cuenta personal: el trigger
--    socios_handle_new_user se conserva pero deja de insertar en public.socios.
-- 2. La solicitud de membresía se crea después, con la sesión normal y el
--    correo confirmado del usuario, mediante la RPC solicitar_asociacion.
--    La RPC es la única vía de alta de solicitudes para usuarios autenticados:
--    fija user_id = auth.uid(), rol = 'socio', estado = 'pendiente', email y
--    confirmado_en desde auth.users, membresia_estado NULL y expira_en a 14
--    días; registra los eventos creada y correo_confirmado en la misma
--    transacción. No permite fijar roles, estado, membresía ni revisión.

-- 1. Trigger de alta de auth.users: no-op. Se conserva el trigger existente y
--    sus permisos revocados. Los usuarios creados por el personal o por el
--    registro público ya no generan filas en public.socios automáticamente.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  return new;
end;
$$;

revoke all on function public.handle_new_user()
  from public, anon, authenticated, service_role;

-- 2. Alta de solicitud de membresía para la cuenta personal autenticada.
--    Valida y normaliza los datos personales en el servidor; cualquier error
--    de duplicado se traduce a un mensaje seguro y distinto por cuenta o DNI.
create or replace function public.solicitar_asociacion(
  p_dni text,
  p_nombre text,
  p_apellido text,
  p_fecha_nacimiento date,
  p_telefono text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_email text;
  v_confirmado_en timestamptz;
  v_dni text;
  v_nombre text;
  v_apellido text;
  v_telefono text;
  v_ahora timestamptz;
  v_socio_id uuid;
  v_constraint text;
begin
  if v_user_id is null or public.sesion_es_recuperacion() then
    raise exception 'No autorizado' using errcode = '42501';
  end if;

  select u.email, u.email_confirmed_at
  into v_email, v_confirmado_en
  from auth.users u
  where u.id = v_user_id;

  if not found then
    raise exception 'No autorizado' using errcode = '42501';
  end if;

  if v_confirmado_en is null then
    raise exception 'Tenés que confirmar tu correo electrónico antes de solicitar la membresía'
      using errcode = 'P0001';
  end if;

  v_email := btrim(coalesce(v_email, ''));

  if v_email = '' then
    raise exception 'Tu cuenta no tiene un correo electrónico disponible'
      using errcode = 'P0001';
  end if;

  perform private.expirar_reservas_vencidas();

  if exists (
    select 1
    from public.socios s
    where s.user_id = v_user_id
  ) then
    raise exception 'Ya tenés una solicitud de socio registrada' using errcode = 'P0001';
  end if;

  v_dni := regexp_replace(coalesce(p_dni, ''), '[^0-9]', '', 'g');
  if v_dni !~ '^[0-9]{7,8}$' then
    raise exception 'Ingresá un DNI válido (7 u 8 dígitos).' using errcode = '22023';
  end if;

  v_nombre := btrim(coalesce(p_nombre, ''));
  if char_length(v_nombre) < 2 then
    raise exception 'Ingresá tu nombre.' using errcode = '22023';
  elsif char_length(v_nombre) > 80 then
    raise exception 'El nombre es demasiado largo.' using errcode = '22023';
  elsif v_nombre !~ '^[[:alpha:]][[:alpha:] ''-]*$' then
    raise exception 'Ingresá un nombre válido.' using errcode = '22023';
  end if;

  v_apellido := btrim(coalesce(p_apellido, ''));
  if char_length(v_apellido) < 2 then
    raise exception 'Ingresá tu apellido.' using errcode = '22023';
  elsif char_length(v_apellido) > 80 then
    raise exception 'El apellido es demasiado largo.' using errcode = '22023';
  elsif v_apellido !~ '^[[:alpha:]][[:alpha:] ''-]*$' then
    raise exception 'Ingresá un apellido válido.' using errcode = '22023';
  end if;

  if p_fecha_nacimiento is null then
    raise exception 'Ingresá tu fecha de nacimiento.' using errcode = '22023';
  elsif p_fecha_nacimiento < date '1900-01-01'
    or p_fecha_nacimiento > current_date
  then
    raise exception 'Ingresá una fecha de nacimiento válida.' using errcode = '22023';
  end if;

  v_telefono := btrim(coalesce(p_telefono, ''));
  if v_telefono = '' then
    raise exception 'Ingresá tu teléfono.' using errcode = '22023';
  elsif char_length(v_telefono) > 20 then
    raise exception 'El teléfono es demasiado largo.' using errcode = '22023';
  elsif v_telefono !~ '^[0-9+()\-.[:space:]]{6,20}$'
    or length(regexp_replace(v_telefono, '[^0-9]', '', 'g')) < 6
  then
    raise exception 'Ingresá un teléfono válido.' using errcode = '22023';
  end if;

  if exists (
    select 1
    from public.socios s
    where s.dni = v_dni
      and s.estado in ('pendiente', 'aprobada')
  ) then
    raise exception 'El DNI ya está registrado en una solicitud o socio activo'
      using errcode = '23505';
  end if;

  v_ahora := clock_timestamp();

  begin
    insert into public.socios (
      user_id,
      dni,
      nombre,
      apellido,
      fecha_nacimiento,
      telefono,
      email,
      rol,
      estado,
      confirmado_en,
      expira_en
    )
    values (
      v_user_id,
      v_dni,
      v_nombre,
      v_apellido,
      p_fecha_nacimiento,
      v_telefono,
      v_email,
      'socio',
      'pendiente',
      v_confirmado_en,
      v_ahora + interval '14 days'
    )
    returning id into v_socio_id;
  exception
    when unique_violation then
      get stacked diagnostics v_constraint = constraint_name;
      if v_constraint = 'socios_user_id_key' then
        raise exception 'Ya tenés una solicitud de socio registrada' using errcode = '23505';
      elsif v_constraint = 'socios_dni_activo_uidx' then
        raise exception 'El DNI ya está registrado en una solicitud o socio activo'
          using errcode = '23505';
      else
        raise;
      end if;
  end;

  insert into public.socios_eventos (
    socio_id,
    tipo_evento,
    estado_anterior,
    estado_nuevo,
    actor_user_id,
    actor_tipo,
    motivo,
    creado_en
  )
  values (
    v_socio_id,
    'creada',
    null,
    'pendiente',
    v_user_id,
    'usuario',
    null,
    v_ahora
  );

  -- La solicitud exige correo confirmado, por lo que el hito de confirmación
  -- se registra en la misma transacción que el alta.
  insert into public.socios_eventos (
    socio_id,
    tipo_evento,
    estado_anterior,
    estado_nuevo,
    actor_user_id,
    actor_tipo,
    motivo,
    creado_en
  )
  values (
    v_socio_id,
    'correo_confirmado',
    'pendiente',
    'pendiente',
    v_user_id,
    'usuario',
    null,
    v_ahora
  );

  return v_socio_id;
end;
$$;

revoke all on function public.solicitar_asociacion(text, text, text, date, text)
  from public, anon, authenticated, service_role;
grant execute on function public.solicitar_asociacion(text, text, text, date, text)
  to authenticated;
