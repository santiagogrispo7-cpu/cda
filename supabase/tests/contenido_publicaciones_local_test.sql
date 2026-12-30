-- Pruebas SQL locales de la migración M (contenido institucional).
-- Ejecutar en una base aislada con las migraciones A–M aplicadas:
--   docker exec cda-pg-test psql -U postgres -d cda_contenido_test \
--     -v ON_ERROR_STOP=1 -f /tmp/contenido_publicaciones_local_test.sql
-- Todo ocurre dentro de una transacción que termina en ROLLBACK.

\set ON_ERROR_STOP on
\echo '== Inicio pruebas locales contenido =='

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

grant execute on function public._local_test_assert(boolean, text) to anon, authenticated;
grant execute on function public._local_test_expect_error(text, text, text) to anon, authenticated;

-- 1. Estructura: enums, columnas, proyección pública, índices, restricciones,
-- RLS, vista y privilegios mínimos.
do $$
declare
  v_tipos text[];
  v_estados text[];
  v_acciones text[];
  v_cols text;
  v_view_cols text;
  v_count integer;
  v_opts text[];
begin
  select enum_range(null::public.tipo_contenido)::text[] into v_tipos;
  select enum_range(null::public.estado_contenido)::text[] into v_estados;
  select enum_range(null::public.accion_contenido)::text[] into v_acciones;

  perform public._local_test_assert(
    v_tipos = array['noticia', 'evento', 'fiesta', 'novedad', 'publicidad'],
    'enum tipo_contenido inesperado'
  );
  perform public._local_test_assert(
    v_estados = array['borrador', 'publicado'],
    'enum estado_contenido inesperado'
  );
  perform public._local_test_assert(
    v_acciones = array['creado', 'editado', 'publicado', 'despublicado'],
    'enum accion_contenido inesperado'
  );

  select string_agg(column_name, ',' order by ordinal_position)
  into v_cols
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'contenido_publicaciones';

  perform public._local_test_assert(
    v_cols = 'id,tipo,titulo,resumen,cuerpo,estado,publicado_en,publicado_hasta,'
      || 'fecha_evento,hora_evento,lugar,enlace_externo,creado_por,creado_en,'
      || 'actualizado_por,actualizado_en',
    'columnas de contenido_publicaciones inesperadas: ' || coalesce(v_cols, '(null)')
  );

  select string_agg(column_name, ',' order by ordinal_position)
  into v_view_cols
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'contenido_publico';

  perform public._local_test_assert(
    v_view_cols = 'id,tipo,titulo,resumen,cuerpo,publicado_en,fecha_evento,'
      || 'hora_evento,lugar,enlace_externo',
    'proyección de contenido_publico inesperada: ' || coalesce(v_view_cols, '(null)')
  );

  select count(*)
  into v_count
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relname in ('contenido_publicaciones', 'contenido_eventos')
    and c.relrowsecurity = true;

  perform public._local_test_assert(v_count = 2, 'RLS debe estar habilitada en tablas de contenido');

  select c.reloptions
  into v_opts
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relname = 'contenido_publico'
    and c.relkind = 'v';

  perform public._local_test_assert(
    coalesce('security_invoker=true' = any (v_opts), false),
    'contenido_publico debe ser security_invoker'
  );

  select count(*)
  into v_count
  from pg_indexes
  where schemaname = 'public'
    and indexname in (
      'contenido_publicaciones_tipo_estado_publicado_idx',
      'contenido_publicaciones_publicacion_vigencia_idx',
      'contenido_publicaciones_tipo_fecha_evento_idx',
      'contenido_publicaciones_creado_por_idx',
      'contenido_publicaciones_actualizado_por_idx',
      'contenido_eventos_publicacion_idx',
      'contenido_eventos_actor_idx'
    );

  perform public._local_test_assert(v_count = 7, 'faltan índices de contenido');

  select count(*)
  into v_count
  from pg_constraint
  where conrelid = 'public.contenido_publicaciones'::regclass
    and conname in (
      'contenido_publicaciones_titulo_check',
      'contenido_publicaciones_resumen_check',
      'contenido_publicaciones_cuerpo_check',
      'contenido_publicaciones_lugar_check',
      'contenido_publicaciones_enlace_externo_check',
      'contenido_publicaciones_tipo_campos_check',
      'contenido_publicaciones_publicacion_check'
    );

  perform public._local_test_assert(v_count = 7, 'faltan restricciones de contenido_publicaciones');

  perform public._local_test_assert(
    exists (
      select 1
      from pg_constraint
      where conrelid = 'public.contenido_eventos'::regclass
        and conname = 'contenido_eventos_detalle_objeto_check'
    ),
    'falta restricción de detalle de auditoría'
  );

  -- Privilegios mínimos por rol.
  perform public._local_test_assert(
    has_table_privilege('anon', 'public.contenido_publico', 'SELECT'),
    'anon debe poder leer la vista pública'
  );
  perform public._local_test_assert(
    has_column_privilege('anon', 'public.contenido_publicaciones', 'titulo', 'SELECT'),
    'anon debe leer columnas públicas de la tabla base'
  );
  perform public._local_test_assert(
    not has_column_privilege('anon', 'public.contenido_publicaciones', 'creado_por', 'SELECT')
    and not has_column_privilege('anon', 'public.contenido_publicaciones', 'actualizado_por', 'SELECT')
    and not has_column_privilege('anon', 'public.contenido_publicaciones', 'creado_en', 'SELECT')
    and not has_column_privilege('anon', 'public.contenido_publicaciones', 'actualizado_en', 'SELECT'),
    'anon no debe acceder a columnas administrativas'
  );
  perform public._local_test_assert(
    not has_table_privilege('anon', 'public.contenido_publicaciones', 'INSERT')
    and not has_table_privilege('anon', 'public.contenido_publicaciones', 'UPDATE')
    and not has_table_privilege('anon', 'public.contenido_publicaciones', 'DELETE'),
    'anon no debe escribir publicaciones'
  );
  perform public._local_test_assert(
    not has_table_privilege('anon', 'public.contenido_eventos', 'SELECT'),
    'anon no debe leer auditoría'
  );

  perform public._local_test_assert(
    has_table_privilege('authenticated', 'public.contenido_publicaciones', 'SELECT')
    and has_table_privilege('authenticated', 'public.contenido_publicaciones', 'INSERT')
    and has_table_privilege('authenticated', 'public.contenido_publicaciones', 'UPDATE')
    and not has_table_privilege('authenticated', 'public.contenido_publicaciones', 'DELETE'),
    'privilegios de authenticated sobre publicaciones inesperados'
  );
  perform public._local_test_assert(
    has_table_privilege('authenticated', 'public.contenido_eventos', 'SELECT')
    and not has_table_privilege('authenticated', 'public.contenido_eventos', 'INSERT')
    and not has_table_privilege('authenticated', 'public.contenido_eventos', 'UPDATE')
    and not has_table_privilege('authenticated', 'public.contenido_eventos', 'DELETE'),
    'auditoría debe ser solo lectura para authenticated'
  );
  perform public._local_test_assert(
    not has_table_privilege('service_role', 'public.contenido_publicaciones', 'SELECT'),
    'service_role no debe recibir privilegios directos'
  );

  perform public._local_test_assert(
    has_function_privilege('authenticated', 'public.crear_contenido(jsonb)', 'EXECUTE')
    and has_function_privilege('authenticated', 'public.actualizar_contenido(uuid, jsonb)', 'EXECUTE')
    and has_function_privilege('authenticated', 'public.publicar_contenido(uuid, timestamptz)', 'EXECUTE')
    and has_function_privilege('authenticated', 'public.despublicar_contenido(uuid)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.crear_contenido(jsonb)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.actualizar_contenido(uuid, jsonb)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.publicar_contenido(uuid, timestamptz)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.despublicar_contenido(uuid)', 'EXECUTE'),
    'privilegios de ejecución de RPC inesperados'
  );
  perform public._local_test_assert(
    not has_function_privilege('authenticated', 'private.exigir_gestion_contenido()', 'EXECUTE')
    and not has_function_privilege('authenticated', 'private.normalizar_datos_contenido(jsonb, boolean)', 'EXECUTE')
    and not has_function_privilege('authenticated', 'private.leer_texto_contenido(jsonb, text, text, integer, boolean)', 'EXECUTE')
    and not has_function_privilege('authenticated', 'private.preparar_contenido_publicacion()', 'EXECUTE')
    and not has_function_privilege('authenticated', 'private.auditar_contenido_publicacion()', 'EXECUTE')
    and not has_function_privilege('authenticated', 'private.proteger_contenido_eventos()', 'EXECUTE'),
    'helpers privados no deben ser ejecutables por authenticated'
  );
