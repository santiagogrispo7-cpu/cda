-- Migración N: tablas de archivos y variantes de imagen para contenido institucional
-- Posterior a la migración M (20261229120000).
-- No modifica migraciones anteriores, no toca datos existentes.
-- Etapa 2: almacenamiento privado y carga de imágenes/documentos.
--
-- Crea la estructura para que administradores autorizados puedan subir
-- fotografías y documentos PDF, asociarlos a publicaciones, y entregarlos
-- públicamente solo cuando la publicación esté publicada y vigente.
--
-- Revisar y aplicar manualmente con backup previo. No ejecutar en remoto sin
-- aprobación. Aplicar dentro de una transacción (por ejemplo, con
-- `psql --single-transaction` o el ejecutor de migraciones).

set local lock_timeout = '10s';
set local statement_timeout = '120s';

-- 1. Tabla de archivos almacenados en buckets privados de Supabase Storage.
--    Nunca se exponen rutas internas ni nombres originales al cliente.
create table public.contenido_archivos (
  id uuid primary key default gen_random_uuid(),
  tipo public.tipo_archivo not null,
  nombre_original text not null,
  mime_real text not null,
  tamanio_bytes bigint not null,
  hash_sha256 text not null,
  estado public.estado_archivo not null default 'activo',
  usuario_por uuid not null references auth.users (id) on delete restrict,
  creado_en timestamptz not null default clock_timestamp(),
  constraint contenido_archivos_tipo_check check (tipo in ('imagen','documento')),
  constraint contenido_archivos_mime_check check (
    mime_real in (
      'image/jpeg',
      'image/png',
      'image/webp',
      'application/pdf'
    )
  ),
  constraint contenido_archivos_tamanio_check check (tamanio_bytes > 0),
  constraint contenido_archivos_hash_check check (char_length(hash_sha256) = 64),
  constraint contenido_archivos_estado_check check (
    estado in ('activo','eliminado')
  )
);

-- Enums utilizados por esta migración (si no existen aún por la M):
do $$
begin
  perform 1; -- placeholder: enums ya creados por migración M
end;
$$;

-- 2. Tabla de variantes de imagen (WebP a diferentes tamaños)
--    Una publicación puede tener hasta 10 imágenes, una principal.
create table public.contenido_imagenes_variantes (
  id bigint generated always as identity primary key,
  archivo_uuid uuid not null
    references public.contenido_archivos (id) on delete cascade,
  publicacion_id uuid not null
    references public.contenido_publicaciones (id) on delete restrict,
  tamanio_px text not null, -- formato "WxH" ej: "480x270", "1200x628", "1920x1080"
  url_almacenamiento text not null, -- ruta privada en Storage (UUID-based)
  es_principal boolean not null default false,
  constraint contenido_imagenes_variantes_tamanio_check
    check (tamanio_px ~ '^\d+x\d+$'),
  constraint contenido_imagenes_variantes_es_principal_uniq
    unique (publicacion_id) where (es_principal = true),
  constraint contenido_imagenes_variantes_max_imgs_per_publicacion
    check (
      -- subquery: max 10 images per publication with es_principal=false or principal included count
      -- Aplicación en capa RPC/servicio; aquí solo esquema básico
      true
    )
);

-- 3. Restricciones y comentarios
comment on table public.contenido_archivos is 'Archivos (imágenes/PDF) subidos por admins. Almacenamiento en buckets privados Supabase. Solo lectura controlada vía endpoint /api/contenido/archivo/:uuid.';
comment on column public.contenido_archivos.tipo is 'Tipo: "imagen" o "documento" (PDF)';
comment on column public.contenido_archivos.mime_real is 'MIME real validado, nunca confiable el Content-Type del cliente';
comment on column public.contenido_archivos.hash_sha256 'Hash SHA-256 del archivo físico para integridad';
comment on table public.contenido_imagenes_variantes is 'Variantes WebP generadas para cada imagen subida. Una por publicación puede ser "principal". Límite 10 imágenes / 5 PDF por publicación aplicado en RPC/servicio.';

-- 4. Índices para rendimiento de consultas
create index contenido_archivos_tipo_idx
  on public.contenido_archivos (tipo);
create index contenido_archivos_usuario_idx
  on public.contenido_archivos (usuario_por);
create index contenido_archivos_estado_idx
  on public.contenido_archivos (estado);
create index contenido_imagenes_variantes_publicacion_idx
  on public.contenido_imagenes_variantes (publicacion_id);
create index contenido_imagenes_variantes_archivo_idx
  on public.contenido_imagenes_variantes (archivo_uuid);

-- 5. Rollback: deshacer todos los objetos creados en esta migración
--    Ejecutar con: psql --single-transaction -f rollback_20261230120000.contenido_archivos.sql
--    Orden inverso de dependencias.

-- revert: drop table if exists public.contenido_imagenes_variantes;
-- revert: drop table if exists public.contenido_archivos;
