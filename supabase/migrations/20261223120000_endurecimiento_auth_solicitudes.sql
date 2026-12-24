-- Migración F: endurecimiento de autenticación, sesiones de recuperación,
-- materialización de solicitudes vencidas y RPC de revisión con retorno
-- tipado. Requiere las migraciones A–E aplicadas.
--
-- Es idempotente, no usa CASCADE ni modifica datos personales. Las RPC que
-- cambian su tipo de retorno se eliminan explícitamente sin CASCADE antes de
-- recrearlas. No se ejecuta automáticamente en esta entrega.

-- 1. Detección estricta de sesión de recuperación a partir del AMR del JWT.
-- Fail-closed: AMR ausente, vacío, no-array o con entradas malformadas se
-- considera sesión de recuperación para bloquear accesos y mutaciones.
create or replace function public.sesion_es_recuperacion()
returns boolean
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_amr jsonb;
  v_entrada jsonb;
  v_tipo text;
  v_metodo text;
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
      return true;
    end if;
  end loop;

  return false;
end;
$$;

revoke all on function public.sesion_es_recuperacion()
  from public, anon, authenticated, service_role;
grant execute on function public.sesion_es_recuperacion() to authenticated;

-- 2. El rol de personal deja de estar disponible durante una sesión de
-- recuperación, incluso si el usuario tiene un rol administrativo legítimo.
create or replace function public.rol_personal_actual()
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select case
    when public.sesion_es_recuperacion() then null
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

-- 3. RLS de lectura: bloquea expresamente sesiones de recuperación y exige
-- usuario autenticado. Se conservan los nombres de las políticas de la D.
drop policy if exists "socios_select_propio_o_gestion" on public.socios;

create policy "socios_select_propio_o_gestion"
on public.socios
for select
to authenticated
using (
  (select auth.uid()) is not null
  and not public.sesion_es_recuperacion()
  and (
    user_id = (select auth.uid())
    or (select public.puede_gestionar_socios())
  )
);

drop policy if exists "socios_eventos_select_propio_o_gestion" on public.socios_eventos;

create policy "socios_eventos_select_propio_o_gestion"
on public.socios_eventos
for select
to authenticated
using (
  (select auth.uid()) is not null
  and not public.sesion_es_recuperacion()
  and (
    (select public.puede_gestionar_socios())
    or exists (
      select 1
      from public.socios s
      where s.id = socios_eventos.socio_id
        and s.user_id = (select auth.uid())
    )
  )
);

-- 4. Materialización perezosa de reservas vencidas invocable por usuarios
-- autenticados. La actualización y el evento de historial se ejecutan en la
-- misma transacción de la RPC y bajo el bloqueo de fila de la función privada.
create or replace function public.materializar_reservas_vencidas()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or public.sesion_es_recuperacion() then
    raise exception 'No autorizado' using errcode = '42501';
  end if;

  perform private.expirar_reservas_vencidas();
end;
$$;

revoke all on function public.materializar_reservas_vencidas()
  from public, anon, authenticated, service_role;
grant execute on function public.materializar_reservas_vencidas() to authenticated;

-- 5. Recuperación de solicitud expirada: conserva la lógica de la B y rechaza
-- sesiones de recuperación de contraseña.
create or replace function public.recuperar_solicitud_expirada()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_socio public.socios%rowtype;
  v_ahora timestamptz;
begin
  if auth.uid() is null or public.sesion_es_recuperacion() then
    raise exception 'No autorizado' using errcode = '42501';
  end if;

  perform private.expirar_reservas_vencidas();

  select *
  into v_socio
  from public.socios s
  where s.user_id = auth.uid()
  for update;

  if not found then
    raise exception 'Solicitud no encontrada' using errcode = 'P0002';
  end if;

  if v_socio.estado <> 'expirada' then
    raise exception 'Solicitud no encontrada o no recuperable' using errcode = 'P0002';
  end if;

  if not exists (
    select 1
    from auth.users u
    where u.id = auth.uid()
      and u.email_confirmed_at is not null
  ) then
    raise exception 'El correo electrónico todavía no está confirmado' using errcode = 'P0001';
  end if;

  v_ahora := clock_timestamp();

  begin
    update public.socios
    set
      estado = 'pendiente',
      expira_en = v_ahora + interval '14 days'
    where id = v_socio.id
      and user_id = auth.uid()
      and estado = 'expirada';

    if not found then
      raise exception 'Solicitud no encontrada o no recuperable' using errcode = 'P0002';
    end if;
  exception
    when unique_violation then
      raise exception 'El DNI ya no está disponible para recuperar la solicitud'
        using errcode = '23505';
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
    v_socio.id,
    'reabierta_usuario',
    'expirada',
    'pendiente',
    auth.uid(),
    'usuario',
    null,
    v_ahora
  );
end;
$$;

revoke all on function public.recuperar_solicitud_expirada()
  from public, anon, authenticated, service_role;
grant execute on function public.recuperar_solicitud_expirada() to authenticated;

-- 6. Retiro de la consulta pública de disponibilidad de DNI para evitar
-- enumeración. Sin CASCADE: si existiera una dependencia inesperada, la
-- migración debe fallar y revisarse en lugar de eliminar objetos ajenos.
drop function if exists public.dni_disponible(text);

-- 7. Aprobación y rechazo con retorno public.estado_solicitud. El cambio de
-- tipo de retorno exige DROP FUNCTION explícito (sin CASCADE) antes de crear.
drop function if exists public.aprobar_solicitud(uuid);
drop function if exists public.rechazar_solicitud(uuid, text);

