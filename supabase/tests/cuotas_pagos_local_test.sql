-- Pruebas SQL locales de la migración I (cuotas y pagos).
-- Ejecutar en una base aislada clonada de la validación de la migración H:
--   docker exec cda-pg-test psql -U postgres -d cda_cuotas_pagos_i_test \
--     -v ON_ERROR_STOP=1 -f /migrations-tests/cuotas_pagos_local_test.sql
-- Todo ocurre dentro de una transacción que termina en ROLLBACK.

\set ON_ERROR_STOP on
\echo '== Inicio pruebas locales cuotas y pagos =='

begin;
set local lock_timeout = '10s';
set local statement_timeout = '120s';

-- Helpers efímeros de aserción (se descartan con el ROLLBACK final).
create or replace function public._local_test_assert(p_cond boolean, p_msg text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_cond is not true then
    raise exception 'ASSERT FAILED: %', p_msg using errcode = 'ZZ998';
  end if;
end;
$$;

create or replace function public._local_test_expect_error(
  p_sql text,
  p_state text,
  p_fragment text
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_state text;
  v_message text;
begin
  begin
    execute p_sql;
    raise exception using errcode = 'ZZ999', message = 'No se produjo el error esperado';
  exception
    when others then
      get stacked diagnostics
        v_state = returned_sqlstate,
        v_message = message_text;

      if v_state = 'ZZ999' then
        raise exception 'No se produjo el error esperado (%). SQL: %', p_fragment, p_sql
          using errcode = 'ZZ998';
      end if;

      if v_state is distinct from p_state then
        raise exception 'SQLSTATE esperado % pero se obtuvo %: %',
          p_state, v_state, v_message
          using errcode = 'ZZ998';
      end if;

      if strpos(v_message, p_fragment) = 0 then
        raise exception 'Mensaje inesperado: "%" (se buscaba "%")',
          v_message, p_fragment
          using errcode = 'ZZ998';
      end if;
  end;
end;
$$;

grant execute on function public._local_test_assert(boolean, text) to authenticated;
grant execute on function public._local_test_expect_error(text, text, text) to authenticated;

-- 1. Zona horaria, cálculo de estados y restricciones estructurales.
do $$
declare
  v_esperada date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
begin
  perform public._local_test_assert(
    private.fecha_actual_club() = v_esperada,
    'fecha_actual_club debe usar America/Argentina/Buenos_Aires'
  );
  perform public._local_test_assert(
    enum_range(null::public.estado_cuota)::text[] = array['pendiente', 'parcial', 'pagada', 'vencida'],
    'enum estado_cuota inesperado'
  );

  -- Vencimiento día 10; gracia hasta día 15 inclusive; vencida desde día 16.
  perform public._local_test_assert(
    private.calcular_estado_cuota(5000, 0, date '2026-03-15', date '2026-03-09') = 'pendiente',
    'antes del vencimiento debe ser pendiente'
  );
  perform public._local_test_assert(
    private.calcular_estado_cuota(5000, 0, date '2026-03-15', date '2026-03-10') = 'pendiente',
    'el día de vencimiento sigue pendiente'
  );
  perform public._local_test_assert(
    private.calcular_estado_cuota(5000, 0, date '2026-03-15', date '2026-03-15') = 'pendiente',
    'el día 15 de gracia inclusive sigue pendiente'
  );
  perform public._local_test_assert(
    private.calcular_estado_cuota(5000, 0, date '2026-03-15', date '2026-03-16') = 'vencida',
    'desde el día 16 debe ser vencida'
  );
  perform public._local_test_assert(
    private.calcular_estado_cuota(5000, 0.01, date '2026-03-15', date '2026-03-16') = 'parcial',
    'pago parcial debe dar parcial incluso vencida'
  );
  perform public._local_test_assert(
    private.calcular_estado_cuota(5000, 5000, date '2026-03-15', date '2026-03-16') = 'pagada',
    'pago total debe dar pagada'
  );

  -- Validación de importes.
  perform public._local_test_assert(
    private.validar_importe_positivo(1234.56) = 1234.56::numeric(12, 2),
    'importe válido debe normalizarse'
  );
end;
$$;

do $$
declare
  v_socio uuid := 'c5236501-6ed9-401e-b398-9bd73ef8e96f';
begin
  perform public._local_test_expect_error(
    format(
      $sql$insert into public.cuotas (socio_id, periodo, importe, fecha_vencimiento, fecha_gracia_hasta)
       values (%L, '2098-01', 100, date '2098-01-11', date '2098-01-15')$sql$,
      v_socio
    ),
    '23514',
    'cuotas_fecha_vencimiento_check'
  );
  perform public._local_test_expect_error(
    format(
      $sql$insert into public.cuotas (socio_id, periodo, importe, fecha_vencimiento, fecha_gracia_hasta)
       values (%L, '2098-01', 100, date '2098-01-10', date '2098-01-14')$sql$,
      v_socio
    ),
    '23514',
    'cuotas_fecha_gracia_check'
  );

  begin
    insert into public.cuotas (
      socio_id, periodo, importe, fecha_vencimiento, fecha_gracia_hasta
    )
    values (
      v_socio, '2098-02', 100, date '2098-02-10', date '2098-02-15'
    );

    perform public._local_test_expect_error(
      format(
        $sql$insert into public.cuotas (socio_id, periodo, importe, fecha_vencimiento, fecha_gracia_hasta)
         values (%L, '2098-02', 200, date '2098-02-10', date '2098-02-15')$sql$,
        v_socio
      ),
      '23505',
      'cuotas_socio_periodo_unique'
    );

    -- Fuerza el rollback de la subtransacción para no contaminar las secciones
    -- siguientes con la cuota de prueba 2098-02.
    raise exception using errcode = 'ZZ997', message = 'rollback fixture sección 1';
  exception
    when sqlstate 'ZZ997' then
      null;
  end;
end;
$$;

\echo '== Sección 1 OK: zona horaria, estados y restricciones =='

-- 2. Autorización, RLS, privilegios y configuración.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', '10000000-0000-4000-8000-000000000001',
    'role', 'authenticated',
    'iat', floor(extract(epoch from now()))::bigint,
    'amr', jsonb_build_array(jsonb_build_object('method', 'password')),
    'app_metadata', jsonb_build_object('role', 'admin_general')
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_res jsonb;
  v_config public.cuotas_configuracion%rowtype;
  v_evento public.cuotas_pagos_eventos%rowtype;
begin
  perform public._local_test_expect_error(
    $sql$select public.generar_cuotas_mensuales('2030-01')$sql$,
    'P0001',
    'Configurá el importe mensual'
  );

  v_res := public.configurar_importe_cuota(5000);
  perform public._local_test_assert(
    v_res ->> 'importe_mensual' = '5000.00',
    'configurar_importe_cuota debe devolver importe normalizado'
  );

  select * into v_config from public.cuotas_configuracion where id = 1;
  perform public._local_test_assert(v_config.importe_mensual = 5000.00, 'configuración guardada');
  perform public._local_test_assert(
    v_config.actualizado_por = '10000000-0000-4000-8000-000000000001',
    'configuración registra admin general'
  );

  select * into v_evento
  from public.cuotas_pagos_eventos
  where tipo_evento = 'configuracion_importe_actualizada'
  order by id
  limit 1;
  perform public._local_test_assert(v_evento.actor_user_id = auth.uid(), 'auditoría actor admin');
  perform public._local_test_assert(v_evento.actor_tipo = 'admin', 'auditoría tipo admin');
  perform public._local_test_assert(
    v_evento.detalle ->> 'importe_anterior' is null
    and v_evento.detalle ->> 'importe_nuevo' = '5000.00',
    'auditoría de configuración inicial'
  );
end;
$$;
reset role;

-- admin_contenido: sin acceso a RPC ni lectura RLS ni escritura directa.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', '10000000-0000-4000-8000-000000000003',
    'role', 'authenticated',
    'iat', floor(extract(epoch from now()))::bigint,
    'amr', jsonb_build_array(jsonb_build_object('method', 'password')),
    'app_metadata', jsonb_build_object('role', 'admin_contenido')
  )::text,
  true
);
set local role authenticated;
do $$
declare
  v_sql text;
  v_sqls text[] := array[
    $sql$select public.configurar_importe_cuota(100)$sql$,
    $sql$select public.generar_cuotas_mensuales('2030-01')$sql$,
    $sql$select public.consultar_saldos_socio('c5236501-6ed9-401e-b398-9bd73ef8e96f')$sql$,
    $sql$select public.actualizar_cuotas_vencidas()$sql$,
    $sql$select public.registrar_pago('c5236501-6ed9-401e-b398-9bd73ef8e96f', 100, date '2020-01-01', null, '[]'::jsonb)$sql$,
    $sql$select public.aplicar_pago_a_cuotas('11111111-1111-4111-8111-111111111111', '[]'::jsonb)$sql$,
    $sql$select public.anular_pago('11111111-1111-4111-8111-111111111111', 'motivo')$sql$
  ];
  v_visibles integer;
begin
  foreach v_sql in array v_sqls loop
    perform public._local_test_expect_error(v_sql, '42501', 'No autorizado');
  end loop;

  select count(*) into v_visibles from public.cuotas_configuracion;
  perform public._local_test_assert(v_visibles = 0, 'RLS oculta configuración a admin_contenido');

  perform public._local_test_expect_error(
    $sql$insert into public.cuotas_configuracion (id, importe_mensual) values (1, 999)$sql$,
    '42501',
    'permission denied'
  );
  perform public._local_test_expect_error(
    $sql$update public.cuotas_configuracion set importe_mensual = 999 where id = 1$sql$,
    '42501',
    'permission denied'
  );
  perform public._local_test_expect_error(
    $sql$delete from public.cuotas_pagos_eventos$sql$,
    '42501',
    'permission denied'
  );