end;
$$;

\echo '== Sección 1 OK: estructura, RLS y privilegios =='

-- 2. CRUD, validación por tipo, autoría, auditoría y errores controlados como
-- admin_contenido. Todo el bloque se revierte al final para aislar la sección.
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
  v_admin_contenido uuid := '10000000-0000-4000-8000-000000000003';
  v_otro_admin uuid := '10000000-0000-4000-8000-000000000001';
  v_base jsonb;
  v_limpio jsonb;
  v_datos jsonb;
  v_res jsonb;
  v_id uuid;
  v_fiesta_id uuid;
  v_fila public.contenido_publicaciones%rowtype;
  v_evento public.contenido_eventos%rowtype;
  v_acciones text[];
  v_count integer;
  v_hasta timestamptz;
begin
  begin
    -- Creación: recorta espacios, nace como borrador y registra autoría.
    v_res := public.crear_contenido(jsonb_build_object(
      'tipo', 'noticia',
      'titulo', '  Noticia de prueba  ',
      'resumen', '  Resumen breve  ',
      'cuerpo', '  Cuerpo completo de la noticia.  '
    ));
    v_id := (v_res ->> 'id')::uuid;

    perform public._local_test_assert(v_res ->> 'tipo' = 'noticia', 'tipo creado');
    perform public._local_test_assert(v_res ->> 'titulo' = 'Noticia de prueba', 'título normalizado');
    perform public._local_test_assert(v_res ->> 'resumen' = 'Resumen breve', 'resumen normalizado');
    perform public._local_test_assert(v_res ->> 'cuerpo' = 'Cuerpo completo de la noticia.', 'cuerpo normalizado');
    perform public._local_test_assert(v_res ->> 'estado' = 'borrador', 'nace borrador');
    perform public._local_test_assert(v_res -> 'publicado_en' = 'null'::jsonb, 'borrador sin publicado_en');
    perform public._local_test_assert(v_res -> 'publicado_hasta' = 'null'::jsonb, 'borrador sin publicado_hasta');
    perform public._local_test_assert(v_res -> 'fecha_evento' = 'null'::jsonb, 'noticia sin fecha_evento');
    perform public._local_test_assert(v_res -> 'hora_evento' = 'null'::jsonb, 'noticia sin hora_evento');
    perform public._local_test_assert(v_res -> 'lugar' = 'null'::jsonb, 'noticia sin lugar');
    perform public._local_test_assert(v_res -> 'enlace_externo' = 'null'::jsonb, 'noticia sin enlace');
    perform public._local_test_assert(v_res ->> 'creado_por' = v_admin_contenido::text, 'creado_por actor');
    perform public._local_test_assert(v_res ->> 'actualizado_por' = v_admin_contenido::text, 'actualizado_por actor');
    perform public._local_test_assert(v_res ->> 'creado_en' is not null, 'creado_en presente');
    perform public._local_test_assert(v_res ->> 'actualizado_en' is not null, 'actualizado_en presente');

    select array_agg(accion::text order by id)
    into v_acciones
    from public.contenido_eventos
    where publicacion_id = v_id;
    perform public._local_test_assert(
      v_acciones = array['creado'],
      'auditoría de creación inesperada: ' || coalesce(v_acciones::text, '(null)')
    );

    select * into v_evento
    from public.contenido_eventos
    where publicacion_id = v_id and accion = 'creado'
    order by id
    limit 1;
    perform public._local_test_assert(v_evento.actor_user_id = v_admin_contenido, 'actor de creación');
    perform public._local_test_assert(v_evento.detalle = jsonb_build_object('tipo', 'noticia'), 'detalle mínimo de creación');
    perform public._local_test_assert(not (v_evento.detalle ? 'titulo'), 'auditoría no duplica contenido');

    -- Edición sin cambios: actualiza timestamp pero no agrega evento editado.
    v_base := jsonb_build_object(
      'tipo', 'noticia',
      'titulo', 'Noticia de prueba',
      'resumen', 'Resumen breve',
      'cuerpo', 'Cuerpo completo de la noticia.'
    );
    v_res := public.actualizar_contenido(v_id, v_base);
    perform public._local_test_assert(v_res ->> 'titulo' = 'Noticia de prueba', 'edición sin cambios');
    select count(*) into v_count from public.contenido_eventos where publicacion_id = v_id;
    perform public._local_test_assert(v_count = 1, 'edición sin cambios no debe auditar editado');

    -- Edición real de un campo.
    v_base := v_base || jsonb_build_object('titulo', 'Noticia editada');
    v_res := public.actualizar_contenido(v_id, v_base);
    perform public._local_test_assert(v_res ->> 'titulo' = 'Noticia editada', 'edición de título');

    select array_agg(accion::text order by id)
    into v_acciones
    from public.contenido_eventos
    where publicacion_id = v_id;
    perform public._local_test_assert(
      v_acciones = array['creado', 'editado'],
      'auditoría de edición inesperada: ' || coalesce(v_acciones::text, '(null)')
    );

    select * into v_evento
    from public.contenido_eventos
    where publicacion_id = v_id and accion = 'editado'
    order by id
    limit 1;
    perform public._local_test_assert(
      v_evento.detalle -> 'campos' = '["titulo"]'::jsonb,
      'detalle de edición debe listar campos cambiados'
    );

    -- Publicación.
    v_res := public.publicar_contenido(v_id);
    perform public._local_test_assert(v_res ->> 'estado' = 'publicado', 'publicar cambia estado');
    perform public._local_test_assert(v_res ->> 'publicado_en' is not null, 'publicar registra publicado_en');
    perform public._local_test_assert(v_res -> 'publicado_hasta' = 'null'::jsonb, 'publicar sin vencimiento');

    -- Edición de publicada con fecha de finalización.
    v_hasta := now() + interval '7 days';
    v_base := v_base || jsonb_build_object(
      'resumen', 'Resumen actualizado',
      'publicado_hasta', v_hasta::text
    );
    v_res := public.actualizar_contenido(v_id, v_base);
    perform public._local_test_assert(v_res ->> 'resumen' = 'Resumen actualizado', 'edición de resumen publicada');
    perform public._local_test_assert(
      (v_res ->> 'publicado_hasta')::timestamptz = v_hasta,
      'actualizar_contenido debe guardar publicado_hasta'
    );

    -- Despublicar: vuelve a borrador y limpia fechas de publicación.
    v_res := public.despublicar_contenido(v_id);
    perform public._local_test_assert(v_res ->> 'estado' = 'borrador', 'despublicar cambia estado');
    perform public._local_test_assert(v_res -> 'publicado_en' = 'null'::jsonb, 'despublicar limpia publicado_en');
    perform public._local_test_assert(v_res -> 'publicado_hasta' = 'null'::jsonb, 'despublicar limpia publicado_hasta');

    -- Republicar.
    v_res := public.publicar_contenido(v_id);
    perform public._local_test_assert(v_res ->> 'estado' = 'publicado', 'republicar cambia estado');

    select array_agg(accion::text order by id)
    into v_acciones
    from public.contenido_eventos
    where publicacion_id = v_id;
    perform public._local_test_assert(
      v_acciones = array['creado', 'editado', 'publicado', 'editado', 'despublicado', 'publicado'],
      'secuencia de auditoría inesperada: ' || coalesce(v_acciones::text, '(null)')
    );

    select * into v_evento
    from public.contenido_eventos
    where publicacion_id = v_id and accion = 'editado'
    order by id desc
    limit 1;
    perform public._local_test_assert(
      v_evento.detalle -> 'campos' ? 'resumen'
      and v_evento.detalle -> 'campos' ? 'publicado_hasta',
      'edición publicada debe auditar resumen y publicado_hasta'
    );

    -- Errores de estado y de publicación.
    perform public._local_test_expect_error(
      format($sql$select public.publicar_contenido(%L::uuid)$sql$, v_id),
      'P0001',
      'ya está publicada'
    );
    perform public._local_test_expect_error(
      format(
        $sql$select public.actualizar_contenido(%L::uuid, %L::jsonb)$sql$,
        v_id,
        (v_base || jsonb_build_object('publicado_hasta', (now() - interval '1 day')::text))::text
      ),
      '22023',
      'posterior a la fecha de publicación'
    );
    perform public._local_test_expect_error(
      format(
        $sql$select public.actualizar_contenido(%L::uuid, %L::jsonb)$sql$,
        v_id,
        (v_base || jsonb_build_object('publicado_hasta', 'fecha-invalida'))::text
      ),
      '22023',
      'La fecha de finalización no es válida.'
    );

    v_res := public.despublicar_contenido(v_id);
    perform public._local_test_assert(v_res ->> 'estado' = 'borrador', 'despublicar para probar borrador');

    perform public._local_test_expect_error(
      format($sql$select public.despublicar_contenido(%L::uuid)$sql$, v_id),
      'P0001',
      'ya es un borrador'
    );
    perform public._local_test_expect_error(
      format(
        $sql$select public.actualizar_contenido(%L::uuid, %L::jsonb)$sql$,
        v_id,
        (v_base || jsonb_build_object('publicado_hasta', v_hasta::text))::text
      ),
      '22023',
      'Solo una publicación publicada puede tener fecha de finalización.'
    );
    perform public._local_test_expect_error(
      format(
        $sql$select public.publicar_contenido(%L::uuid, %L::timestamptz)$sql$,
        v_id,
        now() - interval '1 hour'
      ),
      '22023',
      'posterior al momento actual'
    );
    perform public._local_test_expect_error(
      format(
        $sql$select public.publicar_contenido(%L::uuid)$sql$,
        '11111111-1111-4111-8111-111111111111'
      ),
      'P0002',
      'La publicación no existe.'
    );
    perform public._local_test_expect_error(
      format(
        $sql$select public.actualizar_contenido(%L::uuid, %L::jsonb)$sql$,
        '11111111-1111-4111-8111-111111111111',
        v_base::text
      ),
      'P0002',
      'La publicación no existe.'
    );
    perform public._local_test_expect_error(
      format(
        $sql$select public.despublicar_contenido(%L::uuid)$sql$,
        '11111111-1111-4111-8111-111111111111'
      ),
      'P0002',
      'La publicación no existe.'
    );
    perform public._local_test_expect_error(
      format($sql$select public.publicar_contenido(%L::uuid)$sql$, null),
      'P0002',
      'La publicación no existe.'
    );

    -- Claves prohibidas y datos inválidos.
    v_limpio := jsonb_build_object(
      'tipo', 'noticia',
      'titulo', 'Noticia nueva',
      'resumen', 'Resumen nuevo',
      'cuerpo', 'Cuerpo nuevo.'
    );
    perform public._local_test_expect_error(
      format(
        $sql$select public.crear_contenido(%L::jsonb)$sql$,
        (v_limpio || jsonb_build_object('estado', 'publicado'))::text
      ),
      '22023',
      'El estado se modifica publicando o despublicando la publicación.'
    );
    perform public._local_test_expect_error(
      format(
        $sql$select public.crear_contenido(%L::jsonb)$sql$,
        (v_limpio || jsonb_build_object('publicado_hasta', v_hasta::text))::text
      ),
      '22023',
      'La fecha de finalización solo se define al publicar.'
    );
    perform public._local_test_expect_error(
      format(
        $sql$select public.crear_contenido(%L::jsonb)$sql$,
        (v_limpio || '{"campo_desconocido":"x"}'::jsonb)::text
      ),
      '22023',
      'campos no permitidos'
    );
    perform public._local_test_expect_error(
      format(
        $sql$select public.actualizar_contenido(%L::uuid, %L::jsonb)$sql$,
        v_id,
        (v_limpio || jsonb_build_object('estado', 'publicado'))::text
      ),
      '22023',
      'El estado se modifica publicando o despublicando la publicación.'
    );
    perform public._local_test_expect_error(
      $sql$select public.crear_contenido(null::jsonb)$sql$,
      '22023',
      'Los datos del contenido son inválidos.'
    );
    perform public._local_test_expect_error(
      $sql$select public.crear_contenido('[]'::jsonb)$sql$,
      '22023',
      'Los datos del contenido son inválidos.'
    );

    -- Validación de tipo y campos específicos.
    perform public._local_test_expect_error(
      format(
        $sql$select public.crear_contenido(%L::jsonb)$sql$,
        jsonb_build_object('tipo', 'video', 'titulo', 'T', 'resumen', 'R', 'cuerpo', 'C')::text
      ),
      '22023',
      'El tipo de contenido es inválido.'
    );
    perform public._local_test_expect_error(
      format(
        $sql$select public.crear_contenido(%L::jsonb)$sql$,
        jsonb_build_object('tipo', 'noticia', 'titulo', '   ', 'resumen', 'R', 'cuerpo', 'C')::text
      ),
      '22023',
      'El título es obligatorio.'
    );
    perform public._local_test_expect_error(
      format(
        $sql$select public.crear_contenido(%L::jsonb)$sql$,
        jsonb_build_object('tipo', 'noticia', 'titulo', 'T', 'resumen', '', 'cuerpo', 'C')::text
      ),
      '22023',
      'El resumen es obligatorio.'
    );
    perform public._local_test_expect_error(
      format(
        $sql$select public.crear_contenido(%L::jsonb)$sql$,
        jsonb_build_object('tipo', 'noticia', 'titulo', 'T', 'resumen', 'R', 'cuerpo', ' ')::text
      ),
      '22023',
      'El cuerpo es obligatorio.'
    );
    perform public._local_test_expect_error(
      format(
        $sql$select public.crear_contenido(%L::jsonb)$sql$,
        jsonb_build_object(
          'tipo', 'noticia', 'titulo', repeat('a', 201), 'resumen', 'R', 'cuerpo', 'C'
        )::text
      ),
      '22023',
      'El título admite hasta 200 caracteres.'
    );
    perform public._local_test_expect_error(
      format(
        $sql$select public.crear_contenido(%L::jsonb)$sql$,
        jsonb_build_object(
          'tipo', 'noticia', 'titulo', 'T', 'resumen', repeat('b', 501), 'cuerpo', 'C'
        )::text
      ),
      '22023',
      'El resumen admite hasta 500 caracteres.'
    );
    perform public._local_test_expect_error(
      format(
        $sql$select public.crear_contenido(%L::jsonb)$sql$,
        jsonb_build_object(
          'tipo', 'noticia', 'titulo', 'T', 'resumen', 'R', 'cuerpo', repeat('c', 10001)
        )::text
      ),
      '22023',
      'El cuerpo admite hasta 10000 caracteres.'
    );
    perform public._local_test_expect_error(
      format(
        $sql$select public.actualizar_contenido(%L::uuid, %L::jsonb)$sql$,
        v_id,
        jsonb_build_object('tipo', 'noticia', 'titulo', 'T', 'cuerpo', 'C')::text
      ),
      '22023',
      'El resumen es obligatorio.'
    );

    -- Evento/fiesta: fecha obligatoria, enlace prohibido, hora y lugar válidos.
    perform public._local_test_expect_error(
      format(
        $sql$select public.crear_contenido(%L::jsonb)$sql$,
        jsonb_build_object(
          'tipo', 'evento', 'titulo', 'Evento', 'resumen', 'R', 'cuerpo', 'C'
        )::text
      ),
      '22023',
      'La fecha del evento es obligatoria.'
    );
    perform public._local_test_expect_error(
      format(
        $sql$select public.crear_contenido(%L::jsonb)$sql$,
        jsonb_build_object(
          'tipo', 'evento', 'titulo', 'Evento', 'resumen', 'R', 'cuerpo', 'C',
          'fecha_evento', '2026-02-30'
        )::text
      ),
      '22023',
      'La fecha del evento es inválida.'
    );
    perform public._local_test_expect_error(
      format(
        $sql$select public.crear_contenido(%L::jsonb)$sql$,
        jsonb_build_object(
          'tipo', 'evento', 'titulo', 'Evento', 'resumen', 'R', 'cuerpo', 'C',
          'fecha_evento', '2026-12-31', 'hora_evento', '25:00'
        )::text
      ),
      '22023',
      'La hora del evento es inválida.'
    );
    perform public._local_test_expect_error(
      format(
        $sql$select public.crear_contenido(%L::jsonb)$sql$,
        jsonb_build_object(
          'tipo', 'fiesta', 'titulo', 'Fiesta', 'resumen', 'R', 'cuerpo', 'C',
          'fecha_evento', '2026-12-31', 'enlace_externo', 'https://ejemplo.com'
        )::text
      ),
      '22023',
      'El enlace externo solo aplica a publicidades.'
    );

    -- Noticia/novedad: no admiten campos de evento ni enlace.
    perform public._local_test_expect_error(
      format(
        $sql$select public.crear_contenido(%L::jsonb)$sql$,
        jsonb_build_object(
          'tipo', 'noticia', 'titulo', 'T', 'resumen', 'R', 'cuerpo', 'C',
          'fecha_evento', '2026-12-31'
        )::text
      ),
      '22023',
      'La fecha del evento solo aplica a eventos y fiestas.'
    );
    perform public._local_test_expect_error(
      format(
        $sql$select public.crear_contenido(%L::jsonb)$sql$,
        jsonb_build_object(
          'tipo', 'novedad', 'titulo', 'T', 'resumen', 'R', 'cuerpo', 'C',
          'hora_evento', '20:00'
        )::text
      ),
      '22023',
      'La hora del evento solo aplica a eventos y fiestas.'
    );
    perform public._local_test_expect_error(
      format(
        $sql$select public.crear_contenido(%L::jsonb)$sql$,
        jsonb_build_object(
          'tipo', 'noticia', 'titulo', 'T', 'resumen', 'R', 'cuerpo', 'C',
          'lugar', 'Sede'
        )::text
      ),
      '22023',
      'El lugar solo aplica a eventos y fiestas.'
    );
    perform public._local_test_expect_error(
      format(
        $sql$select public.crear_contenido(%L::jsonb)$sql$,
        jsonb_build_object(
          'tipo', 'noticia', 'titulo', 'T', 'resumen', 'R', 'cuerpo', 'C',
          'enlace_externo', 'https://ejemplo.com'
        )::text
      ),
      '22023',
      'El enlace externo solo aplica a publicidades.'
    );

    -- Publicidad: sin campos de evento y con URL http/https.
    perform public._local_test_expect_error(
      format(
        $sql$select public.crear_contenido(%L::jsonb)$sql$,
        jsonb_build_object(
          'tipo', 'publicidad', 'titulo', 'Pub', 'resumen', 'R', 'cuerpo', 'C',
          'lugar', 'Sede'
        )::text
      ),
      '22023',
      'La fecha, la hora y el lugar solo aplican a eventos y fiestas.'
    );
    perform public._local_test_expect_error(
      format(
        $sql$select public.crear_contenido(%L::jsonb)$sql$,
        jsonb_build_object(
          'tipo', 'publicidad', 'titulo', 'Pub', 'resumen', 'R', 'cuerpo', 'C',
          'enlace_externo', 'javascript:alert(1)'
        )::text
      ),
      '22023',
      'El enlace externo debe ser una URL válida (http o https).'
    );

    -- Fiesta válida: normaliza hora/lugar y permite actualizar tipo limpiando campos.
    v_res := public.crear_contenido(jsonb_build_object(
      'tipo', 'fiesta',
      'titulo', 'Fiesta de fin de año',
      'resumen', 'Celebración del club',
      'cuerpo', 'Detalle de la fiesta.',
      'fecha_evento', '2026-12-31',
      'hora_evento', '20:30',
      'lugar', '  Sede del club  '
    ));
    v_fiesta_id := (v_res ->> 'id')::uuid;
    perform public._local_test_assert(v_res ->> 'tipo' = 'fiesta', 'tipo fiesta');
    perform public._local_test_assert(v_res ->> 'fecha_evento' = '2026-12-31', 'fecha de fiesta');
    perform public._local_test_assert(v_res ->> 'hora_evento' = '20:30', 'hora de fiesta normalizada');
    perform public._local_test_assert(v_res ->> 'lugar' = 'Sede del club', 'lugar normalizado');
    perform public._local_test_assert(v_res -> 'enlace_externo' = 'null'::jsonb, 'fiesta sin enlace');

    v_res := public.actualizar_contenido(v_fiesta_id, jsonb_build_object(
      'tipo', 'fiesta',
      'titulo', 'Fiesta de fin de año',
      'resumen', 'Celebración del club',
      'cuerpo', 'Detalle de la fiesta.',
      'fecha_evento', '2026-12-31',
      'hora_evento', '21:00',
      'lugar', '   '
    ));
    perform public._local_test_assert(v_res ->> 'hora_evento' = '21:00', 'hora actualizada');
    perform public._local_test_assert(v_res -> 'lugar' = 'null'::jsonb, 'lugar vacío se normaliza a null');

    v_res := public.actualizar_contenido(v_fiesta_id, jsonb_build_object(
      'tipo', 'noticia',
      'titulo', 'Fiesta convertida en noticia',
      'resumen', 'Celebración del club',
      'cuerpo', 'Detalle de la fiesta.'
    ));
    perform public._local_test_assert(v_res ->> 'tipo' = 'noticia', 'cambio de tipo');
    perform public._local_test_assert(v_res -> 'fecha_evento' = 'null'::jsonb, 'cambio de tipo limpia fecha');
    perform public._local_test_assert(v_res -> 'hora_evento' = 'null'::jsonb, 'cambio de tipo limpia hora');
    perform public._local_test_assert(v_res -> 'lugar' = 'null'::jsonb, 'cambio de tipo limpia lugar');

    -- Evento, publicidad y novedad válidos.
    v_res := public.crear_contenido(jsonb_build_object(
      'tipo', 'evento',
      'titulo', 'Torneo de fútbol',
      'resumen', 'Actividad deportiva',
      'cuerpo', 'Detalle del torneo.',
      'fecha_evento', '2027-01-15',
      'hora_evento', '09:05',
      'lugar', 'Cancha principal'
    ));
    perform public._local_test_assert(v_res ->> 'tipo' = 'evento', 'tipo evento');
    perform public._local_test_assert(v_res ->> 'hora_evento' = '09:05', 'hora de evento');

    v_res := public.crear_contenido(jsonb_build_object(
      'tipo', 'publicidad',
      'titulo', 'Auspiciante',
      'resumen', 'Publicidad institucional',
      'cuerpo', 'Conocé al auspiciante.',
      'enlace_externo', 'https://ejemplo.com/auspiciante'
    ));
    perform public._local_test_assert(v_res ->> 'tipo' = 'publicidad', 'tipo publicidad');
    perform public._local_test_assert(
      v_res ->> 'enlace_externo' = 'https://ejemplo.com/auspiciante',
      'enlace externo de publicidad'
    );
    perform public._local_test_assert(v_res -> 'fecha_evento' = 'null'::jsonb, 'publicidad sin fecha');

    v_res := public.crear_contenido(jsonb_build_object(
      'tipo', 'novedad',
      'titulo', 'Novedad breve',
      'resumen', 'Aviso institucional',
      'cuerpo', 'Detalle de la novedad.'
    ));
    perform public._local_test_assert(v_res ->> 'tipo' = 'novedad', 'tipo novedad');
    perform public._local_test_assert(v_res -> 'lugar' = 'null'::jsonb, 'novedad sin lugar');

    -- Inserción directa autorizada: el trigger fuerza autoría y timestamps, y
    -- audita incluso el alta directa publicada.
    insert into public.contenido_publicaciones (
      tipo, titulo, resumen, cuerpo, estado,
      creado_por, actualizado_por, creado_en, actualizado_en
    )
    values (
      'novedad', 'Alta directa', 'Resumen', 'Cuerpo', 'borrador',
      v_otro_admin, v_otro_admin, timestamp '2000-01-01', timestamp '2000-01-01'
    )
    returning * into v_fila;

    perform public._local_test_assert(v_fila.creado_por = v_admin_contenido, 'trigger fuerza creado_por');
    perform public._local_test_assert(v_fila.actualizado_por = v_admin_contenido, 'trigger fuerza actualizado_por');
    perform public._local_test_assert(v_fila.creado_en > timestamp '2020-01-01', 'trigger fuerza creado_en');
    perform public._local_test_assert(v_fila.actualizado_en > timestamp '2020-01-01', 'trigger fuerza actualizado_en');

    select * into v_evento
    from public.contenido_eventos
    where publicacion_id = v_fila.id and accion = 'creado'
    order by id
    limit 1;
    perform public._local_test_assert(v_evento.actor_user_id = v_admin_contenido, 'actor auditoría alta directa');

    insert into public.contenido_publicaciones (
      tipo, titulo, resumen, cuerpo, estado, creado_por, actualizado_por
    )
    values (
      'noticia', 'Alta directa publicada', 'Resumen', 'Cuerpo', 'publicado',
      v_otro_admin, v_otro_admin
    )
    returning * into v_fila;

    perform public._local_test_assert(v_fila.estado = 'publicado', 'alta directa publicada');
    perform public._local_test_assert(v_fila.publicado_en is not null, 'alta directa registra publicado_en');
    perform public._local_test_assert(v_fila.creado_por = v_admin_contenido, 'alta directa fuerza actor');

    select array_agg(accion::text order by id)
    into v_acciones
    from public.contenido_eventos
    where publicacion_id = v_fila.id;
    perform public._local_test_assert(
      v_acciones = array['creado', 'publicado'],
      'alta directa publicada audita creado y publicado'
    );

    -- Historial: el rol administrador no puede modificarlo ni borrarlo por API.
    perform public._local_test_expect_error(
      $sql$update public.contenido_eventos set detalle = '{}'::jsonb$sql$,
      '42501',
      'permission denied'
    );
    perform public._local_test_expect_error(
      $sql$delete from public.contenido_eventos$sql$,
      '42501',
      'permission denied'
    );
    perform public._local_test_expect_error(
      $sql$insert into public.contenido_eventos (publicacion_id, accion, actor_user_id)
           values ('11111111-1111-4111-8111-111111111111', 'editado', '10000000-0000-4000-8000-000000000003')$sql$,
      '42501',
      'permission denied'
    );

    raise exception using errcode = 'ZZ997', message = 'rollback fixtures sección 2';
  exception
    when sqlstate 'ZZ997' then
      null;
  end;
