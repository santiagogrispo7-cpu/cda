-- Registro de socios en dos pasos con aprobación administrativa.
-- Aplicar en el proyecto de Supabase (SQL Editor o CLI) antes de habilitar el registro.

create type public.rol_usuario as enum ('socio', 'admin', 'contadora', 'secretaria');
create type public.estado_solicitud as enum ('pendiente', 'aprobada', 'rechazada');

create table public.socios (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  dni text not null unique,
  nombre text not null,
  apellido text not null,
  fecha_nacimiento date not null,
  telefono text not null,
  email text not null,
  rol public.rol_usuario not null default 'socio',
  estado public.estado_solicitud not null default 'pendiente',
  motivo_rechazo text,
  revisado_por uuid references auth.users (id) on delete set null,
  revisado_en timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint socios_dni_formato check (dni ~ '^[0-9]{7,8}$'),
  constraint socios_nombre_no_vacio check (btrim(nombre) <> ''),
  constraint socios_apellido_no_vacio check (btrim(apellido) <> ''),
  constraint socios_email_no_vacio check (btrim(email) <> ''),
  constraint socios_telefono_formato check (
    telefono ~ '^[0-9+()\-.\s]{6,20}$'
    and length(regexp_replace(telefono, '[^0-9]', '', 'g')) >= 6
  ),
  constraint socios_fecha_nacimiento_valida check (
    fecha_nacimiento >= date '1900-01-01'
    and fecha_nacimiento <= current_date
  )
);

create index socios_estado_idx on public.socios (estado);
create index socios_user_id_idx on public.socios (user_id);

-- Un administrador se identifica por app_metadata (no modificable por el usuario).
create or replace function public.es_admin()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false);
$$;

-- Consulta pública (sin datos personales) para el paso 1 del registro.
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
    )
  end;
$$;

revoke all on function public.dni_disponible(text) from public;
grant execute on function public.dni_disponible(text) to anon, authenticated;

-- Crea la solicitud pendiente al registrarse en Supabase Auth.
-- El rol y el estado siempre los define el servidor; el usuario no puede elegirlos.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_dni text := regexp_replace(coalesce(v_meta ->> 'dni', ''), '[^0-9]', '', 'g');
  v_nombre text := btrim(coalesce(v_meta ->> 'nombre', ''));
  v_apellido text := btrim(coalesce(v_meta ->> 'apellido', ''));
  v_fecha_nacimiento date := (v_meta ->> 'fecha_nacimiento')::date;
  v_telefono text := btrim(coalesce(v_meta ->> 'telefono', ''));
begin
  -- Los usuarios creados por el personal (sin metadata de registro) no generan
  -- solicitud de socio; el alta pública siempre envía estos campos.
  if not (v_meta ?| array['dni', 'nombre', 'apellido', 'fecha_nacimiento', 'telefono']) then
    return new;
  end if;

  insert into public.socios (
    user_id,
    dni,
    nombre,
    apellido,
    fecha_nacimiento,
    telefono,
    email,
    rol,
    estado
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
    'pendiente'
  );

  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

create trigger socios_handle_new_user
after insert on auth.users
for each row execute function public.handle_new_user();

-- Aprobación y rechazo: solo un administrador autenticado.
create or replace function public.aprobar_solicitud(p_socio_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_estado public.estado_solicitud;
begin
  if auth.uid() is null
    or not coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false)
  then
    raise exception 'No autorizado' using errcode = '42501';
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
    raise exception 'No podés aprobar tu propia solicitud' using errcode = '42501';
  end if;

  if v_estado <> 'pendiente' then
    raise exception 'Solicitud no encontrada o ya revisada' using errcode = 'P0002';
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
    motivo_rechazo = null,
    revisado_por = auth.uid(),
    revisado_en = now(),
    updated_at = now()
  where id = p_socio_id
    and estado = 'pendiente'
    and user_id <> auth.uid();

  if not found then
    raise exception 'Solicitud no encontrada o ya revisada' using errcode = 'P0002';
  end if;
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
begin
  if auth.uid() is null
    or not coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false)
  then
    raise exception 'No autorizado' using errcode = '42501';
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

  update public.socios
  set
    estado = 'rechazada',
    motivo_rechazo = nullif(btrim(coalesce(p_motivo, '')), ''),
    revisado_por = auth.uid(),
    revisado_en = now(),
    updated_at = now()
  where id = p_socio_id
    and estado = 'pendiente'
    and user_id <> auth.uid();

  if not found then
    raise exception 'Solicitud no encontrada o ya revisada' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.aprobar_solicitud(uuid) from public, anon, authenticated;
revoke all on function public.rechazar_solicitud(uuid, text) from public, anon, authenticated;
grant execute on function public.aprobar_solicitud(uuid) to authenticated;
grant execute on function public.rechazar_solicitud(uuid, text) to authenticated;

-- Trigger de updated_at
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger socios_set_updated_at
before update on public.socios
for each row execute function public.set_updated_at();

-- RLS: cada socio ve solo su propia solicitud; un administrador ve todas.
alter table public.socios enable row level security;

revoke all on table public.socios from anon, authenticated;
grant select on table public.socios to authenticated;

create policy "socios_select_propio_o_admin"
on public.socios
for select
to authenticated
using (user_id = (select auth.uid()) or public.es_admin());

-- No hay privilegios ni políticas de INSERT, UPDATE ni DELETE para usuarios:
-- el alta la realiza el trigger sobre auth.users y la aprobación/rechazo solo
-- se hace mediante las funciones RPC restringidas a administradores.