end;
$$;
reset role;

-- Socio autenticado: no puede gestionar RPC, leer ni escribir pagos/cuotas.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', '20000000-0000-4000-8000-000000000010',
    'role', 'authenticated',
    'iat', floor(extract(epoch from now()))::bigint,
    'amr', jsonb_build_array(jsonb_build_object('method', 'password')),
    'app_metadata', jsonb_build_object('role', 'socio')
  )::text,
  true
);
set local role authenticated;
do $$
declare
  v_sql text;
  v_sqls text[] := array[
    $sql$select public.configurar_importe_cuota(100)$sql$,
    $sql$select public.generar_cuotas_mensuales('2030-01')$sql$,
    $sql$select public.consultar_saldos_socio('c5236501-6ed9-401e-b398-9bd73ef8e96f')$sql$,
    $sql$select public.actualizar_cuotas_vencidas()$sql$,
    $sql$select public.registrar_pago('c5236501-6ed9-401e-b398-9bd73ef8e96f', 100, date '2020-01-01', null, '[]'::jsonb)$sql$,
    $sql$select public.aplicar_pago_a_cuotas('11111111-1111-4111-8111-111111111111', '[]'::jsonb)$sql$,
    $sql$select public.anular_pago('11111111-1111-4111-8111-111111111111', 'motivo')$sql$
  ];
  v_visibles integer;
begin
  foreach v_sql in array v_sqls loop
    perform public._local_test_expect_error(v_sql, '42501', 'No autorizado');
  end loop;

  select count(*) into v_visibles from public.cuotas_configuracion;
  perform public._local_test_assert(v_visibles = 0, 'RLS oculta configuración a un socio');

  perform public._local_test_expect_error(
    $sql$insert into public.pagos (socio_id, importe, fecha_pago, registrado_por)
         values ('c5236501-6ed9-401e-b398-9bd73ef8e96f', 100, date '2020-01-01', '20000000-0000-4000-8000-000000000010')$sql$,
    '42501',
    'permission denied'
  );
end;
$$;
reset role;

-- Sesión de recuperación de contraseña: incluso admin_general queda bloqueado.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', '10000000-0000-4000-8000-000000000001',
    'role', 'authenticated',
    'iat', floor(extract(epoch from now()))::bigint,
    'amr', jsonb_build_array(jsonb_build_object('method', 'recovery')),
    'app_metadata', jsonb_build_object('role', 'admin_general')
  )::text,
  true
);
set local role authenticated;
do $$
declare
  v_visibles integer;
begin
  perform public._local_test_expect_error(
    $sql$select public.configurar_importe_cuota(100)$sql$,
    '42501',
    'No autorizado'
  );
  perform public._local_test_expect_error(
    $sql$select public.registrar_pago('c5236501-6ed9-401e-b398-9bd73ef8e96f', 100, date '2020-01-01', null, '[]'::jsonb)$sql$,
    '42501',
    'No autorizado'
  );
  select count(*) into v_visibles from public.cuotas_configuracion;
  perform public._local_test_assert(v_visibles = 0, 'RLS bloquea lectura en sesión de recuperación');
end;
$$;
reset role;

-- Bloqueo persistente por proceso de recuperación activo.
insert into private.recuperacion_admin_procesos (user_id, token_hash, expira_en)
values (
  '10000000-0000-4000-8000-000000000001',
  repeat('a', 64),
  now() + interval '1 hour'
);

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', '10000000-0000-4000-8000-000000000001',
    'role', 'authenticated',
    'iat', floor(extract(epoch from now()))::bigint,
    'amr', jsonb_build_array(jsonb_build_object('method', 'password')),
    'app_metadata', jsonb_build_object('role', 'admin_general')
  )::text,
  true
);
set local role authenticated;
do $$
declare
  v_visibles integer;
begin
  perform public._local_test_expect_error(
    $sql$select public.configurar_importe_cuota(100)$sql$,
    '42501',
    'No autorizado'
  );
  perform public._local_test_expect_error(
    $sql$select public.anular_pago('11111111-1111-4111-8111-111111111111', 'motivo')$sql$,
    '42501',
    'No autorizado'
  );
  select count(*) into v_visibles from public.cuotas_configuracion;
  perform public._local_test_assert(v_visibles = 0, 'RLS bloquea lectura con recuperación activa');
end;
$$;
reset role;

delete from private.recuperacion_admin_procesos
where user_id = '10000000-0000-4000-8000-000000000001'
  and token_hash = repeat('a', 64);

-- admin_socios: permitido (actualiza importe y deja auditoría).
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', '10000000-0000-4000-8000-000000000002',
    'role', 'authenticated',
    'iat', floor(extract(epoch from now()))::bigint,
    'amr', jsonb_build_array(jsonb_build_object('method', 'password')),
    'app_metadata', jsonb_build_object('role', 'admin_socios')
  )::text,
  true
);
set local role authenticated;
do $$
declare
  v_res jsonb;
  v_evento public.cuotas_pagos_eventos%rowtype;
  v_eventos integer;
  v_visibles integer;
begin
  v_res := public.configurar_importe_cuota(5200);
  perform public._local_test_assert(
    v_res ->> 'importe_mensual' = '5200.00',
    'admin_socios puede configurar el importe'
  );

  select count(*) into v_visibles from public.cuotas_configuracion;
  perform public._local_test_assert(v_visibles = 1, 'admin_socios puede leer configuración');

  select count(*) into v_eventos
  from public.cuotas_pagos_eventos
  where tipo_evento = 'configuracion_importe_actualizada';
  perform public._local_test_assert(v_eventos = 2, 'dos eventos de configuración');

  select * into v_evento
  from public.cuotas_pagos_eventos
  where tipo_evento = 'configuracion_importe_actualizada'
  order by id desc
  limit 1;

  perform public._local_test_assert(
    v_evento.detalle ->> 'importe_anterior' = '5000.00'
    and v_evento.detalle ->> 'importe_nuevo' = '5200.00',
    'auditoría conserva importe anterior y nuevo'
  );
  perform public._local_test_assert(
    v_evento.actor_user_id = '10000000-0000-4000-8000-000000000002'
    and v_evento.actor_tipo = 'admin',
    'auditoría registra al admin_socios'
  );
end;
$$;
reset role;

-- Privilegios efectivos y RLS.
do $$
declare
  v_tabla text;
  v_tablas text[] := array[
    'cuotas_configuracion', 'cuotas', 'pagos', 'pago_aplicaciones', 'cuotas_pagos_eventos'
  ];
  v_fn text;
  v_funciones text[] := array[
    'public.configurar_importe_cuota(numeric)',
    'public.generar_cuotas_mensuales(text)',
    'public.consultar_saldos_socio(uuid)',
    'public.actualizar_cuotas_vencidas()',
    'public.registrar_pago(uuid, numeric, date, text, jsonb)',
    'public.aplicar_pago_a_cuotas(uuid, jsonb)',
    'public.anular_pago(uuid, text)'
  ];
  v_politicas integer;
  v_solo_select boolean;
begin
  foreach v_tabla in array v_tablas loop
    perform public._local_test_assert(
      (select relrowsecurity from pg_class where oid = format('public.%I', v_tabla)::regclass),
      'RLS habilitado en ' || v_tabla
    );
    perform public._local_test_assert(
      has_table_privilege('authenticated', format('public.%I', v_tabla), 'SELECT'),
      'authenticated SELECT en ' || v_tabla
    );
    perform public._local_test_assert(
      not has_table_privilege('authenticated', format('public.%I', v_tabla), 'INSERT'),
      'authenticated sin INSERT en ' || v_tabla
    );
    perform public._local_test_assert(
      not has_table_privilege('authenticated', format('public.%I', v_tabla), 'UPDATE'),
      'authenticated sin UPDATE en ' || v_tabla
    );
    perform public._local_test_assert(
      not has_table_privilege('authenticated', format('public.%I', v_tabla), 'DELETE'),
      'authenticated sin DELETE en ' || v_tabla
    );
    perform public._local_test_assert(
      not has_table_privilege('anon', format('public.%I', v_tabla), 'SELECT'),
      'anon sin SELECT en ' || v_tabla
    );
    perform public._local_test_assert(
      not has_table_privilege('service_role', format('public.%I', v_tabla), 'SELECT')
      and not has_table_privilege('service_role', format('public.%I', v_tabla), 'INSERT'),
      'service_role sin privilegios en ' || v_tabla
    );
  end loop;

  foreach v_fn in array v_funciones loop
    perform public._local_test_assert(
      has_function_privilege('authenticated', v_fn, 'EXECUTE'),
      'authenticated EXECUTE en ' || v_fn
    );
    perform public._local_test_assert(
      not has_function_privilege('anon', v_fn, 'EXECUTE'),
      'anon sin EXECUTE en ' || v_fn
    );
    perform public._local_test_assert(
      not has_function_privilege('service_role', v_fn, 'EXECUTE'),
      'service_role sin EXECUTE en ' || v_fn
    );
  end loop;

  perform public._local_test_assert(
    not has_schema_privilege('authenticated', 'private', 'USAGE'),
    'authenticated sin USAGE en private'
  );
  perform public._local_test_assert(
    not has_function_privilege('authenticated', 'private.validar_importe_positivo(numeric)', 'EXECUTE'),
    'authenticated sin EXECUTE en helper privado'
  );
  perform public._local_test_assert(
    not has_sequence_privilege('authenticated', 'public.pago_aplicaciones_id_seq', 'USAGE')
    and not has_sequence_privilege('service_role', 'public.pago_aplicaciones_id_seq', 'USAGE')
    and not has_sequence_privilege('authenticated', 'public.cuotas_pagos_eventos_id_seq', 'USAGE'),
    'sin privilegios de secuencias'
  );

  select count(*), bool_and(cmd = 'SELECT')
  into v_politicas, v_solo_select
  from pg_policies
  where schemaname = 'public'
    and tablename = any(v_tablas);
  perform public._local_test_assert(
    v_politicas = 5 and v_solo_select,
    'una política RLS de solo SELECT por tabla nueva'
  );