end;
$$;

reset role;

\echo '== Sección 2 OK: CRUD, validación por tipo, autoría y auditoría =='

-- 3. Visibilidad pública y RLS real. Se crean fixtures y se ajustan fechas con
-- replication_role = replica para evitar que now() congelado de la transacción
-- oculte las publicaciones recién creadas.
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

select (
  public.crear_contenido(jsonb_build_object(
    'tipo', 'noticia',
    'titulo', 'Noticia vigente',
    'resumen', 'Resumen de noticia vigente',
    'cuerpo', 'Cuerpo de noticia vigente.'
  )) ->> 'id'
) as vis_noticia \gset
select public.publicar_contenido(:'vis_noticia'::uuid);

select (
  public.crear_contenido(jsonb_build_object(
    'tipo', 'fiesta',
    'titulo', 'Fiesta vigente',
    'resumen', 'Resumen de fiesta vigente',
    'cuerpo', 'Cuerpo de fiesta vigente.',
    'fecha_evento', '2026-12-31',
    'hora_evento', '20:30',
    'lugar', 'Sede del club'
  )) ->> 'id'
) as vis_fiesta \gset
select public.publicar_contenido(:'vis_fiesta'::uuid, now() + interval '10 days');

select (
  public.crear_contenido(jsonb_build_object(
    'tipo', 'publicidad',
    'titulo', 'Publicidad vencida',
    'resumen', 'Resumen de publicidad vencida',
    'cuerpo', 'Cuerpo de publicidad vencida.',
    'enlace_externo', 'https://ejemplo.com/promo'
  )) ->> 'id'
) as exp_publicidad \gset
select public.publicar_contenido(:'exp_publicidad'::uuid);

