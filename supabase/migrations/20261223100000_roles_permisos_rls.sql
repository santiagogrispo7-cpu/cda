-- Migración D: roles definitivos de personal, permisos y RLS.
-- Requiere migraciones 20261222150000, 20261223090000, 20261223090100 y
-- 20261223090200 aplicadas. No modifica tablas, triggers de registro,
-- confirmación o expiración, ni la función de recuperación de socios.

-- 1. Helpers de rol. SECURITY INVOKER: solo leen el JWT firmado, sin tablas.
create or replace function public.rol_personal_actual()
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select v.rol
  from (select auth.jwt() -> 'app_metadata' ->> 'role' as rol) as v
  where v.rol in ('admin_general', 'admin_socios', 'admin_contenido');
$$;

create or replace function public.es_admin_general()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(public.rol_personal_actual() = 'admin_general', false);
$$;

create or replace function public.es_admin_socios()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(public.rol_personal_actual() = 'admin_socios', false);
$$;

create or replace function public.es_admin_contenido()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(public.rol_personal_actual() = 'admin_contenido', false);
$$;

create or replace function public.tiene_acceso_completo()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select public.es_admin_general();
$$;

create or replace function public.puede_gestionar_socios()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(
    public.rol_personal_actual() in ('admin_general', 'admin_socios'),
    false
  );
$$;

create or replace function public.puede_gestionar_contenido()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(
    public.rol_personal_actual() in ('admin_general', 'admin_contenido'),
    false
  );
$$;

-- Compatibilidad: es_admin() pasa a significar solo admin_general.
create or replace function public.es_admin()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select public.tiene_acceso_completo();
$$;

revoke all on function public.rol_personal_actual()
  from public, anon, authenticated, service_role;
revoke all on function public.es_admin_general()
  from public, anon, authenticated, service_role;
revoke all on function public.es_admin_socios()
  from public, anon, authenticated, service_role;
revoke all on function public.es_admin_contenido()
  from public, anon, authenticated, service_role;
revoke all on function public.tiene_acceso_completo()
  from public, anon, authenticated, service_role;
revoke all on function public.puede_gestionar_socios()
  from public, anon, authenticated, service_role;
revoke all on function public.puede_gestionar_contenido()
  from public, anon, authenticated, service_role;
revoke all on function public.es_admin()
  from public, anon, authenticated, service_role;

grant execute on function public.rol_personal_actual() to authenticated;
grant execute on function public.es_admin_general() to authenticated;
grant execute on function public.es_admin_socios() to authenticated;
grant execute on function public.es_admin_contenido() to authenticated;
grant execute on function public.tiene_acceso_completo() to authenticated;
grant execute on function public.puede_gestionar_socios() to authenticated;
grant execute on function public.puede_gestionar_contenido() to authenticated;
grant execute on function public.es_admin() to authenticated;

-- 2. Transición explícita de roles legados en app_metadata.role.
--    public.socios.rol es legado y no se modifica ni se usa como autoridad.
update auth.users
set raw_app_meta_data = jsonb_set(
  coalesce(raw_app_meta_data, '{}'::jsonb),
  '{role}',
  to_jsonb(
    case raw_app_meta_data ->> 'role'
      when 'admin' then 'admin_general'
      when 'contadora' then 'admin_socios'
      when 'secretaria' then 'admin_socios'
      else raw_app_meta_data ->> 'role'
    end
  ),
  true
)
where raw_app_meta_data ->> 'role' in ('admin', 'contadora', 'secretaria');

-- 3. Grants mínimos y políticas RLS.
alter table public.socios enable row level security;
alter table public.socios_eventos enable row level security;

revoke all on table public.socios
  from public, anon, authenticated, service_role;
grant select on table public.socios to authenticated;

revoke all on table public.socios_eventos
  from public, anon, authenticated, service_role;
grant select on table public.socios_eventos to authenticated;

revoke all on sequence public.socios_eventos_id_seq
  from public, anon, authenticated, service_role;

drop policy if exists "socios_select_propio_o_admin" on public.socios;
drop policy if exists "socios_select_propio_o_gestion" on public.socios;

create policy "socios_select_propio_o_gestion"
on public.socios
for select
to authenticated
using (
  (select auth.uid()) is not null
  and (
    user_id = (select auth.uid())
    or (select public.puede_gestionar_socios())
  )
);

