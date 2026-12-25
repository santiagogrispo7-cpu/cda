-- Migración I: cuotas mensuales, pagos, aplicaciones, anulaciones y auditoría.
--
-- Requiere las migraciones A–H aplicadas. No modifica migraciones anteriores
-- ni el comportamiento de membresía: la deuda de cuotas no cambia el estado de
-- membresía de un socio. Crea configuración, cuotas, pagos, aplicaciones,
-- historial de auditoría, helpers privados y RPC administrativas. Toda fecha
-- de negocio se evalúa en America/Argentina/Buenos_Aires.
--
-- Revisar y aplicar manualmente con backup previo. No ejecutar en remoto sin
-- aprobación. Si se aplica con SQL Editor, envolverla en una transacción.

set local lock_timeout = '10s';
set local statement_timeout = '120s';

-- 1. Tipos y configuración.
create type public.estado_cuota as enum ('pendiente', 'parcial', 'pagada', 'vencida');

-- Fila única (id = 1). El importe se congela en cada cuota al generarla; los
-- cambios de configuración solo afectan generaciones futuras.
create table public.cuotas_configuracion (
  id smallint primary key default 1,
  importe_mensual numeric(12,2) not null,
  actualizado_en timestamptz not null default clock_timestamp(),
  actualizado_por uuid references auth.users (id) on delete set null,
  constraint cuotas_configuracion_singleton_check check (id = 1),
  constraint cuotas_configuracion_importe_check check (importe_mensual > 0)
);

-- 2. Cuotas mensuales.
create table public.cuotas (
  id uuid primary key default gen_random_uuid(),
  socio_id uuid not null references public.socios (id) on delete restrict,
  periodo text not null,
  importe numeric(12,2) not null,
  fecha_vencimiento date not null,
  fecha_gracia_hasta date not null,
  estado public.estado_cuota not null default 'pendiente',
  creada_en timestamptz not null default clock_timestamp(),
  actualizada_en timestamptz not null default clock_timestamp(),
  constraint cuotas_socio_periodo_unique unique (socio_id, periodo),
  constraint cuotas_periodo_formato_check check (
    periodo ~ '^(20[0-9]{2})-(0[1-9]|1[0-2])$'
  ),
  constraint cuotas_importe_positivo_check check (importe > 0),
  constraint cuotas_fecha_vencimiento_check check (
    extract(day from fecha_vencimiento) = 10
    and to_char(fecha_vencimiento, 'YYYY-MM') = periodo
  ),
  constraint cuotas_fecha_gracia_check check (
    extract(day from fecha_gracia_hasta) = 15
    and to_char(fecha_gracia_hasta, 'YYYY-MM') = periodo
  )
);

create index cuotas_socio_estado_idx
  on public.cuotas (socio_id, estado);
create index cuotas_pendientes_vencimiento_idx
  on public.cuotas (fecha_gracia_hasta, id)
  where estado = 'pendiente';

-- 3. Pagos. Solo se anulan lógicamente: nunca se eliminan ni se pierden datos.
create table public.pagos (
  id uuid primary key default gen_random_uuid(),
  socio_id uuid not null references public.socios (id) on delete restrict,
  importe numeric(12,2) not null,
  fecha_pago date not null,
  registrado_por uuid not null references auth.users (id) on delete restrict,
  observaciones text,
  creado_en timestamptz not null default clock_timestamp(),
  anulado_en timestamptz,
  anulado_por uuid references auth.users (id) on delete restrict,
  motivo_anulacion text,
  constraint pagos_importe_positivo_check check (importe > 0),
  constraint pagos_fecha_pago_check check (fecha_pago >= date '2000-01-01'),
  constraint pagos_observaciones_largo_check check (
    observaciones is null or char_length(observaciones) <= 500
  ),
  constraint pagos_anulacion_coherente_check check (
    (
      anulado_en is null
      and anulado_por is null
      and motivo_anulacion is null
    )
    or (
      anulado_en is not null
      and anulado_por is not null
      and motivo_anulacion is not null
      and char_length(btrim(motivo_anulacion)) > 0
      and char_length(motivo_anulacion) <= 300
    )
  )
);

create index pagos_socio_fecha_idx
  on public.pagos (socio_id, fecha_pago desc, creado_en desc);
create index pagos_socio_activos_idx
  on public.pagos (socio_id)
  where anulado_en is null;

-- 4. Aplicaciones de pagos a cuotas. El historial se conserva: una aplicación
-- revertida mantiene su importe y solo registra reversión, actor, instante y
-- motivo. El índice único parcial impide duplicar una aplicación activa del
-- mismo pago a la misma cuota.
create table public.pago_aplicaciones (
  id bigint generated always as identity primary key,
  pago_id uuid not null references public.pagos (id) on delete restrict,
  cuota_id uuid not null references public.cuotas (id) on delete restrict,
  importe numeric(12,2) not null,
  aplicado_por uuid not null references auth.users (id) on delete restrict,
  creado_en timestamptz not null default clock_timestamp(),
  revertida_en timestamptz,
  revertida_por uuid references auth.users (id) on delete restrict,
  motivo_reversion text,
  constraint pago_aplicaciones_importe_positivo_check check (importe > 0),
  constraint pago_aplicaciones_reversion_coherente_check check (
    (
      revertida_en is null
      and revertida_por is null
      and motivo_reversion is null
    )
    or (
      revertida_en is not null
      and revertida_por is not null
      and motivo_reversion is not null
      and char_length(btrim(motivo_reversion)) > 0
      and char_length(motivo_reversion) <= 300
    )
  )
);

create unique index pago_aplicaciones_activa_uidx
  on public.pago_aplicaciones (pago_id, cuota_id)
  where revertida_en is null;
create index pago_aplicaciones_pago_activa_idx
  on public.pago_aplicaciones (pago_id)
  where revertida_en is null;
create index pago_aplicaciones_cuota_activa_idx
  on public.pago_aplicaciones (cuota_id)
  where revertida_en is null;
create index pago_aplicaciones_cuota_hist_idx
  on public.pago_aplicaciones (cuota_id, creado_en, id);