end;
$$;

\echo '== Sección 2 OK: autorización, RLS, privilegios y configuración =='

-- 3. Generación mensual, importe congelado, idempotencia y auditoría.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', '10000000-0000-4000-8000-000000000002',
    'role', 'authenticated',
    'iat', floor(extract(epoch from now()))::bigint,
    'amr', jsonb_build_array(jsonb_build_object('method', 'password')),
    'app_metadata', jsonb_build_object('role', 'admin_socios')
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_res jsonb;
  v_activos integer;
  v_cuotas integer;
  v_importe_min numeric;
  v_importe_max numeric;
  v_todas_vencidas boolean;
  v_todas_pendientes boolean;
  v_dia_vencimiento_ok boolean;
  v_dia_gracia_ok boolean;
  v_eventos integer;
  v_evento public.cuotas_pagos_eventos%rowtype;
begin
  select count(*)
  into v_activos
  from public.socios s
  where s.membresia_estado = 'activa';

  perform public._local_test_assert(v_activos > 0, 'deben existir socios activos');

  v_res := public.generar_cuotas_mensuales('2020-01');

  perform public._local_test_assert(v_res ->> 'periodo' = '2020-01', 'período generado');
  perform public._local_test_assert(v_res ->> 'importe_mensual' = '5200.00', 'importe congelado');
  perform public._local_test_assert(v_res ->> 'fecha_vencimiento' = '2020-01-10', 'vencimiento día 10');
  perform public._local_test_assert(v_res ->> 'fecha_gracia_hasta' = '2020-01-15', 'gracia día 15');
  perform public._local_test_assert(
    (v_res ->> 'socios_activos')::integer = v_activos,
    'socios activos informados'
  );
  perform public._local_test_assert(
    (v_res ->> 'generadas')::integer = v_activos
    and (v_res ->> 'existentes')::integer = v_activos,
    'generación inicial de una cuota por socio activo'
  );

  select
    count(*),
    min(c.importe),
    max(c.importe),
    bool_and(c.estado = 'vencida'),
    bool_and(extract(day from c.fecha_vencimiento) = 10),
    bool_and(extract(day from c.fecha_gracia_hasta) = 15)
  into
    v_cuotas,
    v_importe_min,
    v_importe_max,
    v_todas_vencidas,
    v_dia_vencimiento_ok,
    v_dia_gracia_ok
  from public.cuotas c
  where c.periodo = '2020-01';

  perform public._local_test_assert(v_cuotas = v_activos, 'una cuota por socio activo');
  perform public._local_test_assert(
    v_importe_min = 5200.00 and v_importe_max = 5200.00,
    'todas las cuotas nacen con el importe configurado'
  );
  perform public._local_test_assert(v_todas_vencidas, 'período pasado nace vencido');
  perform public._local_test_assert(v_dia_vencimiento_ok, 'vencimiento día 10 en datos');
  perform public._local_test_assert(v_dia_gracia_ok, 'gracia día 15 en datos');

  select count(*)
  into v_cuotas
  from public.cuotas c
  join public.socios s on s.id = c.socio_id
  where c.periodo = '2020-01'
    and s.membresia_estado is distinct from 'activa';
  perform public._local_test_assert(v_cuotas = 0, 'no genera para socios no activos');

  select count(*)
  into v_eventos
  from public.cuotas_pagos_eventos e
  where e.tipo_evento = 'cuota_generada'
    and e.detalle ->> 'periodo' = '2020-01';
  perform public._local_test_assert(v_eventos = v_activos, 'audita cada cuota generada');

  select * into v_evento
  from public.cuotas_pagos_eventos e
  where e.tipo_evento = 'cuota_generada'
    and e.detalle ->> 'periodo' = '2020-01'
  order by e.id
  limit 1;
  perform public._local_test_assert(
    v_evento.actor_user_id = '10000000-0000-4000-8000-000000000002'
    and v_evento.actor_tipo = 'admin'
    and v_evento.actor_user_id is not null
    and v_evento.detalle ->> 'importe' = '5200.00',
    'auditoría de generación con actor admin'
  );

  -- Regenerar el mismo período no duplica cuotas ni auditoría.
  v_res := public.generar_cuotas_mensuales('2020-01');
  perform public._local_test_assert(
    (v_res ->> 'generadas')::integer = 0
    and (v_res ->> 'existentes')::integer = v_activos,
    'regeneración idempotente'
  );
  select count(*)
  into v_eventos
  from public.cuotas_pagos_eventos e
  where e.tipo_evento = 'cuota_generada'
    and e.detalle ->> 'periodo' = '2020-01';
  perform public._local_test_assert(v_eventos = v_activos, 'regenerar no duplica auditoría');

  perform public._local_test_expect_error(
    $sql$select public.generar_cuotas_mensuales('2026-13')$sql$,
    '22023',
    'El período debe tener formato YYYY-MM'
  );

  -- Cambiar la configuración no altera cuotas ya generadas.
  v_res := public.configurar_importe_cuota(6000);
  perform public._local_test_assert(
    v_res ->> 'importe_mensual' = '6000.00',
    'nueva configuración aplicada'
  );

  select count(*), min(c.importe), max(c.importe)
  into v_cuotas, v_importe_min, v_importe_max
  from public.cuotas c
  where c.periodo = '2020-01';
  perform public._local_test_assert(
    v_cuotas = v_activos and v_importe_min = 5200.00 and v_importe_max = 5200.00,
    'el importe de cuotas existentes queda congelado'
  );

  select * into v_evento
  from public.cuotas_pagos_eventos e
  where e.tipo_evento = 'configuracion_importe_actualizada'
  order by e.id desc
  limit 1;
  perform public._local_test_assert(
    v_evento.detalle ->> 'importe_anterior' = '5200.00'
    and v_evento.detalle ->> 'importe_nuevo' = '6000.00',
    'auditoría del cambio de importe'
  );

  v_res := public.generar_cuotas_mensuales('2099-12');
  perform public._local_test_assert(
    v_res ->> 'importe_mensual' = '6000.00'
    and (v_res ->> 'generadas')::integer = v_activos,
    'período futuro usa el importe nuevo'
  );
  perform public._local_test_assert(
    v_res ->> 'fecha_vencimiento' = '2099-12-10'
    and v_res ->> 'fecha_gracia_hasta' = '2099-12-15',
    'fechas del período futuro'
  );

  select
    count(*),
    min(c.importe),
    max(c.importe),
    bool_and(c.estado = 'pendiente')
  into v_cuotas, v_importe_min, v_importe_max, v_todas_pendientes
  from public.cuotas c
  where c.periodo = '2099-12';

  perform public._local_test_assert(
    v_cuotas = v_activos
    and v_importe_min = 6000.00
    and v_importe_max = 6000.00
    and v_todas_pendientes,
    'cuotas futuras nacen pendientes con el importe nuevo'
  );

  -- La deuda (cuotas vencidas) no modifica el estado de membresía.
  select count(*)
  into v_activos
  from public.socios s
  where s.membresia_estado = 'activa';
  perform public._local_test_assert(
    v_activos > 0 and not exists (
      select 1
      from public.cuotas c
      join public.socios s on s.id = c.socio_id
      where c.periodo = '2020-01'
        and c.estado = 'vencida'
        and s.membresia_estado is distinct from 'activa'
    ),
    'cuotas vencidas no cambian membresía'
  );
end;
$$;
reset role;

\echo '== Sección 3 OK: generación, importe congelado e idempotencia =='

-- 4A. Pagos: validaciones, atomicidad, parcial, multi-cuota y saldo a favor.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', '10000000-0000-4000-8000-000000000002',
    'role', 'authenticated',
    'iat', floor(extract(epoch from now()))::bigint,
    'amr', jsonb_build_array(jsonb_build_object('method', 'password')),
    'app_metadata', jsonb_build_object('role', 'admin_socios')
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_socio uuid := 'c5236501-6ed9-401e-b398-9bd73ef8e96f';
  v_socio_pendiente uuid := '644ae9f7-54c8-45e3-99c5-c624ef84a2e0';
  v_hoy date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
  v_cuota_2020 uuid;
  v_cuota_9911 uuid;
  v_cuota_9912 uuid;
  v_res jsonb;
  v_saldos jsonb;
  v_pago1 uuid;
  v_pago2 uuid;
  v_pago3 uuid;
  v_pago4 uuid;
  v_pago_json jsonb;
  v_cant integer;
  v_estado public.estado_cuota;
  v_cuota_otro uuid;
  v_evento public.cuotas_pagos_eventos%rowtype;