select (
  public.crear_contenido(jsonb_build_object(
    'tipo', 'novedad',
    'titulo', 'Novedad futura',
    'resumen', 'Resumen de novedad futura',
    'cuerpo', 'Cuerpo de novedad futura.'
  )) ->> 'id'
) as fut_novedad \gset
select public.publicar_contenido(:'fut_novedad'::uuid);

select (
  public.crear_contenido(jsonb_build_object(
    'tipo', 'noticia',
    'titulo', 'Noticia borrador',
    'resumen', 'Resumen de noticia borrador',
    'cuerpo', 'Cuerpo de noticia borrador.'
  )) ->> 'id'
) as draft_noticia \gset

reset role;

select set_config('test.vis_noticia_id', :'vis_noticia', true);
select set_config('test.vis_fiesta_id', :'vis_fiesta', true);
select set_config('test.exp_publicidad_id', :'exp_publicidad', true);
select set_config('test.fut_novedad_id', :'fut_novedad', true);
select set_config('test.draft_noticia_id', :'draft_noticia', true);

set local session_replication_role = replica;
update public.contenido_publicaciones
set publicado_en = now() - interval '1 hour'
where id in (:'vis_noticia'::uuid, :'vis_fiesta'::uuid);
update public.contenido_publicaciones
set publicado_en = now() - interval '2 hours', publicado_hasta = now() - interval '1 hour'
where id = :'exp_publicidad'::uuid;
update public.contenido_publicaciones
set publicado_en = now() + interval '1 hour', publicado_hasta = null
where id = :'fut_novedad'::uuid;
set local session_replication_role = origin;