create function public.aprobar_solicitud(p_socio_id uuid)
returns public.estado_solicitud
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_estado public.estado_solicitud;
  v_expira_en timestamptz;
  v_ahora timestamptz;
begin
  if auth.uid() is null
    or public.sesion_es_recuperacion()
    or public.puede_gestionar_socios() is not true
  then
    raise exception 'No autorizado' using errcode = '42501';
  end if;

  select s.user_id, s.estado, s.expira_en
  into v_user_id, v_estado, v_expira_en
  from public.socios s
  where s.id = p_socio_id
  for update;

  if not found then
    raise exception 'Solicitud no encontrada o ya revisada' using errcode = 'P0002';
  end if;

  if v_user_id = auth.uid() then
    raise exception 'No podés aprobar tu propia solicitud' using errcode = '42501';
  end if;

  if v_estado <> 'pendiente' then
    raise exception 'Solicitud no encontrada o ya revisada' using errcode = 'P0002';
  end if;

  v_ahora := clock_timestamp();

  if v_expira_en is null or v_expira_en <= v_ahora then
    update public.socios
    set estado = 'expirada'
    where id = p_socio_id
      and estado = 'pendiente'
      and (expira_en is null or expira_en <= v_ahora)
      and user_id is distinct from auth.uid();

    if not found then
      raise exception 'Solicitud no encontrada o ya revisada' using errcode = 'P0002';
    end if;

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
      p_socio_id,
      'expirada',
      'pendiente',
      'expirada',
      null,
      'sistema',
      'Reserva vencida',
      v_ahora
    );

    return 'expirada'::public.estado_solicitud;
  end if;

  if not exists (
    select 1
    from auth.users u
    where u.id = v_user_id
      and u.email_confirmed_at is not null
  ) then
    raise exception 'El correo electrónico del socio todavía no está confirmado'
      using errcode = 'P0001';
  end if;

  update public.socios
  set
    estado = 'aprobada',
    expira_en = null,
    motivo_rechazo = null,
    revisado_por = auth.uid(),
    revisado_en = v_ahora
  where id = p_socio_id
    and estado = 'pendiente'
    and expira_en > v_ahora
    and user_id is distinct from auth.uid();

  if not found then
    raise exception 'Solicitud no encontrada o ya revisada' using errcode = 'P0002';
  end if;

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
    p_socio_id,
    'aprobada',
    'pendiente',
    'aprobada',
    auth.uid(),
    'admin',
    null,
    v_ahora
  );

  return 'aprobada'::public.estado_solicitud;
end;
$$;

create function public.rechazar_solicitud(p_socio_id uuid, p_motivo text default null)
returns public.estado_solicitud
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_estado public.estado_solicitud;
  v_expira_en timestamptz;
  v_motivo text;
  v_ahora timestamptz;
begin
  if auth.uid() is null
    or public.sesion_es_recuperacion()
    or public.puede_gestionar_socios() is not true
  then
    raise exception 'No autorizado' using errcode = '42501';
  end if;

  v_motivo := nullif(btrim(coalesce(p_motivo, '')), '');

  if v_motivo is not null and char_length(v_motivo) > 300 then
    raise exception 'El motivo es demasiado largo' using errcode = '22001';
  end if;

  select s.user_id, s.estado, s.expira_en
  into v_user_id, v_estado, v_expira_en
  from public.socios s
  where s.id = p_socio_id
  for update;

  if not found then
    raise exception 'Solicitud no encontrada o ya revisada' using errcode = 'P0002';
  end if;

  if v_user_id = auth.uid() then
    raise exception 'No podés rechazar tu propia solicitud' using errcode = '42501';
  end if;

  if v_estado <> 'pendiente' then
    raise exception 'Solicitud no encontrada o ya revisada' using errcode = 'P0002';
  end if;

  v_ahora := clock_timestamp();

  if v_expira_en is null or v_expira_en <= v_ahora then
    update public.socios
    set estado = 'expirada'
    where id = p_socio_id
      and estado = 'pendiente'
      and (expira_en is null or expira_en <= v_ahora)
      and user_id is distinct from auth.uid();

    if not found then
      raise exception 'Solicitud no encontrada o ya revisada' using errcode = 'P0002';
    end if;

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
      p_socio_id,
      'expirada',
      'pendiente',
      'expirada',
      null,
      'sistema',
      'Reserva vencida',
      v_ahora
    );

    return 'expirada'::public.estado_solicitud;
  end if;

  update public.socios
  set
    estado = 'rechazada',
    expira_en = null,
    motivo_rechazo = v_motivo,
    revisado_por = auth.uid(),
    revisado_en = v_ahora
  where id = p_socio_id
    and estado = 'pendiente'
    and expira_en > v_ahora
    and user_id is distinct from auth.uid();

  if not found then
    raise exception 'Solicitud no encontrada o ya revisada' using errcode = 'P0002';
  end if;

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
    p_socio_id,
    'rechazada',
    'pendiente',
    'rechazada',
    auth.uid(),
    'admin',
    v_motivo,
    v_ahora
  );

  return 'rechazada'::public.estado_solicitud;
end;
$$;

revoke all on function public.aprobar_solicitud(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.rechazar_solicitud(uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.aprobar_solicitud(uuid) to authenticated;
grant execute on function public.rechazar_solicitud(uuid, text) to authenticated;
