-- Migración M: publicaciones de contenido institucional y su historial.
--
-- Requiere las migraciones A–L aplicadas. No modifica migraciones anteriores,
-- no toca datos existentes y no incluye archivos, imágenes ni videos (Etapa 1).
--
-- Crea el modelo de publicaciones (noticias, eventos, fiestas, novedades y
-- publicidades), su historial inmutable de auditoría, la vista pública
-- `contenido_publico`, RLS de solo lectura pública + gestión administrativa y
-- RPC autorizadas para crear, editar, publicar y despublicar. Toda escritura
-- pasa por los triggers de normalización/auditoría; solo `admin_general` y
-- `admin_contenido` pueden gestionar contenido. Los borradores y las
-- publicaciones futuras o vencidas nunca se exponen al público.
--
-- Revisar y aplicar manualmente con backup previo. No ejecutar en remoto sin
-- aprobación. Aplicar dentro de una transacción (por ejemplo, con
-- `psql --single-transaction` o el ejecutor de migraciones).

set local lock_timeout = '10s';
set local statement_timeout = '120s';

-- 1. Tipos de contenido, estado de publicación y acciones auditables.
create type public.tipo_contenido as enum (
  'noticia',
  'evento',
  'fiesta',
  'novedad',
  'publicidad'
);

create type public.estado_contenido as enum ('borrador', 'publicado');

create type public.accion_contenido as enum (
  'creado',
  'editado',
  'publicado',
  'despublicado'
);

-- 2. Publicaciones. El estado se deriva de reglas y solo cambia mediante las
-- RPC de publicación/despublicación; los campos específicos de cada tipo se
-- normalizan en el trigger y se validan con restricciones.
create table public.contenido_publicaciones (
  id uuid primary key default gen_random_uuid(),
  tipo public.tipo_contenido not null,
  titulo text not null,
  resumen text not null,
  cuerpo text not null,
  estado public.estado_contenido not null default 'borrador',
  publicado_en timestamptz,
  publicado_hasta timestamptz,
  fecha_evento date,
  hora_evento time,
  lugar text,
  enlace_externo text,
  creado_por uuid not null references auth.users (id) on delete restrict,
  creado_en timestamptz not null default clock_timestamp(),
  actualizado_por uuid not null references auth.users (id) on delete restrict,
  actualizado_en timestamptz not null default clock_timestamp(),
  constraint contenido_publicaciones_titulo_check check (
    titulo = btrim(titulo) and char_length(titulo) between 1 and 200
  ),
  constraint contenido_publicaciones_resumen_check check (
    resumen = btrim(resumen) and char_length(resumen) between 1 and 500
  ),
  constraint contenido_publicaciones_cuerpo_check check (
    cuerpo = btrim(cuerpo) and char_length(cuerpo) between 1 and 10000
  ),
  constraint contenido_publicaciones_lugar_check check (
    lugar is null or (lugar = btrim(lugar) and char_length(lugar) between 1 and 200)
  ),
  constraint contenido_publicaciones_enlace_externo_check check (
    enlace_externo is null
    or (
      tipo = 'publicidad'::public.tipo_contenido
      and char_length(enlace_externo) <= 500
      and enlace_externo ~* '^https?://[^[:space:]]+$'
    )
  ),
  constraint contenido_publicaciones_tipo_campos_check check (
    (
      tipo in ('evento'::public.tipo_contenido, 'fiesta'::public.tipo_contenido)
      and fecha_evento is not null
      and enlace_externo is null
    )
    or (
      tipo = 'publicidad'::public.tipo_contenido
      and fecha_evento is null
      and hora_evento is null
      and lugar is null
    )
    or (
      tipo in ('noticia'::public.tipo_contenido, 'novedad'::public.tipo_contenido)
      and fecha_evento is null
      and hora_evento is null
      and lugar is null
      and enlace_externo is null
    )
  ),
  constraint contenido_publicaciones_publicacion_check check (
    (
      estado = 'borrador'::public.estado_contenido
      and publicado_en is null
      and publicado_hasta is null
    )
    or (
      estado = 'publicado'::public.estado_contenido
      and publicado_en is not null
      and (publicado_hasta is null or publicado_hasta > publicado_en)
    )
  )
);