-- 3.1 Anónimo: solo ve publicaciones publicadas y vigentes, sin datos admin.
select set_config(
  'request.jwt.claims',
  jsonb_build_object('role', 'anon')::text,
  true
);
set local role anon;
do $$
declare
  v_vis_noticia uuid := current_setting('test.vis_noticia_id')::uuid;
  v_vis_fiesta uuid := current_setting('test.vis_fiesta_id')::uuid;
  v_exp_publicidad uuid := current_setting('test.exp_publicidad_id')::uuid;
  v_fut_novedad uuid := current_setting('test.fut_novedad_id')::uuid;
  v_draft_noticia uuid := current_setting('test.draft_noticia_id')::uuid;
  v_count integer;
  v_ids uuid[];
begin
  select count(*) into v_count from public.contenido_publico;
  perform public._local_test_assert(v_count = 2, 'anon debe ver exactamente 2 publicaciones vigentes');

  select array_agg(id order by id) into v_ids from public.contenido_publico;
  perform public._local_test_assert(
    v_ids = array[v_vis_noticia, v_vis_fiesta]::uuid[]
      or v_ids = array[v_vis_fiesta, v_vis_noticia]::uuid[],
    'vista pública debe exponer solo publicaciones vigentes'
  );

  perform public._local_test_assert(
    exists (
      select 1
      from public.contenido_publico
      where id = v_vis_noticia
        and tipo = 'noticia'
        and titulo = 'Noticia vigente'
        and resumen = 'Resumen de noticia vigente'
        and cuerpo = 'Cuerpo de noticia vigente.'
        and fecha_evento is null
        and hora_evento is null
        and lugar is null
        and enlace_externo is null
    ),
    'proyección pública de noticia vigente'
  );
  perform public._local_test_assert(
    exists (
      select 1
      from public.contenido_publico
      where id = v_vis_fiesta
        and tipo = 'fiesta'
        and titulo = 'Fiesta vigente'
        and fecha_evento = date '2026-12-31'
        and hora_evento = '20:30'
        and lugar = 'Sede del club'
        and enlace_externo is null
    ),
    'proyección pública de fiesta vigente'
  );
  perform public._local_test_assert(
    not exists (
      select 1 from public.contenido_publico
      where id in (v_exp_publicidad, v_fut_novedad, v_draft_noticia)
    ),
    'anon no debe ver vencidas, futuras ni borradores'
  );

  select count(*) into v_count from public.contenido_publicaciones;
  perform public._local_test_assert(v_count = 2, 'tabla base filtrada por RLS para anon');
  perform public._local_test_assert(
    not exists (
      select 1 from public.contenido_publicaciones
      where id in (v_exp_publicidad, v_fut_novedad, v_draft_noticia)
    ),
    'RLS oculta borradores/futuras/vencidas a anon'
  );

  perform public._local_test_expect_error(
    $sql$select creado_por from public.contenido_publicaciones limit 1$sql$,
    '42501',
    'permission denied'
  );
  perform public._local_test_expect_error(
    $sql$select * from public.contenido_publicaciones limit 1$sql$,
    '42501',
    'permission denied'
  );
  perform public._local_test_expect_error(
    $sql$select * from public.contenido_eventos limit 1$sql$,
    '42501',
    'permission denied'
  );
  perform public._local_test_expect_error(
    $sql$insert into public.contenido_publicaciones (tipo, titulo, resumen, cuerpo)
         values ('noticia', 'T', 'R', 'C')$sql$,
    '42501',
    'permission denied'
  );
  perform public._local_test_expect_error(
    $sql$update public.contenido_publicaciones set titulo = 'X'$sql$,
    '42501',
    'permission denied'
  );
  perform public._local_test_expect_error(
    $sql$delete from public.contenido_publicaciones$sql$,
    '42501',
    'permission denied'
  );
  perform public._local_test_expect_error(
    format($sql$select public.crear_contenido(%L::jsonb)$sql$, '{}'),
    '42501',
    'permission denied'
  );
  perform public._local_test_expect_error(
    format($sql$select public.publicar_contenido(%L::uuid)$sql$, v_vis_noticia),
    '42501',
    'permission denied'
  );