-- 5. Auditoría append-only de configuración, cuotas, pagos y aplicaciones.
create table public.cuotas_pagos_eventos (
  id bigint generated always as identity primary key,
  socio_id uuid references public.socios (id) on delete restrict,
  cuota_id uuid references public.cuotas (id) on delete restrict,
  pago_id uuid references public.pagos (id) on delete restrict,
  aplicacion_id bigint references public.pago_aplicaciones (id) on delete restrict,
  tipo_evento text not null,
  actor_user_id uuid,
  actor_tipo text not null,
  motivo text,
  detalle jsonb not null default '{}'::jsonb,
  creado_en timestamptz not null default clock_timestamp(),
  constraint cuotas_pagos_eventos_tipo_evento_check check (
    tipo_evento in (
      'configuracion_importe_actualizada',
      'cuota_generada',
      'cuota_vencida',
      'pago_registrado',
      'pago_aplicado',
      'pago_anulado',
      'aplicacion_revertida'
    )
  ),
  constraint cuotas_pagos_eventos_actor_tipo_check check (
    actor_tipo in ('admin', 'sistema')
  ),
  constraint cuotas_pagos_eventos_actor_check check (
    (actor_tipo = 'admin' and actor_user_id is not null)
    or (actor_tipo = 'sistema' and actor_user_id is null)
  ),
  constraint cuotas_pagos_eventos_motivo_largo_check check (
    motivo is null or char_length(motivo) <= 300
  ),
  constraint cuotas_pagos_eventos_detalle_objeto_check check (
    jsonb_typeof(detalle) = 'object'
  )
);

create index cuotas_pagos_eventos_socio_creado_idx
  on public.cuotas_pagos_eventos (socio_id, creado_en, id);
create index cuotas_pagos_eventos_pago_creado_idx
  on public.cuotas_pagos_eventos (pago_id, creado_en, id);
create index cuotas_pagos_eventos_cuota_creado_idx
  on public.cuotas_pagos_eventos (cuota_id, creado_en, id);

-- 6. Helpers privados. No se otorgan a roles de la API.
create or replace function private.fecha_actual_club()
returns date
language sql
stable
security invoker
set search_path = ''
as $$
  select (now() at time zone 'America/Argentina/Buenos_Aires')::date;
$$;

create or replace function private.validar_importe_positivo(p_importe numeric)
returns numeric
language plpgsql
immutable
security invoker
set search_path = ''
as $$
begin
  if p_importe is null or p_importe <= 0 then
    raise exception 'El importe debe ser mayor a cero' using errcode = '22023';
  end if;

  if p_importe <> round(p_importe, 2) then
    raise exception 'El importe debe tener como máximo dos decimales'
      using errcode = '22023';
  end if;

  if p_importe > 9999999999.99 then
    raise exception 'El importe supera el máximo permitido' using errcode = '22003';
  end if;

  return p_importe::numeric(12,2);
end;
$$;

create or replace function private.calcular_estado_cuota(
  p_importe numeric,
  p_pagado numeric,
  p_fecha_gracia_hasta date,
  p_fecha_referencia date
)
returns public.estado_cuota
language plpgsql
immutable
security invoker
set search_path = ''
as $$
begin
  if p_pagado >= p_importe then
    return 'pagada'::public.estado_cuota;
  end if;

  if p_pagado > 0 then
    return 'parcial'::public.estado_cuota;
  end if;

  if p_fecha_referencia > p_fecha_gracia_hasta then
    return 'vencida'::public.estado_cuota;
  end if;

  return 'pendiente'::public.estado_cuota;
end;
$$;

create or replace function private.exigir_gestion_cuotas_pagos()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null
    or public.sesion_es_recuperacion()
    or public.acceso_administrativo_bloqueado()
    or public.puede_gestionar_socios() is not true
  then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
end;
$$;

-- Valida y normaliza la lista JSON de aplicaciones:
-- [{ "cuota_id": "<uuid>", "importe": <número positivo> }, ...].
-- Devuelve importes como texto para conservar precisión decimal.
create or replace function private.normalizar_aplicaciones(
  p_aplicaciones jsonb,
  p_permitir_vacio boolean
)
returns jsonb
language plpgsql
immutable
security invoker
set search_path = ''
as $$
declare
  v_aplicaciones jsonb;
  v_resultado jsonb := '[]'::jsonb;
  v_item jsonb;
  v_cuota_id uuid;
  v_importe numeric(12,2);
  v_vistos uuid[] := array[]::uuid[];
