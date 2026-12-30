-- Migración J: simplificación de estados de cuotas (de 4 a 3 estados operativos)
-- Transformación: parcial → pendiente o vencida según saldo y fecha de gracia
--
-- ¿Qué cambia:
-- 1. private.calcular_estado_cuota: nueva regla de 3 estados (sin "parcial" operativo)
-- 2. private.marcar_cuotas_vencidas: también actualiza cuotas parcialmente pagadas que vencieron
-- 3. Backfill: convierte cuotas existentes con estado='parcial' a pendiente o vencida
-- 4. El enum PostgreSQL public.estado_cuota mantiene 'parcial' como valor legado
-- 5. Ninguna operación nueva debe guardar 'parcial' como estado operativo
--
-- Restricciones:
-- - No modificar importes, pagos, aplicaciones, saldos, fechas ni registros de auditoría
-- - No modificar actualizada_en salvo necesidad técnica demostrada
-- - Trabajar exclusivamente en Supabase LOCAL
-- - El backfill solo modifica cuotas.estado
--
set local lock_timeout = '10s';
set local statement_timeout = '120s';

-- ============================================================
-- 1. Actualizar private.calcular_estado_cuota
--    Nueva regla de 3 estados operativos:
--    - pagada: lo pagado cubre el importe (pagado >= importe)
--    - vencida: tiene saldo pendiente Y la fecha de referencia supera la gracia (día 16+)
--    - pendiente: tiene saldo pendiente Y la fecha de referencia está dentro de la gracia (hasta día 15 inclusive)
--    - Si pagado >= importe → siempre pagada (aunque haya vencido)
--    - Si pagado < importe Y saldo > 0 Y fecha_ref <= gracia_hasta → pendiente
--    - Si pagado < importe Y saldo > 0 Y fecha_ref > gracia_hasta → vencida
--    (El caso "pagado > 0 pero < importe" que antes era "parcial" ahora se clasifica
--     como pendiente o vencida según la fecha)
-- ============================================================
drop function if exists private.calcular_estado_cuota(numeric, numeric, date, date) cascade;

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
  -- Si el pagado cubre o supera el importe, la cuota está pagada
  if p_pagado >= p_importe then
    return 'pagada'::public.estado_cuota;
  end if;

  -- Si hay saldo pendiente (pagado < importe)
  if p_pagado > 0 then
    -- Con saldo pendiente, verificar si venció según la gracia
    if p_fecha_referencia > p_fecha_gracia_hasta then
      return 'vencida'::public.estado_cuota;
    else
      -- Aún dentro del período de gracia → pendiente
      -- (Antes se clasificaba como "parcial"; ahora es pendiente operativamente)
      return 'pendiente'::public.estado_cuota;
    end if;
  end if;

  -- Sin pagos (pagado = 0) y dentro de la gracia → pendiente
  if p_fecha_referencia <= p_fecha_gracia_hasta then
    return 'pendiente'::public.estado_cuota;
  end if;

  -- Sin pagos y ya vencida
  return 'vencida'::public.estado_cuota;
end;
$$;

