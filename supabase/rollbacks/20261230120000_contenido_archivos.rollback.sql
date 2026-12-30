-- Rollback de la migración N: tablas de archivos y variantes de imagen
-- Ejecutar sobre una base donde esté aplicada la migración 20261230120000.
-- Orden inverso: tablas dependientes primero.

set local lock_timeout = '10s';
set local statement_timeout = '120s';

-- 1. Drop tabla de variantes de imagen (depende de contenido_archivos)
drop table if exists public.contenido_imagenes_variantes;

-- 2. Drop tabla de archivos
drop table if exists public.contenido_archivos;

-- 3. Opcional: los enums tipo_archivo y estado_archivo pueden mantenerse
--    si otras migraciones los usan, o droparlos si quedan órfanos.
--    Comentar/descomentar según sea necesario.

-- drop type if exists public.estado_archivo;
-- drop type if exists public.tipo_archivo;