begin
  v_aplicaciones := coalesce(p_aplicaciones, '[]'::jsonb);

  if jsonb_typeof(v_aplicaciones) <> 'array' then
    raise exception 'Las aplicaciones de pago deben ser una lista'
      using errcode = '22023';
  end if;

  if jsonb_array_length(v_aplicaciones) = 0 and not p_permitir_vacio then
    raise exception 'Debés indicar al menos una cuota para aplicar el pago'
      using errcode = '22023';
  end if;

  for v_item in
    select value
    from jsonb_array_elements(v_aplicaciones)
  loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'Cada aplicación de pago debe ser un objeto'
        using errcode = '22023';
    end if;

    if not (v_item ? 'cuota_id') or not (v_item ? 'importe') then
      raise exception 'Cada aplicación debe indicar cuota_id e importe'
        using errcode = '22023';
    end if;

    if jsonb_typeof(v_item -> 'cuota_id') is distinct from 'string'
      or (v_item ->> 'cuota_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then
      raise exception 'La cuota de la aplicación es inválida'
        using errcode = '22023';
    end if;

    if jsonb_typeof(v_item -> 'importe') is distinct from 'number' then
      raise exception 'El importe de la aplicación es inválido'
        using errcode = '22023';
    end if;

    v_cuota_id := (v_item ->> 'cuota_id')::uuid;
    v_importe := private.validar_importe_positivo((v_item ->> 'importe')::numeric);

    if v_cuota_id = any(v_vistos) then
      raise exception 'La cuota está repetida en las aplicaciones del pago'
        using errcode = '23505';
    end if;

    v_vistos := array_append(v_vistos, v_cuota_id);
    v_resultado := v_resultado || jsonb_build_array(
      jsonb_build_object('cuota_id', v_cuota_id::text, 'importe', v_importe::text)
    );
  end loop;

  return v_resultado;
end;
$$;

-- Materializa el paso pendiente -> vencida desde el día 16 (hora del club),
-- bloqueando por id para mantener un orden compatible con las RPC de pagos.
create or replace function private.marcar_cuotas_vencidas()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_fecha date := private.fecha_actual_club();
  v_ahora timestamptz := clock_timestamp();
  v_cantidad integer := 0;
begin
  with candidatas as (
    select c.id
    from public.cuotas c
    where c.estado = 'pendiente'
      and c.fecha_gracia_hasta < v_fecha
    order by c.id
    for update
  ),
  actualizadas as (
    update public.cuotas c
    set
      estado = 'vencida'::public.estado_cuota,
      actualizada_en = v_ahora
    from candidatas k
    where c.id = k.id
      and c.estado = 'pendiente'
    returning c.id, c.socio_id, c.periodo, c.importe
  ),
  eventos as (
    insert into public.cuotas_pagos_eventos (
      socio_id,
      cuota_id,
      tipo_evento,
      actor_user_id,
      actor_tipo,
      motivo,
      detalle,
      creado_en
    )
    select
      a.socio_id,
      a.id,
      'cuota_vencida',
      null,
      'sistema',
      null,
      jsonb_build_object(
        'periodo', a.periodo,
        'importe', a.importe::text,
        'estado_anterior', 'pendiente',
        'estado_nuevo', 'vencida',
        'fecha_referencia', v_fecha
      ),
      v_ahora
    from actualizadas a
  )
  select count(*)
  into v_cantidad
  from actualizadas;

  return v_cantidad;
end;
$$;

-- 7. Triggers de inmutabilidad y protección del historial.
create or replace function private.proteger_cuotas_pagos_eventos()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception 'El historial de cuotas y pagos es inmutable'
    using errcode = '42501';
end;
$$;

create or replace function private.proteger_configuracion_cuotas()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'No se permite eliminar la configuración de cuotas'
      using errcode = '42501';
  end if;

  if new.id is distinct from old.id then
    raise exception 'La configuración de cuotas no puede cambiar de identificador'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

create or replace function private.proteger_cuota_inmutable()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'No se permite eliminar cuotas' using errcode = '42501';
  end if;

  if new.id is distinct from old.id
    or new.socio_id is distinct from old.socio_id
    or new.periodo is distinct from old.periodo
    or new.importe is distinct from old.importe
    or new.fecha_vencimiento is distinct from old.fecha_vencimiento
    or new.fecha_gracia_hasta is distinct from old.fecha_gracia_hasta
    or new.creada_en is distinct from old.creada_en
  then
    raise exception 'Los datos base de la cuota son inmutables'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

create or replace function private.proteger_pago_inmutable()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'No se permite eliminar pagos' using errcode = '42501';
  end if;

  if old.anulado_en is not null then
    raise exception 'El pago ya está anulado' using errcode = '42501';
  end if;

  if new.id is distinct from old.id
    or new.socio_id is distinct from old.socio_id
    or new.importe is distinct from old.importe
    or new.fecha_pago is distinct from old.fecha_pago
    or new.registrado_por is distinct from old.registrado_por
    or new.observaciones is distinct from old.observaciones
    or new.creado_en is distinct from old.creado_en
  then
    raise exception 'Los datos del pago son inmutables' using errcode = '42501';
  end if;

  if new.anulado_en is null then
    raise exception 'Los pagos solo pueden actualizarse para registrar su anulación'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

create or replace function private.proteger_aplicacion_pago_inmutable()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'No se permite eliminar aplicaciones de pagos'
      using errcode = '42501';
  end if;

  if old.revertida_en is not null then
    raise exception 'La aplicación del pago ya fue revertida'
      using errcode = '42501';
  end if;

  if new.id is distinct from old.id
    or new.pago_id is distinct from old.pago_id
    or new.cuota_id is distinct from old.cuota_id
    or new.importe is distinct from old.importe
    or new.aplicado_por is distinct from old.aplicado_por
    or new.creado_en is distinct from old.creado_en
  then
    raise exception 'Los datos de la aplicación del pago son inmutables'
      using errcode = '42501';
  end if;

  if new.revertida_en is null then
    raise exception 'Las aplicaciones solo pueden actualizarse para registrar su reversión'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

create trigger proteger_cuotas_pagos_eventos
  before update or delete on public.cuotas_pagos_eventos
  for each row
  execute function private.proteger_cuotas_pagos_eventos();

create trigger proteger_configuracion_cuotas
  before update or delete on public.cuotas_configuracion
  for each row
  execute function private.proteger_configuracion_cuotas();

create trigger proteger_cuota_inmutable
  before update or delete on public.cuotas
  for each row
  execute function private.proteger_cuota_inmutable();

create trigger proteger_pago_inmutable
  before update or delete on public.pagos
  for each row
  execute function private.proteger_pago_inmutable();

create trigger proteger_aplicacion_pago_inmutable
  before update or delete on public.pago_aplicaciones
  for each row
  execute function private.proteger_aplicacion_pago_inmutable();

-- 8. RLS de solo lectura para gestión administrativa. Los roles de la API no
-- reciben INSERT, UPDATE ni DELETE: toda escritura ocurre por RPC autorizadas.
alter table public.cuotas_configuracion enable row level security;
alter table public.cuotas enable row level security;
alter table public.pagos enable row level security;
alter table public.pago_aplicaciones enable row level security;
alter table public.cuotas_pagos_eventos enable row level security;

revoke all on table public.cuotas_configuracion
  from public, anon, authenticated, service_role;
revoke all on table public.cuotas
  from public, anon, authenticated, service_role;
revoke all on table public.pagos
  from public, anon, authenticated, service_role;
revoke all on table public.pago_aplicaciones
  from public, anon, authenticated, service_role;
revoke all on table public.cuotas_pagos_eventos
  from public, anon, authenticated, service_role;

grant select on table public.cuotas_configuracion to authenticated;
grant select on table public.cuotas to authenticated;
grant select on table public.pagos to authenticated;
grant select on table public.pago_aplicaciones to authenticated;
grant select on table public.cuotas_pagos_eventos to authenticated;

revoke all on sequence public.pago_aplicaciones_id_seq
  from public, anon, authenticated, service_role;
revoke all on sequence public.cuotas_pagos_eventos_id_seq
  from public, anon, authenticated, service_role;

create policy "cuotas_configuracion_select_gestion"
on public.cuotas_configuracion
for select
to authenticated
using (
  (select auth.uid()) is not null
  and not public.sesion_es_recuperacion()
  and not public.acceso_administrativo_bloqueado()
  and (select public.puede_gestionar_socios())
);

create policy "cuotas_select_gestion"
on public.cuotas
for select
to authenticated
using (
  (select auth.uid()) is not null
  and not public.sesion_es_recuperacion()
  and not public.acceso_administrativo_bloqueado()
  and (select public.puede_gestionar_socios())
);

create policy "pagos_select_gestion"
on public.pagos
for select
to authenticated
using (
  (select auth.uid()) is not null
  and not public.sesion_es_recuperacion()
  and not public.acceso_administrativo_bloqueado()
  and (select public.puede_gestionar_socios())
);

create policy "pago_aplicaciones_select_gestion"
on public.pago_aplicaciones
for select
to authenticated
using (
  (select auth.uid()) is not null
  and not public.sesion_es_recuperacion()
  and not public.acceso_administrativo_bloqueado()
  and (select public.puede_gestionar_socios())
);

create policy "cuotas_pagos_eventos_select_gestion"
on public.cuotas_pagos_eventos
for select
to authenticated
using (
  (select auth.uid()) is not null
  and not public.sesion_es_recuperacion()
  and not public.acceso_administrativo_bloqueado()
  and (select public.puede_gestionar_socios())
);

-- Representación JSON consistente de un pago y de los saldos de un socio.
-- Los importes viajan como texto decimal para no perder precisión.
create or replace function private.pago_json(p_pago_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p.id,
    'socio_id', p.socio_id,
    'importe', p.importe::text,
    'fecha_pago', p.fecha_pago,
    'observaciones', p.observaciones,
    'registrado_por', p.registrado_por,
    'creado_en', p.creado_en,
    'estado', case when p.anulado_en is null then 'activo' else 'anulado' end,
    'anulado_en', p.anulado_en,
    'anulado_por', p.anulado_por,
    'motivo_anulacion', p.motivo_anulacion,
    'importe_aplicado', r.aplicado::text,
    'saldo_disponible', case
      when p.anulado_en is null then (p.importe - r.aplicado)::numeric(12,2)::text
      else '0.00'::text
    end,
    'aplicaciones', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', a.id,
            'pago_id', a.pago_id,
            'cuota_id', a.cuota_id,
            'importe', a.importe::text,
            'aplicado_por', a.aplicado_por,
            'creado_en', a.creado_en,
            'revertida_en', a.revertida_en,
            'revertida_por', a.revertida_por,
            'motivo_reversion', a.motivo_reversion
          )
          order by a.creado_en, a.id
        )
        from public.pago_aplicaciones a
        where a.pago_id = p.id
      ),
      '[]'::jsonb
    )
  )
  from public.pagos p
  cross join lateral (
    select coalesce(sum(a.importe), 0)::numeric(12,2) as aplicado
    from public.pago_aplicaciones a
    where a.pago_id = p.id
      and a.revertida_en is null
  ) r
  where p.id = p_pago_id;