end;
$$;
reset role;

\echo '== Sección 3.1 OK: lectura pública anónima y RLS =='

-- 3.2 Socio autenticado: lectura pública limitada, sin gestión ni auditoría.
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
  v_vis_noticia uuid := current_setting('test.vis_noticia_id')::uuid;
  v_vis_fiesta uuid := current_setting('test.vis_fiesta_id')::uuid;
  v_exp_publicidad uuid := current_setting('test.exp_publicidad_id')::uuid;
  v_fut_novedad uuid := current_setting('test.fut_novedad_id')::uuid;
  v_draft_noticia uuid := current_setting('test.draft_noticia_id')::uuid;
  v_count integer;
  v_sql text;
begin
  select count(*) into v_count from public.contenido_publico;
  perform public._local_test_assert(v_count = 2, 'socio solo ve publicaciones vigentes en la vista');

  select count(*) into v_count from public.contenido_publicaciones;
  perform public._local_test_assert(v_count = 2, 'socio solo ve publicaciones vigentes en tabla base');
  perform public._local_test_assert(
    not exists (
      select 1 from public.contenido_publicaciones
      where id in (v_exp_publicidad, v_fut_novedad, v_draft_noticia)
    ),
    'RLS oculta borradores/futuras/vencidas a socio'
  );
  perform public._local_test_assert(
    (select count(*) from public.contenido_publicaciones where id = v_vis_noticia) = 1,
    'socio ve noticia vigente'
  );
  perform public._local_test_assert(
    (select count(*) from public.contenido_publicaciones where id = v_vis_fiesta) = 1,
    'socio ve fiesta vigente'
  );

  select count(*) into v_count from public.contenido_eventos;
  perform public._local_test_assert(v_count = 0, 'RLS oculta auditoría a socio');

  foreach v_sql in array array[
    format($sql$select public.crear_contenido(%L::jsonb)$sql$,
      jsonb_build_object('tipo', 'noticia', 'titulo', 'T', 'resumen', 'R', 'cuerpo', 'C')::text),
    format($sql$select public.actualizar_contenido(%L::uuid, %L::jsonb)$sql$, v_vis_noticia,
      jsonb_build_object('tipo', 'noticia', 'titulo', 'T', 'resumen', 'R', 'cuerpo', 'C')::text),
    format($sql$select public.publicar_contenido(%L::uuid)$sql$, v_draft_noticia),
    format($sql$select public.despublicar_contenido(%L::uuid)$sql$, v_vis_noticia)
  ] loop
    perform public._local_test_expect_error(v_sql, '42501', 'No autorizado');
  end loop;

  perform public._local_test_expect_error(
    $sql$insert into public.contenido_publicaciones (tipo, titulo, resumen, cuerpo)
         values ('noticia', 'T', 'R', 'C')$sql$,
    '42501',
    'No autorizado'
  );
  update public.contenido_publicaciones set titulo = 'Hackeada' where id = v_vis_noticia;
  get diagnostics v_count = row_count;
  perform public._local_test_assert(v_count = 0, 'socio no puede actualizar publicaciones');
  perform public._local_test_expect_error(
    $sql$delete from public.contenido_publicaciones$sql$,
    '42501',
    'permission denied'
  );
  perform public._local_test_expect_error(
    $sql$insert into public.contenido_eventos (publicacion_id, accion, actor_user_id)
         values ('11111111-1111-4111-8111-111111111111', 'editado', '20000000-0000-4000-8000-000000000010')$sql$,
    '42501',
    'permission denied'
  );