begin
  v_res := public.generar_cuotas_mensuales('2099-11');
  perform public._local_test_assert(
    (v_res ->> 'generadas')::integer = 2
    and (v_res ->> 'existentes')::integer = 2,
    'genera 2099-11 para los dos socios activos'
  );

  select c.id into v_cuota_2020
  from public.cuotas c
  where c.socio_id = v_socio and c.periodo = '2020-01';
  select c.id into v_cuota_9911
  from public.cuotas c
  where c.socio_id = v_socio and c.periodo = '2099-11';
  select c.id into v_cuota_9912
  from public.cuotas c
  where c.socio_id = v_socio and c.periodo = '2099-12';

  perform public._local_test_assert(
    v_cuota_2020 is not null and v_cuota_9911 is not null and v_cuota_9912 is not null,
    'cuotas de prueba disponibles'
  );

  -- Consulta inicial de saldos.
  v_saldos := public.consultar_saldos_socio(v_socio);
  perform public._local_test_assert(
    v_saldos ->> 'socio_id' = v_socio::text
    and v_saldos ->> 'fecha_referencia' = v_hoy::text,
    'consulta devuelve socio y fecha del club'
  );
  perform public._local_test_assert(
    v_saldos -> 'resumen' ->> 'total_cuotas' = '17200.00'
    and v_saldos -> 'resumen' ->> 'total_pagado' = '0.00'
    and v_saldos -> 'resumen' ->> 'saldo_pendiente' = '17200.00'
    and (v_saldos -> 'resumen' ->> 'cuotas_impagas')::integer = 3,
    'resumen inicial de saldos'
  );
  perform public._local_test_assert(
    jsonb_array_length(v_saldos -> 'cuotas') = 3
    and jsonb_array_length(v_saldos -> 'pagos') = 0
    and jsonb_array_length(v_saldos -> 'aplicaciones') = 0,
    'listados iniciales vacíos de pagos'
  );
  perform public._local_test_assert(
    v_saldos -> 'cuotas' @> '[
      {"periodo":"2020-01","importe":"5200.00","pagado":"0.00","saldo":"5200.00","estado":"vencida"},
      {"periodo":"2099-11","importe":"6000.00","pagado":"0.00","saldo":"6000.00","estado":"pendiente"},
      {"periodo":"2099-12","importe":"6000.00","pagado":"0.00","saldo":"6000.00","estado":"pendiente"}
    ]'::jsonb,
    'estados efectivos iniciales de cuotas'
  );

  -- Validaciones de entrada y atomicidad.
  perform public._local_test_expect_error(
    format(
      $sql$select public.registrar_pago(%L, 1000, %L::date, null,
        jsonb_build_array(jsonb_build_object('cuota_id', %L, 'importe', 1001)))$sql$,
      v_socio, v_hoy - 1, v_cuota_9911
    ),
    'P0001',
    'Las aplicaciones superan el importe del pago'
  );

  -- La segunda aplicación falla; la primera y el pago deben revertirse.
  perform public._local_test_expect_error(
    format(
      $sql$select public.registrar_pago(%L, 10000, %L::date, null,
        jsonb_build_array(
          jsonb_build_object('cuota_id', %L, 'importe', 2000),
          jsonb_build_object('cuota_id', %L, 'importe', 6001)
        ))$sql$,
      v_socio, v_hoy, v_cuota_2020, v_cuota_9911
    ),
    'P0001',
    'El importe aplicado supera el saldo de la cuota'
  );

  select count(*) into v_cant
  from public.pagos p
  where p.socio_id = v_socio;
  perform public._local_test_assert(v_cant = 0, 'fallo atómico no deja pago');

  select count(*) into v_cant
  from public.pago_aplicaciones a
  join public.pagos p on p.id = a.pago_id
  where p.socio_id = v_socio;
  perform public._local_test_assert(v_cant = 0, 'fallo atómico no deja aplicaciones');

  select count(*) into v_cant
  from public.cuotas_pagos_eventos e
  where e.socio_id = v_socio
    and e.tipo_evento in ('pago_registrado', 'pago_aplicado');
  perform public._local_test_assert(v_cant = 0, 'fallo atómico no deja auditoría de pago');

  select c.estado into v_estado
  from public.cuotas c
  where c.id = v_cuota_2020;
  perform public._local_test_assert(v_estado = 'vencida', 'cuota intacta tras fallo atómico');

  perform public._local_test_expect_error(
    format(
      $sql$select public.registrar_pago(%L, 1000, %L::date, null,
        jsonb_build_array(
          jsonb_build_object('cuota_id', %L, 'importe', 500),
          jsonb_build_object('cuota_id', %L, 'importe', 500)
        ))$sql$,
      v_socio, v_hoy, v_cuota_9911, v_cuota_9911
    ),
    '23505',
    'La cuota está repetida en las aplicaciones del pago'
  );

  perform public._local_test_expect_error(
    format(
      $sql$select public.registrar_pago(%L, 1000, %L::date, null, '[]'::jsonb)$sql$,
      v_socio, v_hoy + 1
    ),
    '22023',
    'La fecha de pago no puede ser futura'
  );
  perform public._local_test_expect_error(
    format(
      $sql$select public.registrar_pago(%L, 100.123, %L::date, null, '[]'::jsonb)$sql$,
      v_socio, v_hoy
    ),
    '22023',
    'El importe debe tener como máximo dos decimales'
  );
  perform public._local_test_expect_error(
    format(
      $sql$select public.registrar_pago(%L, 0, %L::date, null, '[]'::jsonb)$sql$,
      v_socio, v_hoy
    ),
    '22023',
    'El importe debe ser mayor a cero'
  );
  perform public._local_test_expect_error(
    format(
      $sql$select public.registrar_pago(%L, 100, %L::date, repeat('x', 501), '[]'::jsonb)$sql$,
      v_socio, v_hoy
    ),
    '22001',
    'Las observaciones son demasiado largas'
  );
  perform public._local_test_expect_error(
    format(
      $sql$select public.registrar_pago(%L, 100, %L::date, null, '[]'::jsonb)$sql$,
      v_socio_pendiente, v_hoy
    ),
    'P0001',
    'El socio no tiene una membresía aprobada'
  );
  perform public._local_test_expect_error(
    format(
      $sql$select public.registrar_pago('99999999-9999-4999-8999-999999999999', 100, %L::date, null, '[]'::jsonb)$sql$,
      v_hoy
    ),
    'P0002',
    'Socio no encontrado'
  );

  -- P1: pago parcial de una cuota vencida, con fecha pasada y observaciones.
  v_res := public.registrar_pago(
    v_socio,
    2000.50,
    v_hoy - 1,
    '  entrega parcial  ',
    jsonb_build_array(
      jsonb_build_object('cuota_id', v_cuota_2020, 'importe', 2000.50)
    )
  );
  v_pago1 := (v_res ->> 'id')::uuid;

  perform public._local_test_assert(
    v_res ->> 'estado' = 'activo'
    and v_res ->> 'importe' = '2000.50'
    and v_res ->> 'fecha_pago' = (v_hoy - 1)::text
    and v_res ->> 'observaciones' = 'entrega parcial'
    and v_res ->> 'registrado_por' = '10000000-0000-4000-8000-000000000002'
    and v_res ->> 'importe_aplicado' = '2000.50'
    and v_res ->> 'saldo_disponible' = '0.00',
    'respuesta de pago parcial'
  );
  perform public._local_test_assert(
    jsonb_array_length(v_res -> 'aplicaciones') = 1
    and v_res -> 'aplicaciones' -> 0 ->> 'cuota_id' = v_cuota_2020::text
    and v_res -> 'aplicaciones' -> 0 ->> 'importe' = '2000.50'
    and v_res -> 'aplicaciones' -> 0 ->> 'revertida_en' is null
    and v_res -> 'aplicaciones' -> 0 ->> 'aplicado_por' = '10000000-0000-4000-8000-000000000002',
    'aplicación del pago parcial'
  );

  select c.estado into v_estado
  from public.cuotas c
  where c.id = v_cuota_2020;
  perform public._local_test_assert(
    v_estado = 'parcial',
    'pago parcial de cuota vencida deja estado parcial'
  );

  select count(*) into v_cant
  from public.cuotas_pagos_eventos e
  where e.pago_id = v_pago1
    and e.tipo_evento = 'pago_registrado';
  perform public._local_test_assert(v_cant = 1, 'audita pago registrado P1');

  select count(*) into v_cant
  from public.cuotas_pagos_eventos e
  where e.pago_id = v_pago1
    and e.tipo_evento = 'pago_aplicado'
    and e.cuota_id = v_cuota_2020
    and e.aplicacion_id is not null
    and e.actor_user_id = '10000000-0000-4000-8000-000000000002'
    and e.actor_tipo = 'admin';
  perform public._local_test_assert(v_cant = 1, 'audita aplicación P1');

  select * into v_evento
  from public.cuotas_pagos_eventos e
  where e.tipo_evento = 'pago_aplicado'
    and e.pago_id = v_pago1
  order by e.id
  limit 1;
  perform public._local_test_assert(
    v_evento.detalle ->> 'importe_aplicado' = '2000.50'
    and v_evento.detalle ->> 'cuota_importe' = '5200.00'
    and v_evento.detalle ->> 'cuota_pagado_antes' = '0.00'
    and v_evento.detalle ->> 'cuota_pagado_despues' = '2000.50'
    and v_evento.detalle ->> 'cuota_saldo_despues' = '3199.50'
    and v_evento.detalle ->> 'cuota_estado_anterior' = 'vencida'
    and v_evento.detalle ->> 'cuota_estado_nuevo' = 'parcial'
    and v_evento.detalle ->> 'pago_importe' = '2000.50'
    and v_evento.detalle ->> 'pago_aplicado_despues' = '2000.50'
    and v_evento.detalle ->> 'pago_saldo_disponible_despues' = '0.00',
    'detalle de auditoría de aplicación P1'
  );

  v_saldos := public.consultar_saldos_socio(v_socio);
  perform public._local_test_assert(
    v_saldos -> 'resumen' ->> 'total_cuotas' = '17200.00'
    and v_saldos -> 'resumen' ->> 'total_pagado' = '2000.50'
    and v_saldos -> 'resumen' ->> 'saldo_pendiente' = '15199.50'
    and (v_saldos -> 'resumen' ->> 'cuotas_impagas')::integer = 3,
    'resumen tras P1'
  );
  perform public._local_test_assert(
    jsonb_array_length(v_saldos -> 'cuotas') = 3
    and jsonb_array_length(v_saldos -> 'pagos') = 1
    and jsonb_array_length(v_saldos -> 'aplicaciones') = 1
    and v_saldos -> 'pagos' -> 0 ->> 'id' = v_pago1::text
    and v_saldos -> 'pagos' -> 0 ->> 'importe_aplicado' = '2000.50'
    and v_saldos -> 'pagos' -> 0 ->> 'saldo_disponible' = '0.00',
    'listados tras P1'
  );
  perform public._local_test_assert(
    v_saldos -> 'cuotas' @> '[
      {"periodo":"2020-01","pagado":"2000.50","saldo":"3199.50","estado":"parcial"}
    ]'::jsonb,
    'cuota 2020-01 parcial tras P1'
  );

  -- P2: pago multi-cuota que completa 2020-01 y abona parte de 2099-11.
  v_res := public.registrar_pago(
    v_socio,
    6000,
    v_hoy,
    'cuota vencida y adelanto',
    jsonb_build_array(
      jsonb_build_object('cuota_id', v_cuota_2020, 'importe', 3199.50),
      jsonb_build_object('cuota_id', v_cuota_9911, 'importe', 2800.50)
    )
  );
  v_pago2 := (v_res ->> 'id')::uuid;

  perform public._local_test_assert(
    v_res ->> 'importe' = '6000.00'
    and v_res ->> 'importe_aplicado' = '6000.00'
    and v_res ->> 'saldo_disponible' = '0.00'
    and jsonb_array_length(v_res -> 'aplicaciones') = 2
    and (v_res -> 'aplicaciones' -> 0 ->> 'importe') = '3199.50'
    and (v_res -> 'aplicaciones' -> 1 ->> 'importe') = '2800.50',
    'respuesta de pago multi-cuota P2'
  );
  perform public._local_test_assert(
    (select c.estado from public.cuotas c where c.id = v_cuota_2020) = 'pagada'
    and (select c.estado from public.cuotas c where c.id = v_cuota_9911) = 'parcial'
    and (select c.estado from public.cuotas c where c.id = v_cuota_9912) = 'pendiente',
    'estados de cuotas tras P2'
  );

  v_saldos := public.consultar_saldos_socio(v_socio);
  perform public._local_test_assert(
    v_saldos -> 'resumen' ->> 'total_pagado' = '8000.50'
    and v_saldos -> 'resumen' ->> 'saldo_pendiente' = '9199.50'
    and (v_saldos -> 'resumen' ->> 'cuotas_impagas')::integer = 2,
    'resumen tras P2'
  );
  perform public._local_test_assert(
    v_saldos -> 'cuotas' @> '[
      {"periodo":"2020-01","pagado":"5200.00","saldo":"0.00","estado":"pagada"},
      {"periodo":"2099-11","pagado":"2800.50","saldo":"3199.50","estado":"parcial"},
      {"periodo":"2099-12","pagado":"0.00","saldo":"6000.00","estado":"pendiente"}
    ]'::jsonb,
    'detalle de cuotas tras P2'
  );

  -- P3: pago con saldo a favor y aplicación posterior en dos cuotas.
  v_res := public.registrar_pago(v_socio, 10000, v_hoy, null, '[]'::jsonb);
  v_pago3 := (v_res ->> 'id')::uuid;
  perform public._local_test_assert(
    v_res ->> 'estado' = 'activo'
    and v_res ->> 'importe_aplicado' = '0.00'
    and v_res ->> 'saldo_disponible' = '10000.00'
    and jsonb_array_length(v_res -> 'aplicaciones') = 0
    and v_res ->> 'observaciones' is null,
    'pago sin aplicaciones conserva saldo disponible'
  );

  v_res := public.aplicar_pago_a_cuotas(
    v_pago3,
    jsonb_build_array(
      jsonb_build_object('cuota_id', v_cuota_9911, 'importe', 3199.50),
      jsonb_build_object('cuota_id', v_cuota_9912, 'importe', 3000)
    )
  );
  perform public._local_test_assert(
    v_res ->> 'importe_aplicado' = '6199.50'
    and v_res ->> 'saldo_disponible' = '3800.50'
    and jsonb_array_length(v_res -> 'aplicaciones') = 2
    and (select c.estado from public.cuotas c where c.id = v_cuota_9911) = 'pagada'
    and (select c.estado from public.cuotas c where c.id = v_cuota_9912) = 'parcial',
    'aplicación posterior de P3'
  );

  v_saldos := public.consultar_saldos_socio(v_socio);
  perform public._local_test_assert(
    v_saldos -> 'resumen' ->> 'total_pagado' = '14200.00'
    and v_saldos -> 'resumen' ->> 'saldo_pendiente' = '3000.00'
    and (v_saldos -> 'resumen' ->> 'cuotas_impagas')::integer = 1
    and jsonb_array_length(v_saldos -> 'pagos') = 3
    and jsonb_array_length(v_saldos -> 'aplicaciones') = 5,
    'resumen y listados tras P3'
  );
  perform public._local_test_assert(
    v_saldos -> 'cuotas' @> '[
      {"periodo":"2020-01","pagado":"5200.00","saldo":"0.00","estado":"pagada"},
      {"periodo":"2099-11","pagado":"6000.00","saldo":"0.00","estado":"pagada"},
      {"periodo":"2099-12","pagado":"3000.00","saldo":"3000.00","estado":"parcial"}
    ]'::jsonb,
    'detalle de cuotas tras P3'
  );

  -- Validaciones de aplicación: saldo del pago, saldo de cuota, duplicados,
  -- cuota ajena, entradas vacías o malformadas y pago inexistente.
  perform public._local_test_expect_error(
    format(
      $sql$select public.aplicar_pago_a_cuotas(%L, %L::jsonb)$sql$,
      v_pago3,
      jsonb_build_array(jsonb_build_object('cuota_id', v_cuota_9912, 'importe', 4000))
    ),
    'P0001',
    'Las aplicaciones superan el saldo disponible del pago'
  );
  perform public._local_test_expect_error(
    format(
      $sql$select public.aplicar_pago_a_cuotas(%L, %L::jsonb)$sql$,
      v_pago3,
      jsonb_build_array(jsonb_build_object('cuota_id', v_cuota_2020, 'importe', 1000))
    ),
    'P0001',
    'El importe aplicado supera el saldo de la cuota'
  );
  perform public._local_test_expect_error(
    format(
      $sql$select public.aplicar_pago_a_cuotas(%L, %L::jsonb)$sql$,
      v_pago3,
      jsonb_build_array(jsonb_build_object('cuota_id', v_cuota_9911, 'importe', 100))
    ),
    '23505',
    'La cuota ya tiene una aplicación activa de este pago'
  );
  perform public._local_test_expect_error(
    format($sql$select public.aplicar_pago_a_cuotas(%L, '[]'::jsonb)$sql$, v_pago3),
    '22023',
    'Debés indicar al menos una cuota para aplicar el pago'
  );
  perform public._local_test_expect_error(
    format(
      $sql$select public.aplicar_pago_a_cuotas(%L, '{"cuota_id":"x"}'::jsonb)$sql$,
      v_pago3
    ),
    '22023',
    'Las aplicaciones de pago deben ser una lista'
  );
  perform public._local_test_expect_error(
    format(
      $sql$select public.aplicar_pago_a_cuotas(%L, '[{"cuota_id":"invalida","importe":100}]'::jsonb)$sql$,
      v_pago3
    ),
    '22023',
    'La cuota de la aplicación es inválida'
  );
  perform public._local_test_expect_error(
    format(
      $sql$select public.aplicar_pago_a_cuotas(%L, %L::jsonb)$sql$,
      v_pago3,
      jsonb_build_array(jsonb_build_object('cuota_id', v_cuota_9912, 'importe', 1.234))
    ),
    '22023',
    'El importe debe tener como máximo dos decimales'
  );

  select c.id into v_cuota_otro
  from public.cuotas c
  where c.socio_id = 'a37d2761-33ec-4bcb-9a2d-a0047e8a3c35'
    and c.periodo = '2099-12';
  perform public._local_test_assert(v_cuota_otro is not null, 'cuota de otro socio disponible');
  perform public._local_test_expect_error(
    format(
      $sql$select public.aplicar_pago_a_cuotas(%L, %L::jsonb)$sql$,
      v_pago3,
      jsonb_build_array(jsonb_build_object('cuota_id', v_cuota_otro, 'importe', 100))
    ),
    'P0001',
    'La cuota no pertenece al socio del pago'
  );
  perform public._local_test_expect_error(
    $sql$select public.aplicar_pago_a_cuotas('99999999-9999-4999-8999-999999999999', '[{"cuota_id":"c5236501-6ed9-401e-b398-9bd73ef8e96f","importe":1}]'::jsonb)$sql$,
    'P0002',
    'Pago no encontrado'
  );

  -- Los intentos fallidos no alteran P3 ni las cuotas.
  v_saldos := public.consultar_saldos_socio(v_socio);
  perform public._local_test_assert(
    v_saldos -> 'resumen' ->> 'total_pagado' = '14200.00'
    and v_saldos -> 'resumen' ->> 'saldo_pendiente' = '3000.00'
    and jsonb_array_length(v_saldos -> 'pagos') = 3
    and jsonb_array_length(v_saldos -> 'aplicaciones') = 5
    and v_saldos -> 'cuotas' @> '[
      {"periodo":"2099-11","pagado":"6000.00","saldo":"0.00","estado":"pagada"},
      {"periodo":"2099-12","pagado":"3000.00","saldo":"3000.00","estado":"parcial"}
    ]'::jsonb,
    'aplicaciones inválidas no alteran datos'
  );

  -- Persistencia directa y auditoría completa de P1, P2 y P3.
  select count(*) into v_cant from public.pagos p where p.socio_id = v_socio;
  perform public._local_test_assert(v_cant = 3, 'tres pagos persistidos');

  select count(*) into v_cant from public.pago_aplicaciones a
  join public.pagos p on p.id = a.pago_id
  where p.socio_id = v_socio;
  perform public._local_test_assert(v_cant = 5, 'cinco aplicaciones persistidas');

  select count(*) into v_cant
  from public.cuotas_pagos_eventos e
  where e.socio_id = v_socio and e.tipo_evento = 'pago_registrado';
  perform public._local_test_assert(v_cant = 3, 'tres eventos pago_registrado');

  select count(*) into v_cant
  from public.cuotas_pagos_eventos e
  where e.socio_id = v_socio and e.tipo_evento = 'pago_aplicado';
  perform public._local_test_assert(v_cant = 5, 'cinco eventos pago_aplicado');

  select jsonb_agg(
    jsonb_build_object(
      'id', p.id,
      'importe', p.importe::text,
      'observaciones', p.observaciones,
      'registrado_por', p.registrado_por
    )
    order by p.creado_en, p.id
  )
  into v_pago_json
  from public.pagos p
  where p.id = v_pago1;

  perform public._local_test_assert(
    v_pago_json -> 0 ->> 'importe' = '2000.50'
    and v_pago_json -> 0 ->> 'observaciones' = 'entrega parcial'
    and v_pago_json -> 0 ->> 'registrado_por' = '10000000-0000-4000-8000-000000000002',
    'datos originales del pago se conservan'
  );
