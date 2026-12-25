-- Migración H: estado de membresía separado del estado de solicitud.
--
-- Requiere las migraciones A–G aplicadas. No modifica migraciones anteriores
-- ni datos personales. Crea el enum public.estado_membresia, agrega el estado
-- de membresía a public.socios (NULL para solicitudes no aprobadas), inicializa
-- como activa la membresía de los socios con solicitud aprobada, crea la
-- auditoría public.socios_membresia_eventos con RLS de solo lectura, agrega la
-- RPC administrativa cambiar_estado_membresia y reemplaza aprobar_solicitud
-- para activar la membresía en la misma transacción.
--
-- Revisar y aplicar manualmente con backup previo. No ejecutar en remoto sin
-- aprobación. Si se aplica con SQL Editor, envolverla en una transacción.

set local lock_timeout = '10s';
set local statement_timeout = '120s';

create type public.estado_membresia as enum ('activa', 'inactiva', 'baja');

alter table public.socios
  add column membresia_estado public.estado_membresia,
  add column membresia_actualizada_en timestamptz,
  add column membresia_actualizada_por uuid references auth.users (id) on delete set null;

-- Auditoría de solo lectura. La escritura ocurre únicamente dentro de las RPC
-- SECURITY DEFINER aprobar_solicitud y cambiar_estado_membresia.
create table public.socios_membresia_eventos (
  id bigint generated always as identity primary key,
  socio_id uuid not null references public.socios (id) on delete restrict,
  estado_anterior public.estado_membresia,
  estado_nuevo public.estado_membresia not null,
  actor_user_id uuid,
  actor_tipo text not null,
  motivo text,
  creado_en timestamptz not null default clock_timestamp(),
  constraint socios_membresia_eventos_actor_tipo_check check (
    actor_tipo in ('admin', 'sistema')
  ),
  constraint socios_membresia_eventos_actor_check check (
    (actor_tipo = 'admin' and actor_user_id is not null)
    or (actor_tipo = 'sistema' and actor_user_id is null)
  ),
  constraint socios_membresia_eventos_cambio_check check (
    estado_anterior is distinct from estado_nuevo
  ),
  constraint socios_membresia_eventos_motivo_largo_check check (
    motivo is null or char_length(motivo) <= 300
  )
);

create index socios_membresia_eventos_socio_creado_idx
  on public.socios_membresia_eventos (socio_id, creado_en, id);

alter table public.socios_membresia_eventos enable row level security;

revoke all on table public.socios_membresia_eventos
  from public, anon, authenticated, service_role;
grant select on table public.socios_membresia_eventos to authenticated;

revoke all on sequence public.socios_membresia_eventos_id_seq
  from public, anon, authenticated, service_role;

drop policy if exists "socios_membresia_eventos_select_propio_o_gestion"
  on public.socios_membresia_eventos;

create policy "socios_membresia_eventos_select_propio_o_gestion"
on public.socios_membresia_eventos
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
      where s.id = socios_membresia_eventos.socio_id
        and s.user_id = (select auth.uid())
    )
  )
);

-- Backfill: solo las solicitudes aprobadas reciben membresía activa. Las
-- solicitudes pendientes, rechazadas y expiradas quedan con membresía NULL.
-- Cada activación inicial conserva su evento de auditoría.
with aprobados as (
  select
    s.id,
    s.revisado_por,
    coalesce(s.revisado_en, s.updated_at, s.created_at) as fecha_cambio
  from public.socios s
  where s.estado = 'aprobada'
),
actualizados as (
  update public.socios s
  set
    membresia_estado = 'activa',
    membresia_actualizada_en = a.fecha_cambio,
    membresia_actualizada_por = a.revisado_por
  from aprobados a
  where s.id = a.id
  returning
    s.id,
    s.membresia_actualizada_en,
    s.membresia_actualizada_por
)
insert into public.socios_membresia_eventos (
  socio_id,
  estado_anterior,
  estado_nuevo,
  actor_user_id,
  actor_tipo,
  motivo,
  creado_en
)
select
  id,
  null,
  'activa'::public.estado_membresia,
  membresia_actualizada_por,
  case when membresia_actualizada_por is null then 'sistema' else 'admin' end,
  'Inicialización de membresía para solicitudes aprobadas existentes',
  membresia_actualizada_en
from actualizados;