drop policy if exists "socios_eventos_select_propio_o_admin" on public.socios_eventos;
drop policy if exists "socios_eventos_select_propio_o_gestion" on public.socios_eventos;

create policy "socios_eventos_select_propio_o_gestion"
on public.socios_eventos
for select
to authenticated
using (
  (select auth.uid()) is not null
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

-- 4. RPC administrativas: pasan a exigir puede_gestionar_socios().
create or replace function public.aprobar_solicitud(p_socio_id uuid)
returns void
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
    raise exception 'La solicitud está vencida' using errcode = 'P0001';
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
end;
$$;

create or replace function public.rechazar_solicitud(p_socio_id uuid, p_motivo text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_estado public.estado_solicitud;
  v_motivo text;
  v_ahora timestamptz;
begin
  if auth.uid() is null
    or public.puede_gestionar_socios() is not true
  then
    raise exception 'No autorizado' using errcode = '42501';
  end if;

  v_motivo := nullif(btrim(coalesce(p_motivo, '')), '');

  if v_motivo is not null and char_length(v_motivo) > 300 then
    raise exception 'El motivo es demasiado largo' using errcode = '22001';
  end if;

  select s.user_id, s.estado
  into v_user_id, v_estado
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

  update public.socios
  set
    estado = 'rechazada',
    expira_en = null,
    motivo_rechazo = v_motivo,
    revisado_por = auth.uid(),
    revisado_en = v_ahora
  where id = p_socio_id
    and estado = 'pendiente'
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
end;
$$;

create or replace function public.reabrir_solicitud_admin(p_socio_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_estado public.estado_solicitud;
  v_motivo text;
  v_confirmado boolean;
  v_ahora timestamptz;
begin
  if auth.uid() is null
    or public.puede_gestionar_socios() is not true
  then
    raise exception 'No autorizado' using errcode = '42501';
  end if;

  v_motivo := nullif(btrim(coalesce(p_motivo, '')), '');

  if v_motivo is null then
    raise exception 'El motivo de reapertura es obligatorio' using errcode = 'P0001';
  end if;

  if char_length(v_motivo) > 300 then
    raise exception 'El motivo es demasiado largo' using errcode = '22001';
  end if;

  perform private.expirar_reservas_vencidas();

  select s.user_id, s.estado
  into v_user_id, v_estado
  from public.socios s
  where s.id = p_socio_id
  for update;

  if not found then
    raise exception 'Solicitud no encontrada' using errcode = 'P0002';
  end if;

  if v_user_id is null then
    raise exception 'La solicitud no tiene una cuenta de usuario asociada'
      using errcode = 'P0001';
  end if;

  if v_user_id = auth.uid() then
    raise exception 'No podés reabrir tu propia solicitud' using errcode = '42501';
  end if;

  if v_estado not in ('rechazada', 'expirada') then
    raise exception 'Solicitud no encontrada o no reabrible' using errcode = 'P0002';
  end if;

  select exists (
    select 1
    from auth.users u
    where u.id = v_user_id
      and u.email_confirmed_at is not null
  )
  into v_confirmado;

  v_ahora := clock_timestamp();

  begin
    update public.socios
    set
      estado = 'pendiente',
      expira_en = case
        when v_confirmado then v_ahora + interval '14 days'
        else v_ahora + interval '48 hours'
      end,
      motivo_rechazo = null,
      revisado_por = auth.uid(),
      revisado_en = v_ahora
    where id = p_socio_id
      and estado in ('rechazada', 'expirada')
      and user_id is distinct from auth.uid();

    if not found then
      raise exception 'Solicitud no encontrada o no reabrible' using errcode = 'P0002';
    end if;
  exception
    when unique_violation then
      raise exception 'El DNI ya no está disponible para reabrir la solicitud'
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
    p_socio_id,
    'reabierta_admin',
    v_estado,
    'pendiente',
    auth.uid(),
    'admin',
    v_motivo,
    v_ahora
  );
end;
$$;

revoke all on function public.aprobar_solicitud(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.rechazar_solicitud(uuid, text)
  from public, anon, authenticated, service_role;
revoke all on function public.reabrir_solicitud_admin(uuid, text)
  from public, anon, authenticated, service_role;

grant execute on function public.aprobar_solicitud(uuid) to authenticated;
grant execute on function public.rechazar_solicitud(uuid, text) to authenticated;
grant execute on function public.reabrir_solicitud_admin(uuid, text) to authenticated;