$$;

create or replace function private.saldos_socio_json(p_socio_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with fecha as (
    select private.fecha_actual_club() as valor
  ),
  cuotas_calculadas as (
    select
      c.id,
      c.periodo,
      c.importe,
      c.fecha_vencimiento,
      c.fecha_gracia_hasta,
      coalesce(sum(a.importe) filter (where a.id is not null), 0)::numeric(12,2) as pagado,
      private.calcular_estado_cuota(
        c.importe,
        coalesce(sum(a.importe) filter (where a.id is not null), 0),
        c.fecha_gracia_hasta,
        (select valor from fecha)
      ) as estado
    from public.cuotas c
    left join public.pago_aplicaciones a
      on a.cuota_id = c.id
      and a.revertida_en is null
    where c.socio_id = p_socio_id
    group by c.id
  ),
  cuotas_json as (
    select
      coalesce(
        jsonb_agg(
          jsonb_build_object(
            'id', cc.id,
            'periodo', cc.periodo,
            'importe', cc.importe::text,
            'pagado', cc.pagado::text,
            'saldo', (cc.importe - cc.pagado)::numeric(12,2)::text,
            'fecha_vencimiento', cc.fecha_vencimiento,
            'fecha_gracia_hasta', cc.fecha_gracia_hasta,
            'estado', cc.estado
          )
          order by cc.periodo
        ),
        '[]'::jsonb
      ) as valor,
      coalesce(sum(cc.importe), 0)::numeric(12,2) as total_cuotas,
      coalesce(sum(cc.pagado), 0)::numeric(12,2) as total_pagado,
      coalesce(sum(cc.importe - cc.pagado), 0)::numeric(12,2) as saldo_pendiente,
      count(*) filter (where cc.estado <> 'pagada') as cuotas_impagas
    from cuotas_calculadas cc
  ),
  pagos_calculados as (
    select
      p.id,
      p.importe,
      p.fecha_pago,
      p.observaciones,
      p.registrado_por,
      p.creado_en,
      p.anulado_en,
      p.anulado_por,
      p.motivo_anulacion,
      coalesce(sum(a.importe) filter (where a.id is not null), 0)::numeric(12,2) as aplicado
    from public.pagos p
    left join public.pago_aplicaciones a
      on a.pago_id = p.id
      and a.revertida_en is null
    where p.socio_id = p_socio_id
    group by p.id
  ),
  pagos_json as (
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', pc.id,
          'importe', pc.importe::text,
          'fecha_pago', pc.fecha_pago,
          'observaciones', pc.observaciones,
          'registrado_por', pc.registrado_por,
          'creado_en', pc.creado_en,
          'estado', case when pc.anulado_en is null then 'activo' else 'anulado' end,
          'anulado_en', pc.anulado_en,
          'anulado_por', pc.anulado_por,
          'motivo_anulacion', pc.motivo_anulacion,
          'importe_aplicado', pc.aplicado::text,
          'saldo_disponible', case
            when pc.anulado_en is null then (pc.importe - pc.aplicado)::numeric(12,2)::text
            else '0.00'::text
          end
        )
        order by pc.fecha_pago desc, pc.creado_en desc, pc.id
      ),
      '[]'::jsonb
    ) as valor
    from pagos_calculados pc
  ),
  aplicaciones_json as (
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', a.id,
          'pago_id', a.pago_id,
          'cuota_id', a.cuota_id,
          'importe', a.importe::text,
          'aplicado_por', a.aplicado_por,
          'creado_en', a.creado_en,
          'revertida_en', a.revertida_en,
          'revertida_por', a.revertida_por,
          'motivo_reversion', a.motivo_reversion
        )
        order by a.creado_en, a.id
      ),
      '[]'::jsonb
    ) as valor
    from public.pago_aplicaciones a
    join public.pagos p on p.id = a.pago_id
    where p.socio_id = p_socio_id
  )
  select jsonb_build_object(
    'socio_id', p_socio_id,
    'fecha_referencia', (select valor from fecha),
    'resumen', (
      select jsonb_build_object(
        'total_cuotas', total_cuotas::text,
        'total_pagado', total_pagado::text,
        'saldo_pendiente', saldo_pendiente::text,
        'cuotas_impagas', cuotas_impagas
      )
      from cuotas_json
    ),
    'cuotas', (select valor from cuotas_json),
    'pagos', (select valor from pagos_json),
    'aplicaciones', (select valor from aplicaciones_json)
  );
