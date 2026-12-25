-- Migración B: reserva temporal de DNI, vencimientos, historial de eventos,
-- recuperación y reapertura controlada.
--
-- Requiere que la migración A (20261223090000_estado_expirada_enum.sql) ya
-- haya sido confirmada. Aplicar en una ventana de mantenimiento, con las altas
-- públicas pausadas, y con backup previo del proyecto Supabase.

create schema if not exists private;

revoke all on schema private from public, anon, authenticated, service_role;

create table if not exists public.socios_eventos (
  id bigint generated always as identity primary key,
  socio_id uuid not null references public.socios (id) on delete restrict,
  tipo_evento text not null,
  estado_anterior public.estado_solicitud,
  estado_nuevo public.estado_solicitud,
  actor_user_id uuid,
  actor_tipo text not null,
  motivo text,
  creado_en timestamptz not null default clock_timestamp(),
  constraint socios_eventos_tipo_evento_check check (
    tipo_evento in (
      'creada',
      'correo_confirmado',
      'expirada',
      'aprobada',
      'rechazada',
      'reabierta_usuario',
      'reabierta_admin'
    )
  ),
  constraint socios_eventos_actor_tipo_check check (
    actor_tipo in ('usuario', 'admin', 'sistema')
  ),
  constraint socios_eventos_motivo_largo_check check (
    motivo is null or char_length(motivo) <= 300
  )
);

create index if not exists socios_eventos_socio_creado_idx
  on public.socios_eventos (socio_id, creado_en, id);

alter table public.socios_eventos enable row level security;

revoke all on table public.socios_eventos
  from public, anon, authenticated, service_role;

grant select on table public.socios_eventos to authenticated;

drop policy if exists "socios_eventos_select_propio_o_admin" on public.socios_eventos;

create policy "socios_eventos_select_propio_o_admin"
on public.socios_eventos
for select
to authenticated
using (
  public.es_admin()
  or exists (
    select 1
    from public.socios s
    where s.id = socios_eventos.socio_id
      and s.user_id = (select auth.uid())
  )
);

-- La tabla public.socios se bloquea para evitar altas concurrentes durante el
-- backfill y el cambio de unicidad. Si no se obtiene el lock en el tiempo
-- acotado, la migración aborta completa y puede reintentarse.
begin;
set local lock_timeout = '10s';
set local statement_timeout = '120s';

lock table public.socios in access exclusive mode;
commit;

alter table public.socios
  add column expira_en timestamptz,
  add column confirmado_en timestamptz;

alter table public.socios
  drop constraint socios_user_id_fkey;

alter table public.socios
  alter column user_id drop not null;

alter table public.socios
  add constraint socios_user_id_fkey
  foreign key (user_id) references auth.users (id) on delete set null;

-- Backfill 1: confirmado_en y expira_en según el estado y la confirmación real
-- de Supabase Auth. No modifica DNI, rol, user_id ni datos personales.
update public.socios s
set
  confirmado_en = u.email_confirmed_at,
  expira_en = case
    when s.estado in ('aprobada', 'rechazada') then null
    when s.estado = 'pendiente' and u.email_confirmed_at is null
      then s.created_at + interval '48 hours'
    when s.estado = 'pendiente' and u.email_confirmed_at is not null
      then u.email_confirmed_at + interval '14 days'
  end
from auth.users u
where u.id = s.user_id;

-- Backfill 2: las solicitudes pendientes ya vencidas pasan a expirada y
-- liberan el DNI. Se conserva expira_en original y se registra el evento.
with vencidas as (
  update public.socios
  set estado = 'expirada'
  where estado = 'pendiente'
    and expira_en <= clock_timestamp()
  returning id
),
eventos as (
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
  select
    id,
    'expirada',
    'pendiente'::public.estado_solicitud,
    'expirada'::public.estado_solicitud,
    null,
    'sistema',
    'Migración: reserva vencida',
    clock_timestamp()
  from vencidas
  returning id
)
select count(*) from eventos;

-- Backfill 3: historial base para las filas existentes. La tabla estaba vacía
-- antes de esta migración.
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
select
  s.id,
  'creada',
  null,
  'pendiente'::public.estado_solicitud,
  s.user_id,
  'usuario',
  null,
  s.created_at
from public.socios s;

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
select
  s.id,
  'correo_confirmado',
  'pendiente'::public.estado_solicitud,
  'pendiente'::public.estado_solicitud,
  s.user_id,
  'usuario',
  null,
  s.confirmado_en