exception
  when others then
    raise;
end;
$$;
reset role;

\echo '== Sección 4A OK: pagos, aplicaciones, atomicidad y saldos =='

-- 4B. Anulaciones como admin_socios: reversión atómica, historia y auditoría.
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', '10000000-0000-4000-8000-000000000002',
    'role', 'authenticated',
    'iat', floor(extract(epoch from now()))::bigint,
    'amr', jsonb_build_array(jsonb_build_object('method', 'password')),
    'app_metadata', jsonb_build_object('role', 'admin_socios')
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_socio uuid := 'c5236501-6ed9-401e-b398-9bd73ef8e96f';
  v_hoy date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
  v_cuota_2020 uuid;
  v_cuota_9911 uuid;
  v_cuota_9912 uuid;
  v_pago1 uuid;
  v_pago2 uuid;
  v_pago3 uuid;
  v_res jsonb;
  v_saldos jsonb;
  v_cant integer;
  v_pago public.pagos%rowtype;
  v_evento public.cuotas_pagos_eventos%rowtype;
begin
  select c.id into v_cuota_2020
  from public.cuotas c
  where c.socio_id = v_socio and c.periodo = '2020-01';
  select c.id into v_cuota_9911
  from public.cuotas c
  where c.socio_id = v_socio and c.periodo = '2099-11';
  select c.id into v_cuota_9912
  from public.cuotas c
  where c.socio_id = v_socio and c.periodo = '2099-12';
  select p.id into v_pago1
  from public.pagos p
  where p.socio_id = v_socio and p.observaciones = 'entrega parcial';
  select p.id into v_pago2
  from public.pagos p
  where p.socio_id = v_socio and p.observaciones = 'cuota vencida y adelanto';
  select p.id into v_pago3
  from public.pagos p
  where p.socio_id = v_socio and p.importe = 10000.00;

  perform public._local_test_assert(
    v_pago1 is not null and v_pago2 is not null and v_pago3 is not null,
    'pagos de prueba disponibles para anulación'
  );

  -- Errores de anulación no deben modificar pagos activos.
  perform public._local_test_expect_error(
    format($sql$select public.anular_pago(%L, '   ')$sql$, v_pago3),
    'P0001',
    'El motivo de anulación es obligatorio'
  );
  perform public._local_test_expect_error(
    format($sql$select public.anular_pago(%L, %L)$sql$, v_pago3, repeat('x', 301)),
    '22001',
    'El motivo de anulación es demasiado largo'
  );
  perform public._local_test_expect_error(
    $sql$select public.anular_pago('99999999-9999-4999-8999-999999999999', 'motivo')$sql$,
    'P0002',
    'Pago no encontrado'
  );

  select * into v_pago from public.pagos where id = v_pago3;
  perform public._local_test_assert(
    v_pago.anulado_en is null and v_pago.importe = 10000.00,
    'intentos fallidos no anulan P3'
  );

  -- Anulación válida de P2 con dos aplicaciones activas.
  v_res := public.anular_pago(v_pago2, '  cargo mal imputado  ');
  perform public._local_test_assert(
    v_res ->> 'id' = v_pago2::text
    and v_res ->> 'estado' = 'anulado'
    and v_res ->> 'importe' = '6000.00'
    and v_res ->> 'observaciones' = 'cuota vencida y adelanto'
    and v_res ->> 'registrado_por' = '10000000-0000-4000-8000-000000000002'
    and v_res ->> 'importe_aplicado' = '0.00'
    and v_res ->> 'saldo_disponible' = '0.00'
    and v_res ->> 'anulado_por' = '10000000-0000-4000-8000-000000000002'
    and v_res ->> 'motivo_anulacion' = 'cargo mal imputado'
    and v_res ->> 'anulado_en' is not null,
    'respuesta de anulación de P2'
  );
  perform public._local_test_assert(
    jsonb_array_length(v_res -> 'aplicaciones') = 2
    and v_res -> 'aplicaciones' -> 0 ->> 'revertida_en' is not null
    and v_res -> 'aplicaciones' -> 1 ->> 'revertida_en' is not null
    and v_res -> 'aplicaciones' -> 0 ->> 'revertida_por' = '10000000-0000-4000-8000-000000000002'
    and v_res -> 'aplicaciones' -> 1 ->> 'motivo_reversion' = 'cargo mal imputado',
    'aplicaciones de P2 conservadas y marcadas como revertidas'
  );

  select * into v_pago from public.pagos where id = v_pago2;
  perform public._local_test_assert(
    v_pago.importe = 6000.00
    and v_pago.fecha_pago = v_hoy
    and v_pago.observaciones = 'cuota vencida y adelanto'
    and v_pago.registrado_por = '10000000-0000-4000-8000-000000000002'
    and v_pago.anulado_en is not null
    and v_pago.anulado_por = '10000000-0000-4000-8000-000000000002'
    and v_pago.motivo_anulacion = 'cargo mal imputado',
    'fila original del pago P2 se conserva con datos de anulación'
  );

  select count(*) into v_cant
  from public.pago_aplicaciones a
  where a.pago_id = v_pago2;
  perform public._local_test_assert(v_cant = 2, 'no se eliminan aplicaciones de P2');

  select count(*) into v_cant
  from public.pago_aplicaciones a
  where a.pago_id = v_pago2
    and a.revertida_en is not null
    and a.revertida_por = '10000000-0000-4000-8000-000000000002'
    and a.motivo_reversion = 'cargo mal imputado';
  perform public._local_test_assert(v_cant = 2, 'todas las aplicaciones de P2 revertidas');

  perform public._local_test_assert(
    (select c.estado from public.cuotas c where c.id = v_cuota_2020) = 'parcial'
    and (select c.estado from public.cuotas c where c.id = v_cuota_9911) = 'parcial'
    and (select c.estado from public.cuotas c where c.id = v_cuota_9912) = 'parcial',
    'estados de cuotas tras anular P2'
  );

  v_saldos := public.consultar_saldos_socio(v_socio);
  perform public._local_test_assert(
    v_saldos -> 'resumen' ->> 'total_pagado' = '8200.00'
    and v_saldos -> 'resumen' ->> 'saldo_pendiente' = '9000.00'
    and (v_saldos -> 'resumen' ->> 'cuotas_impagas')::integer = 3
    and jsonb_array_length(v_saldos -> 'pagos') = 3
    and jsonb_array_length(v_saldos -> 'aplicaciones') = 5,
    'resumen tras anular P2'
  );
  perform public._local_test_assert(
    v_saldos -> 'cuotas' @> '[
      {"periodo":"2020-01","pagado":"2000.50","saldo":"3199.50","estado":"parcial"},
      {"periodo":"2099-11","pagado":"3199.50","saldo":"2800.50","estado":"parcial"},
      {"periodo":"2099-12","pagado":"3000.00","saldo":"3000.00","estado":"parcial"}
    ]'::jsonb,
    'detalle de cuotas tras anular P2'
  );
  perform public._local_test_assert(
    v_saldos -> 'pagos' @> ('[{"id":"' || v_pago2::text || '","estado":"anulado","importe_aplicado":"0.00"}]')::jsonb
    and v_saldos -> 'aplicaciones' @> ('[{"pago_id":"' || v_pago2::text || '","motivo_reversion":"cargo mal imputado"}]')::jsonb,
    'consulta de saldos expone historia de anulación'
  );

  -- Auditoría: se preservan eventos previos y se agregan anulación/reversiones.
  select count(*) into v_cant
  from public.cuotas_pagos_eventos e
  where e.pago_id = v_pago2 and e.tipo_evento = 'pago_registrado';
  perform public._local_test_assert(v_cant = 1, 'evento pago_registrado de P2 se conserva');

  select count(*) into v_cant
  from public.cuotas_pagos_eventos e
  where e.pago_id = v_pago2 and e.tipo_evento = 'pago_aplicado';
  perform public._local_test_assert(v_cant = 2, 'eventos pago_aplicado de P2 se conservan');

  select count(*) into v_cant
  from public.cuotas_pagos_eventos e
  where e.pago_id = v_pago2 and e.tipo_evento = 'pago_anulado';
  perform public._local_test_assert(v_cant = 1, 'un evento pago_anulado para P2');

  select * into v_evento
  from public.cuotas_pagos_eventos e
  where e.pago_id = v_pago2 and e.tipo_evento = 'pago_anulado'
  order by e.id
  limit 1;
  perform public._local_test_assert(
    v_evento.socio_id = v_socio
    and v_evento.actor_user_id = '10000000-0000-4000-8000-000000000002'
    and v_evento.actor_tipo = 'admin'
    and v_evento.motivo = 'cargo mal imputado'
    and v_evento.detalle ->> 'importe' = '6000.00'
    and v_evento.detalle ->> 'importe_revertido' = '6000.00'
    and (v_evento.detalle ->> 'aplicaciones_revertidas')::integer = 2,
    'detalle de auditoría pago_anulado'
  );

  select count(*) into v_cant
  from public.cuotas_pagos_eventos e
  where e.pago_id = v_pago2
    and e.tipo_evento = 'aplicacion_revertida'
    and e.cuota_id is not null
    and e.aplicacion_id is not null
    and e.actor_user_id = '10000000-0000-4000-8000-000000000002'
    and e.actor_tipo = 'admin'
    and e.motivo = 'cargo mal imputado'
    and e.detalle ->> 'motivo' = 'cargo mal imputado';
  perform public._local_test_assert(v_cant = 2, 'dos eventos aplicacion_revertida');

  select * into v_evento
  from public.cuotas_pagos_eventos e
  where e.pago_id = v_pago2
    and e.tipo_evento = 'aplicacion_revertida'
    and e.cuota_id = v_cuota_2020
  order by e.id
  limit 1;
  perform public._local_test_assert(
    v_evento.detalle ->> 'importe_revertido' = '3199.50'
    and v_evento.detalle ->> 'cuota_pagado_antes' = '5200.00'
    and v_evento.detalle ->> 'cuota_pagado_despues' = '2000.50'
    and v_evento.detalle ->> 'cuota_saldo_despues' = '3199.50'
    and v_evento.detalle ->> 'cuota_estado_anterior' = 'pagada'
    and v_evento.detalle ->> 'cuota_estado_nuevo' = 'parcial',
    'detalle de reversión sobre 2020-01'
  );

  -- Operaciones prohibidas sobre pago anulado.
  perform public._local_test_expect_error(
    format($sql$select public.anular_pago(%L, 'otra vez')$sql$, v_pago2),
    'P0001',
    'El pago ya está anulado'
  );
  perform public._local_test_expect_error(
    format(
      $sql$select public.aplicar_pago_a_cuotas(%L, %L::jsonb)$sql$,
      v_pago2,
      jsonb_build_array(jsonb_build_object('cuota_id', v_cuota_9912, 'importe', 100))
    ),
    'P0001',
    'El pago está anulado y no puede aplicarse'
  );

  -- P3 sigue activo y con su saldo disponible intacto.
  v_saldos := public.consultar_saldos_socio(v_socio);
  perform public._local_test_assert(
    v_saldos -> 'pagos' @> ('[{"id":"' || v_pago3::text || '","estado":"activo","importe_aplicado":"6199.50","saldo_disponible":"3800.50"}]')::jsonb,
    'P3 intacto tras errores de anulación'
  );