end;
$$;
reset role;

-- 3.3 admin_socios: sin permisos de contenido.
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
  v_vis_noticia uuid := current_setting('test.vis_noticia_id')::uuid;
  v_draft_noticia uuid := current_setting('test.draft_noticia_id')::uuid;
  v_count integer;
  v_sql text;
begin
  select count(*) into v_count from public.contenido_publicaciones;
  perform public._local_test_assert(v_count = 2, 'admin_socios solo ve publicaciones vigentes');

  select count(*) into v_count from public.contenido_eventos;
  perform public._local_test_assert(v_count = 0, 'admin_socios no ve auditoría');

  foreach v_sql in array array[
    format($sql$select public.crear_contenido(%L::jsonb)$sql$,
      jsonb_build_object('tipo', 'noticia', 'titulo', 'T', 'resumen', 'R', 'cuerpo', 'C')::text),
    format($sql$select public.actualizar_contenido(%L::uuid, %L::jsonb)$sql$, v_vis_noticia,
      jsonb_build_object('tipo', 'noticia', 'titulo', 'T', 'resumen', 'R', 'cuerpo', 'C')::text),
    format($sql$select public.publicar_contenido(%L::uuid)$sql$, v_draft_noticia),
    format($sql$select public.despublicar_contenido(%L::uuid)$sql$, v_vis_noticia)
  ] loop
    perform public._local_test_expect_error(v_sql, '42501', 'No autorizado');
  end loop;

  perform public._local_test_expect_error(
    $sql$insert into public.contenido_publicaciones (tipo, titulo, resumen, cuerpo)
         values ('noticia', 'T', 'R', 'C')$sql$,
    '42501',
    'No autorizado'
  );
  update public.contenido_publicaciones set titulo = 'Hackeada' where id = v_vis_noticia;
  get diagnostics v_count = row_count;
  perform public._local_test_assert(v_count = 0, 'admin_socios no puede actualizar publicaciones');
end;
$$;
reset role;

\echo '== Sección 3.2/3.3 OK: socio y admin_socios sin gestión =='

-- 3.4 Sesión de recuperación: incluso admin_general queda sin gestión.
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
  v_vis_noticia uuid := current_setting('test.vis_noticia_id')::uuid;
  v_draft_noticia uuid := current_setting('test.draft_noticia_id')::uuid;
  v_count integer;