from public.socios s
where s.confirmado_en is not null;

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
select
  s.id,
  case when s.estado = 'aprobada' then 'aprobada' else 'rechazada' end,
  'pendiente'::public.estado_solicitud,
  s.estado,
  s.revisado_por,
  'admin',
  case when s.estado = 'rechazada' then left(s.motivo_rechazo, 300) else null end,
  coalesce(s.revisado_en, s.updated_at, s.created_at)
from public.socios s
where s.estado in ('aprobada', 'rechazada');

-- Integridad de expira_en: pendiente/expirada siempre tienen fecha límite;
-- aprobada/rechazada siempre tienen expira_en NULL.
alter table public.socios
  add constraint socios_expira_en_por_estado check (
    (estado in ('pendiente', 'expirada') and expira_en is not null)
    or (estado in ('aprobada', 'rechazada') and expira_en is null)
  );

-- Unicidad parcial: solo las solicitudes activas (pendiente o aprobada)
-- reservan el DNI. Las filas históricas rechazada/expirada no lo bloquean.
create unique index socios_dni_activo_uidx
  on public.socios (dni)
  where estado in ('pendiente', 'aprobada');

alter table public.socios
  drop constraint socios_dni_key;

create index socios_dni_idx on public.socios (dni);

create index socios_pendiente_expira_idx
  on public.socios (expira_en)
  where estado = 'pendiente';

drop index if exists public.socios_user_id_idx;

-- Función interna de vencimiento. Vive en el schema private (no expuesto por
-- PostgREST) y no tiene EXECUTE otorgado a roles de la API.
create or replace function private.expirar_reservas_vencidas()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ahora timestamptz := clock_timestamp();
  v_cantidad integer;
begin
  with vencidas as (
    update public.socios
    set estado = 'expirada'
    where estado = 'pendiente'
      and expira_en <= v_ahora
    returning id
  ),
  eventos as (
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
    select
      id,
      'expirada',
      'pendiente'::public.estado_solicitud,
      'expirada'::public.estado_solicitud,
      null,
      'sistema',
      'Reserva vencida',
      v_ahora
    from vencidas
    returning id
  )
  select count(*)::integer into v_cantidad
  from eventos;

  return v_cantidad;
end;
$$;

revoke all on function private.expirar_reservas_vencidas()
  from public, anon, authenticated, service_role;

-- Consulta pública (sin datos personales) para el paso 1 del registro.
-- Considera ocupado un DNI con socio aprobado o con reserva vigente.
create or replace function public.dni_disponible(p_dni text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when regexp_replace(coalesce(p_dni, ''), '[^0-9]', '', 'g') !~ '^[0-9]{7,8}$' then false
    else not exists (
      select 1
      from public.socios s
      where s.dni = regexp_replace(coalesce(p_dni, ''), '[^0-9]', '', 'g')
        and (
          s.estado = 'aprobada'
          or (s.estado = 'pendiente' and s.expira_en > statement_timestamp())
        )
    )
  end;
$$;

revoke all on function public.dni_disponible(text)
  from public, anon, authenticated, service_role;
grant execute on function public.dni_disponible(text) to anon, authenticated;

-- Crea la solicitud pendiente al registrarse en Supabase Auth.
-- Exige metadata completa cuando hay claves personales; el rol, estado y
-- vencimiento siempre los define el servidor.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_ahora timestamptz;
  v_socio_id uuid;
  v_dni text;
  v_nombre text;
  v_apellido text;
  v_fecha_nacimiento date;
  v_telefono text;
begin
  perform private.expirar_reservas_vencidas();

  -- Los usuarios creados por el personal (sin ninguna clave de registro) no
  -- generan solicitud de socio; la metadata parcial falla cerrada.
  if not (v_meta ?| array['dni', 'nombre', 'apellido', 'fecha_nacimiento', 'telefono']) then
    return new;
  end if;

  if not (v_meta ?& array['dni', 'nombre', 'apellido', 'fecha_nacimiento', 'telefono']) then
    raise exception 'Datos de registro incompletos' using errcode = '23514';
  end if;

  v_dni := regexp_replace(coalesce(v_meta ->> 'dni', ''), '[^0-9]', '', 'g');
  v_nombre := btrim(coalesce(v_meta ->> 'nombre', ''));
  v_apellido := btrim(coalesce(v_meta ->> 'apellido', ''));
  v_fecha_nacimiento := (v_meta ->> 'fecha_nacimiento')::date;
  v_telefono := btrim(coalesce(v_meta ->> 'telefono', ''));
  v_ahora := clock_timestamp();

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
    new.id,
    v_dni,
    v_nombre,
    v_apellido,
    v_fecha_nacimiento,
    v_telefono,
    coalesce(new.email, ''),
    'socio',
    'pendiente',
    new.email_confirmed_at,
    case
      when new.email_confirmed_at is null then v_ahora + interval '48 hours'
      else v_ahora + interval '14 days'
    end
  )
  returning id into v_socio_id;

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
    new.id,
    'usuario',
    null,
    v_ahora
  );

  if new.email_confirmed_at is not null then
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
      new.id,
      'usuario',
      null,
      v_ahora
    );
  end if;

  return new;