exception
  when others then
    raise;
end;
$$;
reset role;

\echo '== Sección 4B OK: anulaciones, reversión, historia y auditoría =='

-- 4C. admin_general, vencimiento materializado, RPC de pagos y triggers de
-- inmutabilidad. Primero se simula una cuota vencida que quedó pendiente.
reset role;

update public.cuotas c
set
  estado = 'pendiente',
  actualizada_en = clock_timestamp()
from public.socios s
where s.id = c.socio_id
  and s.id = 'a37d2761-33ec-4bcb-9a2d-a0047e8a3c35'
  and c.periodo = '2020-01';

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', '10000000-0000-4000-8000-000000000001',
    'role', 'authenticated',
    'iat', floor(extract(epoch from now()))::bigint,
    'amr', jsonb_build_array(jsonb_build_object('method', 'password')),
    'app_metadata', jsonb_build_object('role', 'admin_general')
  )::text,
  true
);
set local role authenticated;

do $$
declare
  v_socio uuid := 'c5236501-6ed9-401e-b398-9bd73ef8e96f';
  v_socio_legacy uuid := 'a37d2761-33ec-4bcb-9a2d-a0047e8a3c35';
  v_hoy date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
  v_cuota_legacy uuid;
  v_cuota_2020 uuid;
  v_cuota_9911 uuid;
  v_cuota_9912 uuid;
  v_pago1 uuid;
  v_pago2 uuid;
  v_pago3 uuid;
  v_pago4 uuid;
  v_res jsonb;
  v_saldos jsonb;
  v_cant integer;
  v_estado public.estado_cuota;
  v_evento public.cuotas_pagos_eventos%rowtype;