$$;

-- 9. RPC administrativas de configuración, generación y consulta.
create or replace function public.configurar_importe_cuota(p_importe numeric)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_importe numeric(12,2);
  v_anterior numeric(12,2);
  v_ahora timestamptz;
  v_actualizado_en timestamptz;
begin
  perform private.exigir_gestion_cuotas_pagos();
  v_importe := private.validar_importe_positivo(p_importe);
  v_ahora := clock_timestamp();

  perform pg_advisory_xact_lock(hashtextextended('cuotas_configuracion', 0));

  select c.importe_mensual
  into v_anterior
  from public.cuotas_configuracion c
  where c.id = 1
  for update;

  insert into public.cuotas_configuracion (
    id,
    importe_mensual,
    actualizado_en,
    actualizado_por
  )
  values (1, v_importe, v_ahora, auth.uid())
  on conflict (id) do update
  set
    importe_mensual = excluded.importe_mensual,
    actualizado_en = excluded.actualizado_en,
    actualizado_por = excluded.actualizado_por
  returning actualizado_en into v_actualizado_en;

  insert into public.cuotas_pagos_eventos (
    tipo_evento,
    actor_user_id,
    actor_tipo,
    motivo,
    detalle,
    creado_en
  )
  values (
    'configuracion_importe_actualizada',
    auth.uid(),
    'admin',
    null,
    jsonb_build_object(
      'importe_anterior', v_anterior::text,
      'importe_nuevo', v_importe::text
    ),
    v_ahora
  );

  return jsonb_build_object(
    'importe_mensual', v_importe::text,
    'actualizado_en', v_actualizado_en
  );
end;
$$;