-- Integridad: una membresía solo existe para solicitudes aprobadas y toda
-- solicitud aprobada tiene membresía. La deuda de cuotas no interviene.
alter table public.socios
  add constraint socios_membresia_solo_aprobada check (
    membresia_estado is null or estado = 'aprobada'
  ),
  add constraint socios_membresia_aprobada_completa check (
    (estado = 'aprobada') = (membresia_estado is not null)
  ),
  add constraint socios_membresia_actualizacion_coherente check (
    (
      membresia_estado is null
      and membresia_actualizada_en is null
      and membresia_actualizada_por is null
    )
    or (
      membresia_estado is not null
      and membresia_actualizada_en is not null
    )
  );

create index socios_membresia_estado_idx
  on public.socios (membresia_estado);

-- Sin privilegios de escritura directa para roles de la API: los cambios de
-- membresía solo se realizan mediante RPC autorizadas.
revoke all on table public.socios
  from public, anon, authenticated, service_role;
grant select on table public.socios to authenticated;

-- Aprobación de solicitud: además de aprobar la solicitud, activa la membresía
-- e inserta ambos eventos en la misma transacción. Conserva firma, retorno y
-- validaciones de la migración F.
create or replace function public.aprobar_solicitud(p_socio_id uuid)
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
    revisado_en = v_ahora,
    membresia_estado = 'activa',
    membresia_actualizada_en = v_ahora,
    membresia_actualizada_por = auth.uid()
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

  insert into public.socios_membresia_eventos (
    socio_id,
    estado_anterior,
    estado_nuevo,
    actor_user_id,
    actor_tipo,
    motivo,
    creado_en
  )
  values (
    p_socio_id,
    null,
    'activa',
    auth.uid(),
    'admin',
    'Activación automática al aprobar la solicitud',
    v_ahora
  );

  return 'aprobada'::public.estado_solicitud;
end;
$$;

-- Cambio administrativo de membresía. Permite activar, inactivar o dar de baja
-- una membresía existente; inactiva y baja exigen motivo. Valida permisos en
-- base, bloquea la fila y registra la auditoría en la misma transacción.
create or replace function public.cambiar_estado_membresia(
  p_socio_id uuid,
  p_estado public.estado_membresia,
  p_motivo text default null
)
returns public.estado_membresia
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estado_solicitud public.estado_solicitud;
  v_estado_actual public.estado_membresia;
  v_motivo text;
  v_ahora timestamptz;
begin
  if auth.uid() is null
    or public.sesion_es_recuperacion()
    or public.puede_gestionar_socios() is not true
  then
    raise exception 'No autorizado' using errcode = '42501';
  end if;

  if p_estado is null then
    raise exception 'Estado de membresía inválido' using errcode = '22023';
  end if;

  v_motivo := nullif(btrim(coalesce(p_motivo, '')), '');

  if v_motivo is not null and char_length(v_motivo) > 300 then
    raise exception 'El motivo es demasiado largo' using errcode = '22001';
  end if;

  if p_estado in ('inactiva', 'baja') and v_motivo is null then
    raise exception 'El motivo es obligatorio para inactivar o dar de baja una membresía'
      using errcode = 'P0001';
  end if;

  select s.estado, s.membresia_estado
  into v_estado_solicitud, v_estado_actual
  from public.socios s
  where s.id = p_socio_id
  for update;

  if not found then
    raise exception 'Socio no encontrado' using errcode = 'P0002';
  end if;

  if v_estado_solicitud <> 'aprobada' or v_estado_actual is null then
    raise exception 'La solicitud no está aprobada o no tiene membresía asignada'
      using errcode = 'P0001';
  end if;

  if v_estado_actual = p_estado then
    raise exception 'La membresía ya se encuentra en ese estado' using errcode = 'P0001';
  end if;

  v_ahora := clock_timestamp();

  update public.socios
  set
    membresia_estado = p_estado,
    membresia_actualizada_en = v_ahora,
    membresia_actualizada_por = auth.uid()
  where id = p_socio_id
    and estado = 'aprobada'
    and membresia_estado = v_estado_actual;

  if not found then
    raise exception 'El estado de membresía cambió durante la operación'
      using errcode = 'P0001';
  end if;

  insert into public.socios_membresia_eventos (
    socio_id,
    estado_anterior,
    estado_nuevo,
    actor_user_id,
    actor_tipo,
    motivo,
    creado_en
  )
  values (
    p_socio_id,
    v_estado_actual,
    p_estado,
    auth.uid(),
    'admin',
    v_motivo,
    v_ahora
  );

  return p_estado;
end;
$$;

revoke all on function public.aprobar_solicitud(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.cambiar_estado_membresia(uuid, public.estado_membresia, text)
  from public, anon, authenticated, service_role;

grant execute on function public.aprobar_solicitud(uuid) to authenticated;
grant execute on function public.cambiar_estado_membresia(uuid, public.estado_membresia, text)
  to authenticated;