end;
$$;

revoke all on function public.handle_new_user()
  from public, anon, authenticated, service_role;

-- Confirmación de correo: actúa solo en la transición inicial NULL -> confirmado.
-- Si la reserva ya venció, la solicitud sigue expirada y no se extiende el plazo.
create or replace function public.handle_email_confirmed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_socio public.socios%rowtype;
  v_ahora timestamptz;
begin
  select *
  into v_socio
  from public.socios s
  where s.user_id = new.id
  for update;

  if not found then
    return new;
  end if;

  -- Idempotencia: solo la primera confirmación registrada extiende el plazo
  -- y genera evento. Evita duplicados ante actualizaciones posteriores.
  if v_socio.confirmado_en is not null then
    return new;
  end if;

  v_ahora := clock_timestamp();

  if v_socio.estado = 'pendiente' then
    if v_socio.expira_en > v_ahora then
      update public.socios
      set
        confirmado_en = new.email_confirmed_at,
        expira_en = v_ahora + interval '14 days'
      where id = v_socio.id;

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
        'correo_confirmado',
        'pendiente',
        'pendiente',
        new.id,
        'usuario',
        null,
        v_ahora
      );
    else
      update public.socios
      set
        confirmado_en = new.email_confirmed_at,
        estado = 'expirada'
      where id = v_socio.id;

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
        'expirada',
        'pendiente',
        'expirada',
        null,
        'sistema',
        'Confirmación posterior al vencimiento',
        v_ahora
      );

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
        'correo_confirmado',
        'expirada',
        'expirada',
        new.id,
        'usuario',
        null,
        v_ahora
      );
    end if;
  else
    update public.socios
    set confirmado_en = new.email_confirmed_at
    where id = v_socio.id;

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
      'correo_confirmado',
      v_socio.estado,
      v_socio.estado,
      new.id,
      'usuario',
      null,
      v_ahora
    );
  end if;

  return new;
end;
$$;

revoke all on function public.handle_email_confirmed()
  from public, anon, authenticated, service_role;

create trigger socios_handle_email_confirmed
after update of email_confirmed_at on auth.users
for each row
when (old.email_confirmed_at is null and new.email_confirmed_at is not null)
execute function public.handle_email_confirmed();

-- Aprobación: solo administrador autenticado, solicitud ajena, confirmada y
-- vigente al momento de obtener el bloqueo de fila.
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
    or not coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false)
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

-- Rechazo: solo administrador autenticado y solicitud ajena. Libera el DNI
-- mediante el índice parcial y conserva la fila como historial.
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
    or not coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false)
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

revoke all on function public.aprobar_solicitud(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.rechazar_solicitud(uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.aprobar_solicitud(uuid) to authenticated;
grant execute on function public.rechazar_solicitud(uuid, text) to authenticated;

-- Recuperación por el propio usuario de una solicitud expirada, con correo
-- confirmado y DNI libre. Nunca modifica DNI, rol ni user_id.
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
  if auth.uid() is null then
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

-- Reapertura administrativa de solicitudes rechazadas o expiradas. Exige
-- motivo, no ser el solicitante y que el DNI siga libre.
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
    or not coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false)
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

revoke all on function public.reabrir_solicitud_admin(uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.reabrir_solicitud_admin(uuid, text) to authenticated;

-- Trigger de updated_at con hora real.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = clock_timestamp();
  return new;
end;
$$;

revoke all on function public.set_updated_at()
  from public, anon, authenticated, service_role;