begin
  select c.id into v_cuota_legacy
  from public.cuotas c
  where c.socio_id = v_socio_legacy and c.periodo = '2020-01';
  select c.id into v_cuota_2020
  from public.cuotas c
  where c.socio_id = v_socio and c.periodo = '2020-01';
  select c.id into v_cuota_9911
  from public.cuotas c
  where c.socio_id = v_socio and c.periodo = '2099-11';
  select c.id into v_cuota_9912
  from public.cuotas c
  where c.socio_id = v_socio and c.periodo = '2099-12';
  select p.id into v_pago1
  from public.pagos p
  where p.socio_id = v_socio and p.observaciones = 'entrega parcial';
  select p.id into v_pago2
  from public.pagos p
  where p.socio_id = v_socio and p.observaciones = 'cuota vencida y adelanto';
  select p.id into v_pago3
  from public.pagos p
  where p.socio_id = v_socio and p.importe = 10000.00;

  select c.estado into v_estado
  from public.cuotas c
  where c.id = v_cuota_legacy;
  perform public._local_test_assert(v_estado = 'pendiente', 'cuota legacy preparada pendiente');

  -- Materialización de vencidas.
  v_res := public.actualizar_cuotas_vencidas();
  perform public._local_test_assert(
    v_res ->> 'fecha_referencia' = v_hoy::text
    and (v_res ->> 'actualizadas')::integer = 1,
    'actualizar_cuotas_vencidas materializa una cuota'
  );

  select c.estado into v_estado
  from public.cuotas c
  where c.id = v_cuota_legacy;
  perform public._local_test_assert(v_estado = 'vencida', 'cuota legacy pasa a vencida');

  select count(*) into v_cant
  from public.cuotas_pagos_eventos e
  where e.tipo_evento = 'cuota_vencida'
    and e.cuota_id = v_cuota_legacy;
  perform public._local_test_assert(v_cant = 1, 'audita vencimiento materializado');

  select * into v_evento
  from public.cuotas_pagos_eventos e
  where e.tipo_evento = 'cuota_vencida'
    and e.cuota_id = v_cuota_legacy
  order by e.id
  limit 1;
  perform public._local_test_assert(
    v_evento.socio_id = v_socio_legacy
    and v_evento.actor_user_id is null
    and v_evento.actor_tipo = 'sistema'
    and v_evento.motivo is null
    and v_evento.detalle ->> 'periodo' = '2020-01'
    and v_evento.detalle ->> 'importe' = '5200.00'
    and v_evento.detalle ->> 'estado_anterior' = 'pendiente'
    and v_evento.detalle ->> 'estado_nuevo' = 'vencida'
    and v_evento.detalle ->> 'fecha_referencia' = v_hoy::text,
    'detalle de auditoría de vencimiento'
  );

  v_res := public.actualizar_cuotas_vencidas();
  perform public._local_test_assert(
    (v_res ->> 'actualizadas')::integer = 0,
    'segunda materialización no actualiza nada'
  );
  select count(*) into v_cant
  from public.cuotas_pagos_eventos e
  where e.tipo_evento = 'cuota_vencida';
  perform public._local_test_assert(v_cant = 1, 'no duplica auditoría de vencimiento');

  perform public._local_test_expect_error(
    $sql$select public.consultar_saldos_socio('99999999-9999-4999-8999-999999999999')$sql$,
    'P0002',
    'Socio no encontrado'
  );

  -- admin_general anula P1: la cuota vencida vuelve a vencida.
  v_res := public.anular_pago(v_pago1, 'acreditacion erronea');
  perform public._local_test_assert(
    v_res ->> 'estado' = 'anulado'
    and v_res ->> 'anulado_por' = '10000000-0000-4000-8000-000000000001'
    and v_res ->> 'motivo_anulacion' = 'acreditacion erronea'
    and v_res ->> 'importe_aplicado' = '0.00'
    and jsonb_array_length(v_res -> 'aplicaciones') = 1
    and v_res -> 'aplicaciones' -> 0 ->> 'revertida_en' is not null,
    'admin_general anula P1 con reversión'
  );

  select c.estado into v_estado
  from public.cuotas c
  where c.id = v_cuota_2020;
  perform public._local_test_assert(
    v_estado = 'vencida',
    'cuota 2020-01 vuelve a vencida al anular P1'
  );

  select count(*) into v_cant
  from public.cuotas_pagos_eventos e
  where e.pago_id = v_pago1
    and e.tipo_evento = 'pago_anulado'
    and e.actor_user_id = '10000000-0000-4000-8000-000000000001'
    and e.actor_tipo = 'admin'
    and e.motivo = 'acreditacion erronea'
    and e.detalle ->> 'importe_revertido' = '2000.50'
    and (e.detalle ->> 'aplicaciones_revertidas')::integer = 1;
  perform public._local_test_assert(v_cant = 1, 'auditoría de anulación P1 por admin_general');

  select count(*) into v_cant
  from public.cuotas_pagos_eventos e
  where e.pago_id = v_pago1
    and e.tipo_evento = 'aplicacion_revertida'
    and e.cuota_id = v_cuota_2020
    and e.actor_user_id = '10000000-0000-4000-8000-000000000001'
    and e.detalle ->> 'importe_revertido' = '2000.50'
    and e.detalle ->> 'cuota_pagado_antes' = '2000.50'
    and e.detalle ->> 'cuota_pagado_despues' = '0.00'
    and e.detalle ->> 'cuota_saldo_despues' = '5200.00'
    and e.detalle ->> 'cuota_estado_anterior' = 'parcial'
    and e.detalle ->> 'cuota_estado_nuevo' = 'vencida';
  perform public._local_test_assert(v_cant = 1, 'auditoría de reversión P1 con estado vencida');

  select count(*) into v_cant
  from public.pago_aplicaciones a
  where a.pago_id = v_pago1;
  perform public._local_test_assert(v_cant = 1, 'aplicación de P1 se conserva tras anular');

  v_saldos := public.consultar_saldos_socio(v_socio);
  perform public._local_test_assert(
    v_saldos -> 'resumen' ->> 'total_pagado' = '6199.50'
    and v_saldos -> 'resumen' ->> 'saldo_pendiente' = '11000.50'
    and (v_saldos -> 'resumen' ->> 'cuotas_impagas')::integer = 3
    and jsonb_array_length(v_saldos -> 'pagos') = 3
    and jsonb_array_length(v_saldos -> 'aplicaciones') = 5,
    'resumen tras anular P1'
  );
  perform public._local_test_assert(
    v_saldos -> 'cuotas' @> '[
      {"periodo":"2020-01","pagado":"0.00","saldo":"5200.00","estado":"vencida"},
      {"periodo":"2099-11","pagado":"3199.50","saldo":"2800.50","estado":"parcial"},
      {"periodo":"2099-12","pagado":"3000.00","saldo":"3000.00","estado":"parcial"}
    ]'::jsonb,
    'cuotas tras anular P1'
  );

  -- admin_general registra y aplica un pago nuevo.
  v_res := public.registrar_pago(
    v_socio,
    5000,
    v_hoy,
    'cobro en sede',
    jsonb_build_array(
      jsonb_build_object('cuota_id', v_cuota_2020, 'importe', 1500),
      jsonb_build_object('cuota_id', v_cuota_9912, 'importe', 3000)
    )
  );
  v_pago4 := (v_res ->> 'id')::uuid;
  perform public._local_test_assert(
    v_res ->> 'registrado_por' = '10000000-0000-4000-8000-000000000001'
    and v_res ->> 'importe_aplicado' = '4500.00'
    and v_res ->> 'saldo_disponible' = '500.00'
    and jsonb_array_length(v_res -> 'aplicaciones') = 2,
    'admin_general registra P4'
  );
  perform public._local_test_assert(
    (select c.estado from public.cuotas c where c.id = v_cuota_2020) = 'parcial'
    and (select c.estado from public.cuotas c where c.id = v_cuota_9912) = 'pagada',
    'estados tras P4'
  );

  v_res := public.aplicar_pago_a_cuotas(
    v_pago4,
    jsonb_build_array(
      jsonb_build_object('cuota_id', v_cuota_9911, 'importe', 500)
    )
  );
  perform public._local_test_assert(
    v_res ->> 'importe_aplicado' = '5000.00'
    and v_res ->> 'saldo_disponible' = '0.00'
    and jsonb_array_length(v_res -> 'aplicaciones') = 3,
    'admin_general aplica saldo restante de P4'
  );

  select count(*) into v_cant
  from public.cuotas_pagos_eventos e
  where e.pago_id = v_pago4
    and e.tipo_evento = 'pago_registrado'
    and e.actor_user_id = '10000000-0000-4000-8000-000000000001'
    and e.actor_tipo = 'admin';
  perform public._local_test_assert(v_cant = 1, 'auditoría P4 registrado por admin_general');

  select count(*) into v_cant
  from public.cuotas_pagos_eventos e
  where e.pago_id = v_pago4
    and e.tipo_evento = 'pago_aplicado'
    and e.actor_user_id = '10000000-0000-4000-8000-000000000001'
    and e.actor_tipo = 'admin';
  perform public._local_test_assert(v_cant = 3, 'auditoría de tres aplicaciones de P4');

  v_saldos := public.consultar_saldos_socio(v_socio);
  perform public._local_test_assert(
    v_saldos -> 'resumen' ->> 'total_cuotas' = '17200.00'
    and v_saldos -> 'resumen' ->> 'total_pagado' = '11199.50'
    and v_saldos -> 'resumen' ->> 'saldo_pendiente' = '6000.50'
    and (v_saldos -> 'resumen' ->> 'cuotas_impagas')::integer = 2
    and jsonb_array_length(v_saldos -> 'pagos') = 4
    and jsonb_array_length(v_saldos -> 'aplicaciones') = 8,
    'resumen final tras P4'
  );
  perform public._local_test_assert(
    v_saldos -> 'cuotas' @> '[
      {"periodo":"2020-01","pagado":"1500.00","saldo":"3700.00","estado":"parcial"},
      {"periodo":"2099-11","pagado":"3699.50","saldo":"2300.50","estado":"parcial"},
      {"periodo":"2099-12","pagado":"6000.00","saldo":"0.00","estado":"pagada"}
    ]'::jsonb,
    'cuotas finales tras P4'
  );
  perform public._local_test_assert(
    v_saldos -> 'pagos' @> ('[{"id":"' || v_pago3::text || '","estado":"activo","importe_aplicado":"6199.50","saldo_disponible":"3800.50"}]')::jsonb
    and v_saldos -> 'aplicaciones' @> ('[{"pago_id":"' || v_pago1::text || '","motivo_reversion":"acreditacion erronea"}]')::jsonb
    and v_saldos -> 'aplicaciones' @> ('[{"pago_id":"' || v_pago2::text || '","motivo_reversion":"cargo mal imputado"}]')::jsonb,
    'historial reconstruible en consulta final'
  );

  select count(*) into v_cant
  from public.cuotas_pagos_eventos e
  where e.tipo_evento = 'pago_registrado';
  perform public._local_test_assert(v_cant = 4, 'total de eventos pago_registrado');
  select count(*) into v_cant
  from public.cuotas_pagos_eventos e
  where e.tipo_evento = 'pago_aplicado';
  perform public._local_test_assert(v_cant = 8, 'total de eventos pago_aplicado');
  select count(*) into v_cant
  from public.cuotas_pagos_eventos e
  where e.tipo_evento = 'pago_anulado';
  perform public._local_test_assert(v_cant = 2, 'total de eventos pago_anulado');
  select count(*) into v_cant
  from public.cuotas_pagos_eventos e
  where e.tipo_evento = 'aplicacion_revertida';
  perform public._local_test_assert(v_cant = 3, 'total de eventos aplicacion_revertida');