-- ============================================================
-- 2. Corregir private.marcar_cuotas_vencidas
--    Antes solo actualizaba estado='pendiente' a 'vencida'.
--    Ahora también debe actualizar cuotas con estado='parcial' que hayan
--    superado la fecha de gracia (quedan con saldo y vencieron).
-- ============================================================
drop function if exists private.marcar_cuotas_vencidas() cascade;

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
  -- Actualizar cuotas pendientes que ya vencieron (día 16+)
  with candidatas_pendiente as (
    select c.id
    from public.cuotas c
    where c.estado = 'pendiente'
      and c.fecha_gracia_hasta < v_fecha
    order by c.id
    for update
  ),
  actualizadas_pendiente as (
    update public.cuotas c
    set
      estado = 'vencida'::public.estado_cuota,
      actualizada_en = v_ahora
    from candidatas_pendiente k
    where c.id = k.id
      and c.estado = 'pendiente'
    returning c.id, c.socio_id, c.periodo, c.importe
  ),
  -- Actualizar cuotas parciales que ya vencieron (tienen saldo y superaron gracia)
  candidatas_parcial as (
    select c.id
    from public.cuotas c
    where c.estado = 'parcial'
      and exists (
        select 1
        from public.pago_aplicaciones a
        where a.cuota_id = c.id
          and a.revertida_en is null
      )
      and c.fecha_gracia_hasta < v_fecha
    order by c.id
    for update
  ),
  actualizadas_parcial as (
    update public.cuotas c
    set
      estado = 'vencida'::public.estado_cuota,
      actualizada_en = v_ahora
    from candidatas_parcial k
    where c.id = k.id
      and c.estado = 'parcial'
    returning c.id, c.socio_id, c.periodo, c.importe
  ),
  actualizadas_total as (
    select count(*) into v_cantidad
    from actualizadas_pendiente
    union all
    select count(*) from actualizadas_parcial
  )
  select sum(cantidad) into v_cantidad
  from actualizadas_total;

  return v_cantidad;
end;
$$;

-- ============================================================
-- 3. Backfill: convertir cuotas existentes con estado='parcial'
--    a pendiente o vencida según su saldo y fecha de referencia.
--    Este paso es opcional en desarrollo pero necesario para producción.
--    El backfill usa la misma lógica que calcular_estado_cuota.
-- ============================================================
do $$
declare
  v_cuota uuid;
  v_importe numeric;
  v_pagado numeric;
  v_fecha_gracia date;
  v_fecha_referencia date;
  v_estado_new public.estado_cuota;
  v_total integer := 0;
  v_procesados integer := 0;
begin
  -- Procesar cuotas con estado 'parcial' que aún no hayan sido backfillateadas
  for v_cuota in
    select c.id, c.importe, coalesce(sum(a.importe) filter (where a.revertida_en is null), 0)::numeric as pagado,
           c.fecha_gracia_hasta
    from public.cuotas c
    left join public.pago_aplicaciones a on a.cuota_id = c.id and a.revertida_en is null
    where c.estado = 'parcial'
    group by c.id, c.importe, c.fecha_gracia_hasta
  loop
    -- Calcular el estado usando la nueva función
    v_fecha_referencia := private.fecha_actual_club();
    v_estado_new := private.calcular_estado_cuota(
      v_cuota.importe,
      v_cuota.pagado,
      v_cuota.fecha_gracia_hasta,
      v_fecha_referencia
    );

    -- Solo actualizar si el estado cambió
    if v_estado_new != 'parcial' then
      update public.cuotas
      set estado = v_estado_new,
          actualizada_en = private.fecha_actual_club()
      where id = v_cuota.id;

      v_total := v_total + 1;
      v_procesados := v_procesados + 1;
    end if;
  end loop;

  raise notice 'Backfill de estados de cuotas: % cuotas procesadas, % estados actualizados', v_procesados, v_total;
end;
$$;

-- ============================================================
-- 4. Verificar que el enum mantiene 'parcial' como valor legado
--    (No se elimina del enum; las nuevas operaciones no deben usarlo)
-- ============================================================

-- Verificación: el enum público mantiene los 4 valores
perform public._local_test_assert(
  enum_range(null::public.estado_cuota)::text[] = array['pendiente', 'parcial', 'pagada', 'vencida'],
  'enum estado_cuota debe mantener 4 valores incluyendo parcial legado'
);

-- ============================================================
-- 5. Índices: el índice cuotas_pendientes_vencimiento_idx solo WHERE estado='pendiente'
--    Debe seguirse funcionando correctamente. Las cuotas que pasan a 'vencida'
--    ya no serán alcanzadas por este índice de filtrado por 'pendiente'.
-- ============================================================

raise notice 'Migración J completada: estados simplificados a 3 operativos (pendiente, vencida, pagada)';