begin
  perform public._local_test_assert(
    not exists (
      select 1 from public.contenido_publicaciones where id = v_draft_noticia
    ),
    'sesión recovery no ve borradores'
  );
  select count(*) into v_count from public.contenido_publicaciones;
  perform public._local_test_assert(v_count = 2, 'sesión recovery solo ve contenido público vigente');
  select count(*) into v_count from public.contenido_eventos;
  perform public._local_test_assert(v_count = 0, 'sesión recovery no ve auditoría');

  perform public._local_test_expect_error(
    format($sql$select public.publicar_contenido(%L::uuid)$sql$, v_draft_noticia),
    '42501',
    'No autorizado'
  );
  perform public._local_test_expect_error(
    format($sql$select public.despublicar_contenido(%L::uuid)$sql$, v_vis_noticia),
    '42501',
    'No autorizado'
  );
  perform public._local_test_expect_error(
    format($sql$select public.actualizar_contenido(%L::uuid, %L::jsonb)$sql$, v_vis_noticia,
      jsonb_build_object('tipo', 'noticia', 'titulo', 'T', 'resumen', 'R', 'cuerpo', 'C')::text),
    '42501',
    'No autorizado'
  );
  perform public._local_test_expect_error(
    format($sql$select public.crear_contenido(%L::jsonb)$sql$,
      jsonb_build_object('tipo', 'noticia', 'titulo', 'T', 'resumen', 'R', 'cuerpo', 'C')::text),
    '42501',
    'No autorizado'
  );
  perform public._local_test_expect_error(
    $sql$insert into public.contenido_publicaciones (tipo, titulo, resumen, cuerpo)
         values ('noticia', 'T', 'R', 'C')$sql$,
    '42501',
    'No autorizado'
  );
  update public.contenido_publicaciones set titulo = 'Hackeada' where id = v_vis_noticia;
  get diagnostics v_count = row_count;
  perform public._local_test_assert(v_count = 0, 'sesión recovery no puede actualizar publicaciones');
end;
$$;
reset role;

-- 3.5 Bloqueo administrativo activo: admin_general normal queda sin gestión.
insert into private.recuperacion_admin_procesos (user_id, token_hash, expira_en)
values (
  '10000000-0000-4000-8000-000000000001',
  repeat('b', 64),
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
  v_vis_noticia uuid := current_setting('test.vis_noticia_id')::uuid;
  v_draft_noticia uuid := current_setting('test.draft_noticia_id')::uuid;
  v_count integer;
begin
  perform public._local_test_assert(
    not exists (
      select 1 from public.contenido_publicaciones where id = v_draft_noticia
    ),
    'admin bloqueado no ve borradores'
  );
  select count(*) into v_count from public.contenido_publicaciones;
  perform public._local_test_assert(v_count = 2, 'admin bloqueado solo ve contenido público vigente');
  select count(*) into v_count from public.contenido_eventos;
  perform public._local_test_assert(v_count = 0, 'admin bloqueado no ve auditoría');

  perform public._local_test_expect_error(
    format($sql$select public.publicar_contenido(%L::uuid)$sql$, v_draft_noticia),
    '42501',
    'No autorizado'
  );
  perform public._local_test_expect_error(
    format($sql$select public.crear_contenido(%L::jsonb)$sql$,
      jsonb_build_object('tipo', 'noticia', 'titulo', 'T', 'resumen', 'R', 'cuerpo', 'C')::text),
    '42501',
    'No autorizado'
  );
  perform public._local_test_expect_error(
    $sql$insert into public.contenido_publicaciones (tipo, titulo, resumen, cuerpo)
         values ('noticia', 'T', 'R', 'C')$sql$,
    '42501',
    'No autorizado'
  );
  update public.contenido_publicaciones set titulo = 'Hackeada' where id = v_vis_noticia;
  get diagnostics v_count = row_count;
  perform public._local_test_assert(v_count = 0, 'admin bloqueado no puede actualizar publicaciones');
end;
$$;
reset role;

delete from private.recuperacion_admin_procesos
where user_id = '10000000-0000-4000-8000-000000000001'
  and token_hash = repeat('b', 64);

\echo '== Sección 3.4/3.5 OK: recovery y bloqueo administrativo =='

-- 3.6 admin_contenido autorizado: gestiona borradores y auditoría.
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
  v_vis_noticia uuid := current_setting('test.vis_noticia_id')::uuid;
  v_vis_fiesta uuid := current_setting('test.vis_fiesta_id')::uuid;
  v_exp_publicidad uuid := current_setting('test.exp_publicidad_id')::uuid;
  v_fut_novedad uuid := current_setting('test.fut_novedad_id')::uuid;
  v_draft_noticia uuid := current_setting('test.draft_noticia_id')::uuid;
  v_count integer;
begin
  select count(*) into v_count from public.contenido_publicaciones;
  perform public._local_test_assert(v_count = 5, 'admin_contenido debe ver todas las publicaciones');
  perform public._local_test_assert(
    (select count(*) from public.contenido_publicaciones
     where id in (v_exp_publicidad, v_fut_novedad, v_draft_noticia)) = 3,
    'admin_contenido ve borradores, futuras y vencidas'
  );
  perform public._local_test_assert(
    (select count(*) from public.contenido_publicaciones
     where id in (v_vis_noticia, v_vis_fiesta)) = 2,
    'admin_contenido ve vigentes'
  );

  select count(*) into v_count from public.contenido_eventos;
  perform public._local_test_assert(v_count = 9, 'admin_contenido lee el historial (9 eventos)');
end;
$$;
reset role;

-- 3.7 admin_general autorizado: también puede gestionar contenido.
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
  v_admin_general uuid := '10000000-0000-4000-8000-000000000001';
  v_res jsonb;
  v_count integer;
begin
  v_res := public.crear_contenido(jsonb_build_object(
    'tipo', 'novedad',
    'titulo', 'Novedad admin general',
    'resumen', 'Resumen admin general',
    'cuerpo', 'Cuerpo admin general.'
  ));
  perform public._local_test_assert(v_res ->> 'estado' = 'borrador', 'admin_general crea borrador');
  perform public._local_test_assert(v_res ->> 'creado_por' = v_admin_general::text, 'actor admin_general');

  select count(*) into v_count
  from public.contenido_eventos
  where publicacion_id = (v_res ->> 'id')::uuid
    and accion = 'creado'
    and actor_user_id = v_admin_general;
  perform public._local_test_assert(v_count = 1, 'auditoría de admin_general');
end;
$$;
reset role;

-- 3.8 Inmutabilidad real del historial (incluso como superusuario).
do $$
declare
  v_event_id bigint;
begin
  select id into v_event_id
  from public.contenido_eventos
  order by id
  limit 1;

  perform public._local_test_expect_error(
    format($sql$update public.contenido_eventos set detalle = '{}'::jsonb where id = %s$sql$, v_event_id),
    '42501',
    'inmutable'
  );
  perform public._local_test_expect_error(
    format($sql$delete from public.contenido_eventos where id = %s$sql$, v_event_id),
    '42501',
    'inmutable'
  );
end;
$$;

\echo '== Sección 3.6-3.8 OK: roles autorizados e inmutabilidad =='

rollback;

\echo '== TODAS LAS PRUEBAS LOCALES DE CONTENIDO OK =='