-- Índices para listados administrativos, filtros de tipo y lectura pública
-- de publicaciones vigentes.
create index contenido_publicaciones_tipo_estado_publicado_idx
  on public.contenido_publicaciones (tipo, estado, publicado_en desc);
create index contenido_publicaciones_publicacion_vigencia_idx
  on public.contenido_publicaciones (estado, publicado_en, publicado_hasta);
create index contenido_publicaciones_tipo_fecha_evento_idx
  on public.contenido_publicaciones (tipo, fecha_evento, publicado_en desc);
create index contenido_publicaciones_creado_por_idx
  on public.contenido_publicaciones (creado_por);
create index contenido_publicaciones_actualizado_por_idx
  on public.contenido_publicaciones (actualizado_por);

-- 3. Historial de auditoría inmutable. Guarda actor, acción, publicación
-- afectada, instante y un detalle mínimo sin duplicar el contenido.
create table public.contenido_eventos (
  id bigint generated always as identity primary key,
  publicacion_id uuid not null
    references public.contenido_publicaciones (id) on delete restrict,
  accion public.accion_contenido not null,
  actor_user_id uuid not null references auth.users (id) on delete restrict,
  detalle jsonb not null default '{}'::jsonb,
  creado_en timestamptz not null default clock_timestamp(),
  constraint contenido_eventos_detalle_objeto_check check (
    jsonb_typeof(detalle) = 'object'
  )
);

create index contenido_eventos_publicacion_idx
  on public.contenido_eventos (publicacion_id, creado_en, id);
create index contenido_eventos_actor_idx
  on public.contenido_eventos (actor_user_id);

-- 4. Vista pública con proyección explícita de campos públicos. Se ejecuta con
-- los privilegios del consultante para que la RLS de la tabla base siga
-- aplicando. `hora_evento` se expone como texto `HH24:MI`.
create view public.contenido_publico
with (security_invoker = true)
as
select
  p.id,
  p.tipo,
  p.titulo,
  p.resumen,
  p.cuerpo,
  p.publicado_en,
  p.fecha_evento,
  to_char(p.hora_evento, 'HH24:MI') as hora_evento,
  p.lugar,
  p.enlace_externo
from public.contenido_publicaciones p
where p.estado = 'publicado'::public.estado_contenido
  and p.publicado_en <= now()
  and (p.publicado_hasta is null or p.publicado_hasta > now());

-- 5. Funciones privadas de autorización, normalización y serialización.
create or replace function private.exigir_gestion_contenido()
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
    or public.puede_gestionar_contenido() is not true
  then
    raise exception 'No autorizado para gestionar contenido.'
      using errcode = '42501';
  end if;
end;
$$;

-- Lee un texto JSON opcional u obligatorio, lo recorta y valida su largo.
create or replace function private.leer_texto_contenido(
  p_datos jsonb,
  p_campo text,
  p_sujeto text,
  p_max integer,
  p_obligatorio boolean
)
returns text
language plpgsql
immutable
security invoker
set search_path = ''
as $$
declare
  v_valor jsonb;
  v_texto text;