create or replace function public.generar_cuotas_mensuales(p_periodo text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_periodo text;
  v_anio integer;
  v_mes integer;
  v_importe numeric(12,2);
  v_vencimiento date;
  v_gracia date;
  v_fecha date;
  v_ahora timestamptz;
  v_estado_inicial public.estado_cuota;
  v_socios_activos integer := 0;
  v_generadas integer := 0;
  v_existentes integer := 0;
begin
  perform private.exigir_gestion_cuotas_pagos();

  v_periodo := btrim(coalesce(p_periodo, ''));
  if v_periodo !~ '^(20[0-9]{2})-(0[1-9]|1[0-2])$' then
    raise exception 'El período debe tener formato YYYY-MM' using errcode = '22023';
  end if;

  v_anio := substring(v_periodo, 1, 4)::integer;
  v_mes := substring(v_periodo, 6, 2)::integer;
  v_vencimiento := make_date(v_anio, v_mes, 10);
  v_gracia := make_date(v_anio, v_mes, 15);
  v_fecha := private.fecha_actual_club();
  v_ahora := clock_timestamp();

  perform pg_advisory_xact_lock(hashtextextended('cuotas_periodo:' || v_periodo, 0));

  select c.importe_mensual
  into v_importe
  from public.cuotas_configuracion c
  where c.id = 1;

  if not found then
    raise exception 'Configurá el importe mensual antes de generar cuotas'
      using errcode = 'P0001';
  end if;

  v_estado_inicial := private.calcular_estado_cuota(v_importe, 0, v_gracia, v_fecha);

  select count(*)
  into v_socios_activos
  from public.socios s
  where s.membresia_estado = 'activa';

  with insertadas as (
    insert into public.cuotas (
      socio_id,
      periodo,
      importe,
      fecha_vencimiento,
      fecha_gracia_hasta,
      estado,
      creada_en,
      actualizada_en
    )
    select
      s.id,
      v_periodo,
      v_importe,
      v_vencimiento,
      v_gracia,
      v_estado_inicial,
      v_ahora,
      v_ahora
    from public.socios s
    where s.membresia_estado = 'activa'
    on conflict (socio_id, periodo) do nothing
    returning
      id,
      socio_id,
      periodo,
      importe,
      fecha_vencimiento,
      fecha_gracia_hasta,
      estado
  ),
  eventos as (
    insert into public.cuotas_pagos_eventos (
      socio_id,
      cuota_id,
      tipo_evento,
      actor_user_id,
      actor_tipo,
      motivo,
      detalle,
      creado_en
    )
    select
      i.socio_id,
      i.id,
      'cuota_generada',
      auth.uid(),
      'admin',
      null,
      jsonb_build_object(
        'periodo', i.periodo,
        'importe', i.importe::text,
        'fecha_vencimiento', i.fecha_vencimiento,
        'fecha_gracia_hasta', i.fecha_gracia_hasta,
        'estado_inicial', i.estado
      ),
      v_ahora
    from insertadas i
  )
  select count(*)
  into v_generadas
  from insertadas;

  select count(*)
  into v_existentes
  from public.cuotas c
  where c.periodo = v_periodo;

  return jsonb_build_object(
    'periodo', v_periodo,
    'importe_mensual', v_importe::text,
    'fecha_vencimiento', v_vencimiento,
    'fecha_gracia_hasta', v_gracia,
    'socios_activos', v_socios_activos,
    'generadas', v_generadas,
    'existentes', v_existentes
  );
end;
$$;

create or replace function public.consultar_saldos_socio(p_socio_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_existe boolean;
begin
  perform private.exigir_gestion_cuotas_pagos();

  select exists (
    select 1
    from public.socios s
    where s.id = p_socio_id
  )
  into v_existe;

  if not v_existe then
    raise exception 'Socio no encontrado' using errcode = 'P0002';
  end if;

  return private.saldos_socio_json(p_socio_id);
end;
$$;

create or replace function public.actualizar_cuotas_vencidas()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cantidad integer;
  v_fecha date;
begin
  perform private.exigir_gestion_cuotas_pagos();
  v_fecha := private.fecha_actual_club();
  v_cantidad := private.marcar_cuotas_vencidas();

  return jsonb_build_object(
    'fecha_referencia', v_fecha,
    'actualizadas', v_cantidad
  );
end;
$$;

-- Inserta aplicaciones activas de un pago ya bloqueado. El llamador debe tener
-- el lock asesor del socio y el pago bloqueado FOR UPDATE; las cuotas se
-- bloquean acá en orden ascendente de id para evitar interbloqueos.
create or replace function private.registrar_aplicaciones_pago(
  p_pago_id uuid,
  p_socio_id uuid,
  p_aplicaciones jsonb,
  p_ahora timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_fecha date := private.fecha_actual_club();
  v_pago_importe numeric(12,2);
  v_pago_aplicado numeric(12,2) := 0;
  v_total_solicitado numeric(12,2) := 0;
  v_cuota_id uuid;
  v_cuota_socio uuid;
  v_cuota_importe numeric(12,2);
  v_gracia date;
  v_pagado_antes numeric(12,2);
  v_pagado_despues numeric(12,2);
  v_importe numeric(12,2);
  v_estado_anterior public.estado_cuota;
  v_estado_nuevo public.estado_cuota;
  v_aplicacion_id bigint;
  v_item jsonb;
begin
  select p.importe
  into v_pago_importe
  from public.pagos p
  where p.id = p_pago_id
    and p.socio_id = p_socio_id
    and p.anulado_en is null;

  if not found then
    raise exception 'Pago no encontrado o anulado' using errcode = 'P0002';
  end if;

  select coalesce(sum(a.importe), 0)::numeric(12,2)
  into v_pago_aplicado
  from public.pago_aplicaciones a
  where a.pago_id = p_pago_id
    and a.revertida_en is null;

  select coalesce(sum((item ->> 'importe')::numeric), 0)::numeric(12,2)
  into v_total_solicitado
  from jsonb_array_elements(p_aplicaciones) as elem(item);

  if v_pago_aplicado + v_total_solicitado > v_pago_importe then
    raise exception 'Las aplicaciones superan el saldo disponible del pago'
      using errcode = 'P0001';
  end if;

  -- Bloqueo determinístico de cuotas: todas del mismo socio, por id ascendente.
  for v_cuota_id in
    select distinct (elem.item ->> 'cuota_id')::uuid
    from jsonb_array_elements(p_aplicaciones) as elem(item)
    order by 1
  loop
    select c.socio_id
    into v_cuota_socio
    from public.cuotas c
    where c.id = v_cuota_id
    for update;

    if not found then
      raise exception 'Cuota no encontrada' using errcode = 'P0002';
    end if;

    if v_cuota_socio <> p_socio_id then
      raise exception 'La cuota no pertenece al socio del pago'
        using errcode = 'P0001';
    end if;
  end loop;

  for v_item in
    select value
    from jsonb_array_elements(p_aplicaciones)
  loop
    v_cuota_id := (v_item ->> 'cuota_id')::uuid;
    v_importe := (v_item ->> 'importe')::numeric(12,2);

    select
      c.importe,
      c.fecha_gracia_hasta,
      coalesce(
        (
          select sum(a.importe)
          from public.pago_aplicaciones a
          where a.cuota_id = c.id
            and a.revertida_en is null
        ),
        0
      )::numeric(12,2)
    into v_cuota_importe, v_gracia, v_pagado_antes
    from public.cuotas c
    where c.id = v_cuota_id;

    if exists (
      select 1
      from public.pago_aplicaciones a
      where a.pago_id = p_pago_id
        and a.cuota_id = v_cuota_id
        and a.revertida_en is null
    ) then
      raise exception 'La cuota ya tiene una aplicación activa de este pago'
        using errcode = '23505';
    end if;

    if v_importe > v_cuota_importe - v_pagado_antes then
      raise exception 'El importe aplicado supera el saldo de la cuota'
        using errcode = 'P0001';
    end if;

    v_estado_anterior := private.calcular_estado_cuota(
      v_cuota_importe,
      v_pagado_antes,
      v_gracia,
      v_fecha
    );

    insert into public.pago_aplicaciones (
      pago_id,
      cuota_id,
      importe,
      aplicado_por,
      creado_en
    )
    values (p_pago_id, v_cuota_id, v_importe, auth.uid(), p_ahora)
    returning id into v_aplicacion_id;

    v_pagado_despues := v_pagado_antes + v_importe;
    v_estado_nuevo := private.calcular_estado_cuota(
      v_cuota_importe,
      v_pagado_despues,
      v_gracia,
      v_fecha
    );

    update public.cuotas
    set
      estado = v_estado_nuevo,
      actualizada_en = p_ahora
    where id = v_cuota_id;

    v_pago_aplicado := v_pago_aplicado + v_importe;

    insert into public.cuotas_pagos_eventos (
      socio_id,
      cuota_id,
      pago_id,
      aplicacion_id,
      tipo_evento,
      actor_user_id,
      actor_tipo,
      motivo,
      detalle,
      creado_en
    )
    values (
      p_socio_id,
      v_cuota_id,
      p_pago_id,
      v_aplicacion_id,
      'pago_aplicado',
      auth.uid(),
      'admin',
      null,
      jsonb_build_object(
        'importe_aplicado', v_importe::text,
        'cuota_importe', v_cuota_importe::text,
        'cuota_pagado_antes', v_pagado_antes::text,
        'cuota_pagado_despues', v_pagado_despues::text,
        'cuota_saldo_despues',
          (v_cuota_importe - v_pagado_despues)::numeric(12,2)::text,
        'cuota_estado_anterior', v_estado_anterior,
        'cuota_estado_nuevo', v_estado_nuevo,
        'pago_importe', v_pago_importe::text,
        'pago_aplicado_despues', v_pago_aplicado::text,
        'pago_saldo_disponible_despues',
          (v_pago_importe - v_pago_aplicado)::numeric(12,2)::text
      ),
      p_ahora
    );
  end loop;
end;
$$;

create or replace function public.registrar_pago(
  p_socio_id uuid,
  p_importe numeric,
  p_fecha_pago date,
  p_observaciones text default null,
  p_aplicaciones jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_importe numeric(12,2);
  v_observaciones text;
  v_fecha_hoy date;
  v_ahora timestamptz;
  v_aplicaciones jsonb;
  v_total_aplicado numeric(12,2) := 0;
  v_socio_estado public.estado_solicitud;
  v_pago_id uuid;
begin
  perform private.exigir_gestion_cuotas_pagos();

  if p_socio_id is null then
    raise exception 'Socio inválido' using errcode = '22023';
  end if;

  v_importe := private.validar_importe_positivo(p_importe);

  if p_fecha_pago is null then
    raise exception 'La fecha de pago es obligatoria' using errcode = '22023';
  end if;

  v_fecha_hoy := private.fecha_actual_club();
  if p_fecha_pago > v_fecha_hoy then
    raise exception 'La fecha de pago no puede ser futura' using errcode = '22023';
  end if;

  if p_fecha_pago < date '2000-01-01' then
    raise exception 'La fecha de pago es inválida' using errcode = '22023';
  end if;

  v_observaciones := nullif(btrim(coalesce(p_observaciones, '')), '');
  if v_observaciones is not null and char_length(v_observaciones) > 500 then
    raise exception 'Las observaciones son demasiado largas' using errcode = '22001';
  end if;

  v_aplicaciones := private.normalizar_aplicaciones(p_aplicaciones, true);

  select coalesce(sum((elem.item ->> 'importe')::numeric), 0)::numeric(12,2)
  into v_total_aplicado
  from jsonb_array_elements(v_aplicaciones) as elem(item);

  if v_total_aplicado > v_importe then
    raise exception 'Las aplicaciones superan el importe del pago'
      using errcode = 'P0001';
  end if;

  v_ahora := clock_timestamp();

  perform pg_advisory_xact_lock(
    hashtextextended('socio_cuotas:' || p_socio_id::text, 0)
  );

  select s.estado
  into v_socio_estado
  from public.socios s
  where s.id = p_socio_id;

  if not found then
    raise exception 'Socio no encontrado' using errcode = 'P0002';
  end if;

  if v_socio_estado <> 'aprobada' then
    raise exception 'El socio no tiene una membresía aprobada'
      using errcode = 'P0001';
  end if;

  insert into public.pagos (
    socio_id,
    importe,
    fecha_pago,
    registrado_por,
    observaciones,
    creado_en
  )
  values (
    p_socio_id,
    v_importe,
    p_fecha_pago,
    auth.uid(),
    v_observaciones,
    v_ahora
  )
  returning id into v_pago_id;

  insert into public.cuotas_pagos_eventos (
    socio_id,
    pago_id,
    tipo_evento,
    actor_user_id,
    actor_tipo,
    motivo,
    detalle,
    creado_en
  )
  values (
    p_socio_id,
    v_pago_id,
    'pago_registrado',
    auth.uid(),
    'admin',
    null,
    jsonb_build_object(
      'importe', v_importe::text,
      'fecha_pago', p_fecha_pago,
      'observaciones', v_observaciones,
      'registrado_por', auth.uid(),
      'aplicaciones_solicitadas', jsonb_array_length(v_aplicaciones),
      'importe_aplicado_solicitado', v_total_aplicado::text
    ),
    v_ahora
  );

  perform private.registrar_aplicaciones_pago(
    v_pago_id,
    p_socio_id,
    v_aplicaciones,
    v_ahora
  );

  return private.pago_json(v_pago_id);
end;
$$;

create or replace function public.aplicar_pago_a_cuotas(
  p_pago_id uuid,
  p_aplicaciones jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_socio_id uuid;
  v_pago_importe numeric(12,2);
  v_pago_anulado_en timestamptz;
  v_aplicaciones jsonb;
  v_total_solicitado numeric(12,2) := 0;
  v_aplicado_actual numeric(12,2) := 0;
  v_ahora timestamptz;
begin
  perform private.exigir_gestion_cuotas_pagos();

  if p_pago_id is null then
    raise exception 'Pago inválido' using errcode = '22023';
  end if;

  v_aplicaciones := private.normalizar_aplicaciones(p_aplicaciones, false);

  select p.socio_id
  into v_socio_id
  from public.pagos p
  where p.id = p_pago_id;

  if not found then
    raise exception 'Pago no encontrado' using errcode = 'P0002';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('socio_cuotas:' || v_socio_id::text, 0)
  );

  select p.importe, p.anulado_en
  into v_pago_importe, v_pago_anulado_en
  from public.pagos p
  where p.id = p_pago_id
  for update;

  if not found then
    raise exception 'Pago no encontrado' using errcode = 'P0002';
  end if;

  if v_pago_anulado_en is not null then
    raise exception 'El pago está anulado y no puede aplicarse'
      using errcode = 'P0001';
  end if;

  select coalesce(sum((elem.item ->> 'importe')::numeric), 0)::numeric(12,2)
  into v_total_solicitado
  from jsonb_array_elements(v_aplicaciones) as elem(item);

  select coalesce(sum(a.importe), 0)::numeric(12,2)
  into v_aplicado_actual
  from public.pago_aplicaciones a
  where a.pago_id = p_pago_id
    and a.revertida_en is null;

  if v_aplicado_actual + v_total_solicitado > v_pago_importe then
    raise exception 'Las aplicaciones superan el saldo disponible del pago'
      using errcode = 'P0001';
  end if;

  v_ahora := clock_timestamp();

  perform private.registrar_aplicaciones_pago(
    p_pago_id,
    v_socio_id,
    v_aplicaciones,
    v_ahora
  );

  return private.pago_json(p_pago_id);
end;
$$;

create or replace function public.anular_pago(
  p_pago_id uuid,
  p_motivo text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_motivo text;
  v_socio_id uuid;
  v_pago_importe numeric(12,2);
  v_anulado_en timestamptz;
  v_ahora timestamptz;
  v_fecha date;
  v_total_revertido numeric(12,2) := 0;
  v_cantidad_aplicaciones integer := 0;
  v_cuota_id uuid;
  v_aplicacion record;
  v_cuota_importe numeric(12,2);
  v_gracia date;
  v_pagado_antes numeric(12,2);
  v_pagado_despues numeric(12,2);
  v_estado_anterior public.estado_cuota;
  v_estado_nuevo public.estado_cuota;
begin
  perform private.exigir_gestion_cuotas_pagos();

  if p_pago_id is null then
    raise exception 'Pago inválido' using errcode = '22023';
  end if;

  v_motivo := btrim(coalesce(p_motivo, ''));
  if v_motivo = '' then
    raise exception 'El motivo de anulación es obligatorio' using errcode = 'P0001';
  end if;

  if char_length(v_motivo) > 300 then
    raise exception 'El motivo de anulación es demasiado largo'
      using errcode = '22001';
  end if;

  select p.socio_id
  into v_socio_id
  from public.pagos p
  where p.id = p_pago_id;

  if not found then
    raise exception 'Pago no encontrado' using errcode = 'P0002';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('socio_cuotas:' || v_socio_id::text, 0)
  );

  select p.importe, p.anulado_en
  into v_pago_importe, v_anulado_en
  from public.pagos p
  where p.id = p_pago_id
  for update;

  if not found then
    raise exception 'Pago no encontrado' using errcode = 'P0002';
  end if;

  if v_anulado_en is not null then
    raise exception 'El pago ya está anulado' using errcode = 'P0001';
  end if;

  v_fecha := private.fecha_actual_club();
  v_ahora := clock_timestamp();

  select
    count(*),
    coalesce(sum(a.importe), 0)::numeric(12,2)
  into v_cantidad_aplicaciones, v_total_revertido
  from public.pago_aplicaciones a
  where a.pago_id = p_pago_id
    and a.revertida_en is null;

  for v_cuota_id in
    select distinct a.cuota_id
    from public.pago_aplicaciones a
    where a.pago_id = p_pago_id
      and a.revertida_en is null
    order by a.cuota_id
  loop
    perform 1
    from public.cuotas c
    where c.id = v_cuota_id
    for update;
  end loop;

  update public.pagos
  set
    anulado_en = v_ahora,
    anulado_por = auth.uid(),
    motivo_anulacion = v_motivo
  where id = p_pago_id
    and anulado_en is null;

  if not found then
    raise exception 'El pago ya está anulado' using errcode = 'P0001';
  end if;

  insert into public.cuotas_pagos_eventos (
    socio_id,
    pago_id,
    tipo_evento,
    actor_user_id,
    actor_tipo,
    motivo,
    detalle,
    creado_en
  )
  values (
    v_socio_id,
    p_pago_id,
    'pago_anulado',
    auth.uid(),
    'admin',
    v_motivo,
    jsonb_build_object(
      'importe', v_pago_importe::text,
      'importe_revertido', v_total_revertido::text,
      'aplicaciones_revertidas', v_cantidad_aplicaciones,
      'motivo', v_motivo
    ),
    v_ahora
  );

  for v_aplicacion in
    select a.id, a.cuota_id, a.importe
    from public.pago_aplicaciones a
    where a.pago_id = p_pago_id
      and a.revertida_en is null
    order by a.cuota_id, a.id
  loop
    select
      c.importe,
      c.fecha_gracia_hasta,
      coalesce(
        (
          select sum(a2.importe)
          from public.pago_aplicaciones a2
          where a2.cuota_id = c.id
            and a2.revertida_en is null
        ),
        0
      )::numeric(12,2)
    into v_cuota_importe, v_gracia, v_pagado_antes
    from public.cuotas c
    where c.id = v_aplicacion.cuota_id;

    v_estado_anterior := private.calcular_estado_cuota(
      v_cuota_importe,
      v_pagado_antes,
      v_gracia,
      v_fecha
    );

    update public.pago_aplicaciones
    set
      revertida_en = v_ahora,
      revertida_por = auth.uid(),
      motivo_reversion = v_motivo
    where id = v_aplicacion.id
      and revertida_en is null;

    if not found then
      raise exception 'La aplicación cambió durante la anulación del pago'
        using errcode = 'P0001';
    end if;

    select coalesce(sum(a2.importe), 0)::numeric(12,2)
    into v_pagado_despues
    from public.pago_aplicaciones a2
    where a2.cuota_id = v_aplicacion.cuota_id
      and a2.revertida_en is null;

    v_estado_nuevo := private.calcular_estado_cuota(
      v_cuota_importe,
      v_pagado_despues,
      v_gracia,
      v_fecha
    );

    update public.cuotas
    set
      estado = v_estado_nuevo,
      actualizada_en = v_ahora
    where id = v_aplicacion.cuota_id;

    insert into public.cuotas_pagos_eventos (
      socio_id,
      cuota_id,
      pago_id,
      aplicacion_id,
      tipo_evento,
      actor_user_id,
      actor_tipo,
      motivo,
      detalle,
      creado_en
    )
    values (
      v_socio_id,
      v_aplicacion.cuota_id,
      p_pago_id,
      v_aplicacion.id,
      'aplicacion_revertida',
      auth.uid(),
      'admin',
      v_motivo,
      jsonb_build_object(
        'importe_revertido', v_aplicacion.importe::text,
        'cuota_importe', v_cuota_importe::text,
        'cuota_pagado_antes', v_pagado_antes::text,
        'cuota_pagado_despues', v_pagado_despues::text,
        'cuota_saldo_despues',
          (v_cuota_importe - v_pagado_despues)::numeric(12,2)::text,
        'cuota_estado_anterior', v_estado_anterior,
        'cuota_estado_nuevo', v_estado_nuevo,
        'motivo', v_motivo
      ),
      v_ahora
    );
  end loop;

  return private.pago_json(p_pago_id);
end;
$$;

-- 10. Privilegios mínimos de funciones.
revoke all on function private.fecha_actual_club()
  from public, anon, authenticated, service_role;
revoke all on function private.validar_importe_positivo(numeric)
  from public, anon, authenticated, service_role;
revoke all on function private.calcular_estado_cuota(numeric, numeric, date, date)
  from public, anon, authenticated, service_role;
revoke all on function private.exigir_gestion_cuotas_pagos()
  from public, anon, authenticated, service_role;
revoke all on function private.normalizar_aplicaciones(jsonb, boolean)
  from public, anon, authenticated, service_role;
revoke all on function private.marcar_cuotas_vencidas()
  from public, anon, authenticated, service_role;
revoke all on function private.proteger_cuotas_pagos_eventos()
  from public, anon, authenticated, service_role;
revoke all on function private.proteger_configuracion_cuotas()
  from public, anon, authenticated, service_role;
revoke all on function private.proteger_cuota_inmutable()
  from public, anon, authenticated, service_role;
revoke all on function private.proteger_pago_inmutable()
  from public, anon, authenticated, service_role;
revoke all on function private.proteger_aplicacion_pago_inmutable()
  from public, anon, authenticated, service_role;
revoke all on function private.pago_json(uuid)
  from public, anon, authenticated, service_role;
revoke all on function private.saldos_socio_json(uuid)
  from public, anon, authenticated, service_role;
revoke all on function private.registrar_aplicaciones_pago(uuid, uuid, jsonb, timestamptz)
  from public, anon, authenticated, service_role;

revoke all on function public.configurar_importe_cuota(numeric)
  from public, anon, authenticated, service_role;
revoke all on function public.generar_cuotas_mensuales(text)
  from public, anon, authenticated, service_role;
revoke all on function public.consultar_saldos_socio(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.actualizar_cuotas_vencidas()
  from public, anon, authenticated, service_role;
revoke all on function public.registrar_pago(uuid, numeric, date, text, jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.aplicar_pago_a_cuotas(uuid, jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.anular_pago(uuid, text)
  from public, anon, authenticated, service_role;

grant execute on function public.configurar_importe_cuota(numeric) to authenticated;
grant execute on function public.generar_cuotas_mensuales(text) to authenticated;
grant execute on function public.consultar_saldos_socio(uuid) to authenticated;
grant execute on function public.actualizar_cuotas_vencidas() to authenticated;
grant execute on function public.registrar_pago(uuid, numeric, date, text, jsonb)
  to authenticated;
grant execute on function public.aplicar_pago_a_cuotas(uuid, jsonb) to authenticated;
grant execute on function public.anular_pago(uuid, text) to authenticated;