exception
  when others then
    raise;
end;
$$;
reset role;

-- Inmutabilidad de datos base e historial (incluso como owner de la base).
do $$
declare
  v_cuota uuid;
  v_pago uuid;
  v_pago_anulado uuid;
  v_aplicacion bigint;
  v_aplicacion_revertida bigint;
  v_evento bigint;
begin
  select c.id into v_cuota
  from public.cuotas c
  join public.socios s on s.id = c.socio_id
  where s.id = 'c5236501-6ed9-401e-b398-9bd73ef8e96f'
    and c.periodo = '2099-11';
  select p.id into v_pago
  from public.pagos p
  where p.socio_id = 'c5236501-6ed9-401e-b398-9bd73ef8e96f'
    and p.importe = 10000.00;
  select p.id into v_pago_anulado
  from public.pagos p
  where p.socio_id = 'c5236501-6ed9-401e-b398-9bd73ef8e96f'
    and p.observaciones = 'cuota vencida y adelanto';
  select a.id into v_aplicacion
  from public.pago_aplicaciones a
  where a.pago_id = v_pago and a.revertida_en is null
  order by a.id
  limit 1;
  select a.id into v_aplicacion_revertida
  from public.pago_aplicaciones a
  where a.pago_id = v_pago_anulado
  order by a.id
  limit 1;
  select e.id into v_evento
  from public.cuotas_pagos_eventos e
  order by e.id
  limit 1;

  perform public._local_test_expect_error(
    format($sql$update public.cuotas set importe = importe + 1 where id = %L$sql$, v_cuota),
    '42501', 'Los datos base de la cuota son inmutables'
  );
  perform public._local_test_expect_error(
    format($sql$delete from public.cuotas where id = %L$sql$, v_cuota),
    '42501', 'No se permite eliminar cuotas'
  );
  perform public._local_test_expect_error(
    format($sql$update public.pagos set importe = importe + 1 where id = %L$sql$, v_pago),
    '42501', 'Los datos del pago son inmutables'
  );
  perform public._local_test_expect_error(
    format($sql$delete from public.pagos where id = %L$sql$, v_pago),
    '42501', 'No se permite eliminar pagos'
  );
  perform public._local_test_expect_error(
    format($sql$update public.pagos set motivo_anulacion = 'otro' where id = %L$sql$, v_pago_anulado),
    '42501', 'El pago ya está anulado'
  );
  perform public._local_test_expect_error(
    format($sql$update public.pago_aplicaciones set importe = importe + 1 where id = %L$sql$, v_aplicacion),
    '42501', 'Los datos de la aplicación del pago son inmutables'
  );
  perform public._local_test_expect_error(
    format($sql$delete from public.pago_aplicaciones where id = %L$sql$, v_aplicacion),
    '42501', 'No se permite eliminar aplicaciones de pagos'
  );
  perform public._local_test_expect_error(
    format($sql$update public.pago_aplicaciones set motivo_reversion = 'otro' where id = %L$sql$, v_aplicacion_revertida),
    '42501', 'La aplicación del pago ya fue revertida'
  );
  perform public._local_test_expect_error(
    format($sql$update public.cuotas_pagos_eventos set motivo = 'alterado' where id = %L$sql$, v_evento),
    '42501', 'El historial de cuotas y pagos es inmutable'
  );
  perform public._local_test_expect_error(
    format($sql$delete from public.cuotas_pagos_eventos where id = %L$sql$, v_evento),
    '42501', 'El historial de cuotas y pagos es inmutable'
  );
  perform public._local_test_expect_error(
    $sql$delete from public.cuotas_configuracion where id = 1$sql$,
    '42501', 'No se permite eliminar la configuración de cuotas'
  );
end;
$$;

\echo '== Sección 4C OK: admin_general, vencimientos e inmutabilidad =='

rollback;