begin
  if not (p_datos ? p_campo) or jsonb_typeof(p_datos -> p_campo) = 'null' then
    if p_obligatorio then
      raise exception '% es obligatorio.', p_sujeto using errcode = '22023';
    end if;
    return null;
  end if;

  v_valor := p_datos -> p_campo;

  if jsonb_typeof(v_valor) is distinct from 'string' then
    if p_obligatorio then
      raise exception '% es obligatorio.', p_sujeto using errcode = '22023';
    end if;
    raise exception '% es inválido.', p_sujeto using errcode = '22023';
  end if;

  v_texto := btrim(v_valor #>> '{}');

  if v_texto = '' then
    if p_obligatorio then
      raise exception '% es obligatorio.', p_sujeto using errcode = '22023';
    end if;
    return null;
  end if;

  if char_length(v_texto) > p_max then
    raise exception '% admite hasta % caracteres.', p_sujeto, p_max
      using errcode = '22023';
  end if;

  return v_texto;
end;
$$;

-- Valida las claves permitidas, tipos, largos, combinaciones por tipo y fechas.
-- Devuelve un objeto JSON normalizado. Los campos de otros tipos se rechazan
-- explícitamente para dar un error claro; el trigger además normaliza a null
-- cualquier campo irrelevante antes de llegar a las restricciones.
create or replace function private.normalizar_datos_contenido(
  p_datos jsonb,
  p_permitir_publicado_hasta boolean
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_claves_permitidas text[];
  v_clave_invalida text;
  v_tipo text;
  v_titulo text;
  v_resumen text;
  v_cuerpo text;
  v_fecha_texto text;
  v_fecha date;
  v_hora_texto text;
  v_hora time;
  v_lugar text;
  v_enlace text;
  v_hasta_texto text;
  v_hasta timestamptz;
  v_resultado jsonb;
begin
  if p_datos is null or jsonb_typeof(p_datos) is distinct from 'object' then
    raise exception 'Los datos del contenido son inválidos.'
      using errcode = '22023';
  end if;

  if p_permitir_publicado_hasta then
    v_claves_permitidas := array[
      'tipo',
      'titulo',
      'resumen',
      'cuerpo',
      'fecha_evento',
      'hora_evento',
      'lugar',
      'enlace_externo',
      'publicado_hasta'
    ];
  else
    v_claves_permitidas := array[
      'tipo',
      'titulo',
      'resumen',
      'cuerpo',
      'fecha_evento',
      'hora_evento',
      'lugar',
      'enlace_externo'
    ];
  end if;

  select k
  into v_clave_invalida
  from jsonb_object_keys(p_datos) as claves(k)
  where not (k = any (v_claves_permitidas))
  limit 1;

  if v_clave_invalida is not null then
    if v_clave_invalida = 'estado' then
      raise exception 'El estado se modifica publicando o despublicando la publicación.'
        using errcode = '22023';
    end if;
    if v_clave_invalida = 'publicado_hasta' then
      raise exception 'La fecha de finalización solo se define al publicar.'
        using errcode = '22023';
    end if;
    raise exception 'Los datos del contenido contienen campos no permitidos.'
      using errcode = '22023';
  end if;

  if not (p_datos ? 'tipo')
    or jsonb_typeof(p_datos -> 'tipo') is distinct from 'string'
  then
    raise exception 'El tipo de contenido es inválido.' using errcode = '22023';
  end if;

  v_tipo := btrim(p_datos ->> 'tipo');

  if v_tipo not in ('noticia', 'evento', 'fiesta', 'novedad', 'publicidad') then
    raise exception 'El tipo de contenido es inválido.' using errcode = '22023';
  end if;

  v_titulo := private.leer_texto_contenido(
    p_datos, 'titulo', 'El título', 200, true
  );
  v_resumen := private.leer_texto_contenido(
    p_datos, 'resumen', 'El resumen', 500, true
  );
  v_cuerpo := private.leer_texto_contenido(
    p_datos, 'cuerpo', 'El cuerpo', 10000, true
  );
  v_lugar := private.leer_texto_contenido(
    p_datos, 'lugar', 'El lugar', 200, false
  );
  v_enlace := private.leer_texto_contenido(
    p_datos, 'enlace_externo', 'El enlace externo', 500, false
  );

  v_fecha := null;
  if p_datos ? 'fecha_evento'
    and jsonb_typeof(p_datos -> 'fecha_evento') <> 'null'
  then
    if jsonb_typeof(p_datos -> 'fecha_evento') is distinct from 'string' then
      raise exception 'La fecha del evento es inválida.' using errcode = '22023';
    end if;
    v_fecha_texto := btrim(p_datos ->> 'fecha_evento');
    if v_fecha_texto <> '' then
      if v_fecha_texto !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
        raise exception 'La fecha del evento es inválida.'
          using errcode = '22023';
      end if;
      begin
        v_fecha := v_fecha_texto::date;
      exception
        when others then
          raise exception 'La fecha del evento es inválida.'
            using errcode = '22023';
      end;
    end if;
  end if;

  v_hora := null;
  if p_datos ? 'hora_evento'
    and jsonb_typeof(p_datos -> 'hora_evento') <> 'null'
  then
    if jsonb_typeof(p_datos -> 'hora_evento') is distinct from 'string' then
      raise exception 'La hora del evento es inválida.' using errcode = '22023';
    end if;
    v_hora_texto := btrim(p_datos ->> 'hora_evento');
    if v_hora_texto <> '' then
      if v_hora_texto !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
        raise exception 'La hora del evento es inválida.'
          using errcode = '22023';
      end if;
      v_hora := (v_hora_texto || ':00')::time;
    end if;
  end if;

  if v_tipo in ('evento', 'fiesta') then
    if v_fecha is null then
      raise exception 'La fecha del evento es obligatoria.'
        using errcode = '22023';
    end if;
    if v_enlace is not null then
      raise exception 'El enlace externo solo aplica a publicidades.'
        using errcode = '22023';
    end if;
  elsif v_tipo = 'publicidad' then
    if v_fecha is not null or v_hora is not null or v_lugar is not null then
      raise exception 'La fecha, la hora y el lugar solo aplican a eventos y fiestas.'
        using errcode = '22023';
    end if;
    if v_enlace is not null and v_enlace !~* '^https?://[^[:space:]]+$' then
      raise exception 'El enlace externo debe ser una URL válida (http o https).'
        using errcode = '22023';
    end if;
  else
    if v_fecha is not null then
      raise exception 'La fecha del evento solo aplica a eventos y fiestas.'
        using errcode = '22023';
    end if;
    if v_hora is not null then
      raise exception 'La hora del evento solo aplica a eventos y fiestas.'
        using errcode = '22023';
    end if;
    if v_lugar is not null then
      raise exception 'El lugar solo aplica a eventos y fiestas.'
        using errcode = '22023';
    end if;
    if v_enlace is not null then
      raise exception 'El enlace externo solo aplica a publicidades.'
        using errcode = '22023';
    end if;
  end if;

  v_resultado := jsonb_build_object(
    'tipo', v_tipo,
    'titulo', v_titulo,
    'resumen', v_resumen,
    'cuerpo', v_cuerpo,
    'fecha_evento',
      case when v_fecha is null then null else to_char(v_fecha, 'YYYY-MM-DD') end,
    'hora_evento',
      case when v_hora is null then null else to_char(v_hora, 'HH24:MI') end,
    'lugar', v_lugar,
    'enlace_externo', v_enlace
  );

  if p_permitir_publicado_hasta and p_datos ? 'publicado_hasta' then
    if jsonb_typeof(p_datos -> 'publicado_hasta') = 'null' then
      v_resultado := v_resultado
        || jsonb_build_object('publicado_hasta', null);
    elsif jsonb_typeof(p_datos -> 'publicado_hasta') = 'string' then
      v_hasta_texto := btrim(p_datos ->> 'publicado_hasta');
      if v_hasta_texto = '' then
        v_resultado := v_resultado
          || jsonb_build_object('publicado_hasta', null);
      else
        begin
          v_hasta := v_hasta_texto::timestamptz;
        exception
          when others then
            raise exception 'La fecha de finalización no es válida.'
              using errcode = '22023';
        end;
        v_resultado := v_resultado
          || jsonb_build_object('publicado_hasta', to_jsonb(v_hasta));
      end if;
    else
      raise exception 'La fecha de finalización no es válida.'
        using errcode = '22023';
    end if;
  end if;

  return v_resultado;
end;
$$;

create or replace function private.contenido_admin_json(
  p_publicacion public.contenido_publicaciones
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_publicacion.id,
    'tipo', p_publicacion.tipo,
    'titulo', p_publicacion.titulo,
    'resumen', p_publicacion.resumen,
    'cuerpo', p_publicacion.cuerpo,
    'estado', p_publicacion.estado,
    'publicado_en', p_publicacion.publicado_en,
    'publicado_hasta', p_publicacion.publicado_hasta,
    'fecha_evento', p_publicacion.fecha_evento,
    'hora_evento',
      case
        when p_publicacion.hora_evento is null then null
        else to_char(p_publicacion.hora_evento, 'HH24:MI')
      end,
    'lugar', p_publicacion.lugar,
    'enlace_externo', p_publicacion.enlace_externo,
    'creado_por', p_publicacion.creado_por,
    'creado_en', p_publicacion.creado_en,
    'actualizado_por', p_publicacion.actualizado_por,
    'actualizado_en', p_publicacion.actualizado_en
  );
$$;

-- 6. Triggers de normalización, autoría, timestamps y auditoría.
create or replace function private.preparar_contenido_publicacion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_ahora timestamptz := clock_timestamp();
begin
  perform private.exigir_gestion_contenido();

  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'No autorizado para gestionar contenido.'
      using errcode = '42501';
  end if;

  new.titulo := btrim(coalesce(new.titulo, ''));
  new.resumen := btrim(coalesce(new.resumen, ''));
  new.cuerpo := btrim(coalesce(new.cuerpo, ''));
  new.lugar := nullif(btrim(coalesce(new.lugar, '')), '');
  new.enlace_externo := nullif(btrim(coalesce(new.enlace_externo, '')), '');

  if new.tipo in ('evento'::public.tipo_contenido, 'fiesta'::public.tipo_contenido) then
    new.enlace_externo := null;
  else
    new.fecha_evento := null;
    new.hora_evento := null;
    new.lugar := null;
    if new.tipo <> 'publicidad'::public.tipo_contenido then
      new.enlace_externo := null;
    end if;
  end if;

  if tg_op = 'INSERT' then
    new.creado_por := v_uid;
    new.actualizado_por := v_uid;
    new.creado_en := v_ahora;
    new.actualizado_en := v_ahora;

    if new.estado = 'borrador'::public.estado_contenido then
      new.publicado_en := null;
      new.publicado_hasta := null;
    else
      new.publicado_en := v_ahora;
      if new.publicado_hasta is not null and new.publicado_hasta <= v_ahora then
        raise exception 'La fecha de finalización debe ser posterior a la fecha de publicación.'
          using errcode = '22023';
      end if;
    end if;
  else
    new.id := old.id;
    new.creado_por := old.creado_por;
    new.creado_en := old.creado_en;
    new.actualizado_por := v_uid;
    new.actualizado_en := v_ahora;

    if new.estado = 'borrador'::public.estado_contenido then
      new.publicado_en := null;
      new.publicado_hasta := null;
    elsif old.estado = 'publicado'::public.estado_contenido then
      new.publicado_en := old.publicado_en;
      if new.publicado_hasta is not null
        and (
          old.publicado_en is null
          or new.publicado_hasta <= old.publicado_en
        )
      then
        raise exception 'La fecha de finalización debe ser posterior a la fecha de publicación.'
          using errcode = '22023';
      end if;
    else
      new.publicado_en := v_ahora;
      if new.publicado_hasta is not null and new.publicado_hasta <= v_ahora then
        raise exception 'La fecha de finalización debe ser posterior a la fecha de publicación.'
          using errcode = '22023';
      end if;
    end if;
  end if;

  return new;
end;
$$;

create or replace function private.auditar_contenido_publicacion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_campos text[] := array[]::text[];
  v_ahora timestamptz;
begin
  perform private.exigir_gestion_contenido();

  if v_actor is null then
    raise exception 'No autorizado para gestionar contenido.'
      using errcode = '42501';
  end if;

  v_ahora := clock_timestamp();

  if tg_op = 'INSERT' then
    insert into public.contenido_eventos (
      publicacion_id,
      accion,
      actor_user_id,
      detalle,
      creado_en
    )
    values (
      new.id,
      'creado'::public.accion_contenido,
      v_actor,
      jsonb_build_object('tipo', new.tipo::text),
      v_ahora
    );

    if new.estado = 'publicado'::public.estado_contenido then
      insert into public.contenido_eventos (
        publicacion_id,
        accion,
        actor_user_id,
        detalle,
        creado_en
      )
      values (
        new.id,
        'publicado'::public.accion_contenido,
        v_actor,
        case
          when new.publicado_hasta is null then '{}'::jsonb
          else jsonb_build_object(
            'publicado_hasta', to_jsonb(new.publicado_hasta)
          )
        end,
        clock_timestamp()
      );
    end if;

    return new;
  end if;

  if old.tipo is distinct from new.tipo then
    v_campos := array_append(v_campos, 'tipo');
  end if;
  if old.titulo is distinct from new.titulo then
    v_campos := array_append(v_campos, 'titulo');
  end if;
  if old.resumen is distinct from new.resumen then
    v_campos := array_append(v_campos, 'resumen');
  end if;
  if old.cuerpo is distinct from new.cuerpo then
    v_campos := array_append(v_campos, 'cuerpo');
  end if;
  if old.fecha_evento is distinct from new.fecha_evento then
    v_campos := array_append(v_campos, 'fecha_evento');
  end if;
  if old.hora_evento is distinct from new.hora_evento then
    v_campos := array_append(v_campos, 'hora_evento');
  end if;
  if old.lugar is distinct from new.lugar then
    v_campos := array_append(v_campos, 'lugar');
  end if;
  if old.enlace_externo is distinct from new.enlace_externo then
    v_campos := array_append(v_campos, 'enlace_externo');
  end if;
  if old.estado = 'publicado'::public.estado_contenido
    and new.estado = 'publicado'::public.estado_contenido
    and old.publicado_hasta is distinct from new.publicado_hasta
  then
    v_campos := array_append(v_campos, 'publicado_hasta');
  end if;

  if cardinality(v_campos) > 0 then
    insert into public.contenido_eventos (
      publicacion_id,
      accion,
      actor_user_id,
      detalle,
      creado_en
    )
    values (
      new.id,
      'editado'::public.accion_contenido,
      v_actor,
      jsonb_build_object('campos', to_jsonb(v_campos)),
      v_ahora
    );
  end if;

  if old.estado = 'borrador'::public.estado_contenido
    and new.estado = 'publicado'::public.estado_contenido
  then
    insert into public.contenido_eventos (
      publicacion_id,
      accion,
      actor_user_id,
      detalle,
      creado_en
    )
    values (
      new.id,
      'publicado'::public.accion_contenido,
      v_actor,
      case
        when new.publicado_hasta is null then '{}'::jsonb
        else jsonb_build_object(
          'publicado_hasta', to_jsonb(new.publicado_hasta)
        )
      end,
      clock_timestamp()
    );
  elsif old.estado = 'publicado'::public.estado_contenido
    and new.estado = 'borrador'::public.estado_contenido
  then
    insert into public.contenido_eventos (
      publicacion_id,
      accion,
      actor_user_id,
      detalle,
      creado_en
    )
    values (
      new.id,
      'despublicado'::public.accion_contenido,
      v_actor,
      '{}'::jsonb,
      clock_timestamp()
    );
  end if;

  return new;
end;
$$;

create or replace function private.proteger_contenido_eventos()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception 'El historial de contenido es inmutable'
    using errcode = '42501';
end;
$$;

create trigger preparar_contenido_publicacion
  before insert or update on public.contenido_publicaciones
  for each row
  execute function private.preparar_contenido_publicacion();

create trigger auditar_contenido_publicacion
  after insert or update on public.contenido_publicaciones
  for each row
  execute function private.auditar_contenido_publicacion();

create trigger proteger_contenido_eventos
  before update or delete on public.contenido_eventos
  for each row
  execute function private.proteger_contenido_eventos();

-- 7. RLS y privilegios mínimos.
alter table public.contenido_publicaciones enable row level security;
alter table public.contenido_eventos enable row level security;

revoke all on table public.contenido_publicaciones
  from public, anon, authenticated, service_role;
revoke all on table public.contenido_eventos
  from public, anon, authenticated, service_role;
revoke all on table public.contenido_publico
  from public, anon, authenticated, service_role;
revoke all on sequence public.contenido_eventos_id_seq
  from public, anon, authenticated, service_role;

-- Los administradores autorizados pueden leer y escribir publicaciones a
-- través de RLS (las RPC siguen siendo la vía normal de escritura). `anon`
-- solo recibe SELECT por columna sobre la proyección pública.
grant select, insert, update on table public.contenido_publicaciones
  to authenticated;
grant select on table public.contenido_eventos
  to authenticated;
grant select on table public.contenido_publico
  to anon, authenticated;
grant select (
  id,
  tipo,
  titulo,
  resumen,
  cuerpo,
  estado,
  publicado_en,
  publicado_hasta,
  fecha_evento,
  hora_evento,
  lugar,
  enlace_externo
) on table public.contenido_publicaciones
  to anon;

create policy "contenido_publicaciones_select_publico"
  on public.contenido_publicaciones
  for select
  to anon, authenticated
  using (
    estado = 'publicado'::public.estado_contenido
    and publicado_en <= now()
    and (publicado_hasta is null or publicado_hasta > now())
  );

create policy "contenido_publicaciones_select_gestion"
  on public.contenido_publicaciones
  for select
  to authenticated
  using (
    public.puede_gestionar_contenido()
    and not public.sesion_es_recuperacion()
    and not public.acceso_administrativo_bloqueado()
  );

create policy "contenido_publicaciones_insert_gestion"
  on public.contenido_publicaciones
  for insert
  to authenticated
  with check (
    public.puede_gestionar_contenido()
    and not public.sesion_es_recuperacion()
    and not public.acceso_administrativo_bloqueado()
  );

create policy "contenido_publicaciones_update_gestion"
  on public.contenido_publicaciones
  for update
  to authenticated
  using (
    public.puede_gestionar_contenido()
    and not public.sesion_es_recuperacion()
    and not public.acceso_administrativo_bloqueado()
  )
  with check (
    public.puede_gestionar_contenido()
    and not public.sesion_es_recuperacion()
    and not public.acceso_administrativo_bloqueado()
  );

create policy "contenido_eventos_select_gestion"
  on public.contenido_eventos
  for select
  to authenticated
  using (
    public.puede_gestionar_contenido()
    and not public.sesion_es_recuperacion()
    and not public.acceso_administrativo_bloqueado()
  );

-- 8. RPC de gestión. Todas son SECURITY DEFINER con search_path vacío y
-- validan al llamante antes de operar.
create or replace function public.crear_contenido(p_datos jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_datos jsonb;
  v_fila public.contenido_publicaciones%rowtype;
begin
  perform private.exigir_gestion_contenido();
  v_datos := private.normalizar_datos_contenido(p_datos, false);

  insert into public.contenido_publicaciones (
    tipo,
    titulo,
    resumen,
    cuerpo,
    estado,
    fecha_evento,
    hora_evento,
    lugar,
    enlace_externo
  )
  values (
    (v_datos ->> 'tipo')::public.tipo_contenido,
    v_datos ->> 'titulo',
    v_datos ->> 'resumen',
    v_datos ->> 'cuerpo',
    'borrador'::public.estado_contenido,
    (v_datos ->> 'fecha_evento')::date,
    (v_datos ->> 'hora_evento')::time,
    v_datos ->> 'lugar',
    v_datos ->> 'enlace_externo'
  )
  returning * into v_fila;

  return private.contenido_admin_json(v_fila);
end;
$$;

create or replace function public.actualizar_contenido(
  p_id uuid,
  p_datos jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_datos jsonb;
  v_actual public.contenido_publicaciones%rowtype;
  v_fila public.contenido_publicaciones%rowtype;
  v_hasta timestamptz;
begin
  perform private.exigir_gestion_contenido();
  v_datos := private.normalizar_datos_contenido(p_datos, true);

  if p_id is null then
    raise exception 'La publicación no existe.' using errcode = 'P0002';
  end if;

  select *
  into v_actual
  from public.contenido_publicaciones
  where id = p_id
  for update;

  if not found then
    raise exception 'La publicación no existe.' using errcode = 'P0002';
  end if;

  if (p_datos ? 'publicado_hasta') and v_actual.estado <> 'publicado' then
    raise exception 'Solo una publicación publicada puede tener fecha de finalización.'
      using errcode = '22023';
  end if;

  if p_datos ? 'publicado_hasta' then
    v_hasta := (v_datos ->> 'publicado_hasta')::timestamptz;
  else
    v_hasta := v_actual.publicado_hasta;
  end if;

  update public.contenido_publicaciones
  set
    tipo = (v_datos ->> 'tipo')::public.tipo_contenido,
    titulo = v_datos ->> 'titulo',
    resumen = v_datos ->> 'resumen',
    cuerpo = v_datos ->> 'cuerpo',
    fecha_evento = (v_datos ->> 'fecha_evento')::date,
    hora_evento = (v_datos ->> 'hora_evento')::time,
    lugar = v_datos ->> 'lugar',
    enlace_externo = v_datos ->> 'enlace_externo',
    publicado_hasta = v_hasta
  where id = p_id
  returning * into v_fila;

  return private.contenido_admin_json(v_fila);
end;
$$;

create or replace function public.publicar_contenido(
  p_id uuid,
  p_publicado_hasta timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actual public.contenido_publicaciones%rowtype;
  v_fila public.contenido_publicaciones%rowtype;
  v_ahora timestamptz;
begin
  perform private.exigir_gestion_contenido();

  if p_id is null then
    raise exception 'La publicación no existe.' using errcode = 'P0002';
  end if;

  select *
  into v_actual
  from public.contenido_publicaciones
  where id = p_id
  for update;

  if not found then
    raise exception 'La publicación no existe.' using errcode = 'P0002';
  end if;

  if v_actual.estado = 'publicado' then
    raise exception 'La publicación ya está publicada.' using errcode = 'P0001';
  end if;

  v_ahora := clock_timestamp();

  if p_publicado_hasta is not null and p_publicado_hasta <= v_ahora then
    raise exception 'La fecha de finalización debe ser posterior al momento actual.'
      using errcode = '22023';
  end if;

  update public.contenido_publicaciones
  set
    estado = 'publicado'::public.estado_contenido,
    publicado_hasta = p_publicado_hasta
  where id = p_id
  returning * into v_fila;

  return private.contenido_admin_json(v_fila);
end;
$$;

create or replace function public.despublicar_contenido(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actual public.contenido_publicaciones%rowtype;
  v_fila public.contenido_publicaciones%rowtype;
begin
  perform private.exigir_gestion_contenido();

  if p_id is null then
    raise exception 'La publicación no existe.' using errcode = 'P0002';
  end if;

  select *
  into v_actual
  from public.contenido_publicaciones
  where id = p_id
  for update;

  if not found then
    raise exception 'La publicación no existe.' using errcode = 'P0002';
  end if;

  if v_actual.estado <> 'publicado' then
    raise exception 'La publicación ya es un borrador.' using errcode = 'P0001';
  end if;

  update public.contenido_publicaciones
  set estado = 'borrador'::public.estado_contenido
  where id = p_id
  returning * into v_fila;

  return private.contenido_admin_json(v_fila);
end;
$$;

-- 9. Privilegios mínimos de funciones.
revoke all on function private.exigir_gestion_contenido()
  from public, anon, authenticated, service_role;
revoke all on function private.leer_texto_contenido(jsonb, text, text, integer, boolean)
  from public, anon, authenticated, service_role;
revoke all on function private.normalizar_datos_contenido(jsonb, boolean)
  from public, anon, authenticated, service_role;
revoke all on function private.contenido_admin_json(public.contenido_publicaciones)
  from public, anon, authenticated, service_role;
revoke all on function private.preparar_contenido_publicacion()
  from public, anon, authenticated, service_role;
revoke all on function private.auditar_contenido_publicacion()
  from public, anon, authenticated, service_role;
revoke all on function private.proteger_contenido_eventos()
  from public, anon, authenticated, service_role;

revoke all on function public.crear_contenido(jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.actualizar_contenido(uuid, jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.publicar_contenido(uuid, timestamptz)
  from public, anon, authenticated, service_role;
revoke all on function public.despublicar_contenido(uuid)
  from public, anon, authenticated, service_role;

grant execute on function public.crear_contenido(jsonb) to authenticated;
grant execute on function public.actualizar_contenido(uuid, jsonb) to authenticated;
grant execute on function public.publicar_contenido(uuid, timestamptz) to authenticated;
grant execute on function public.despublicar_contenido(uuid) to authenticated;
