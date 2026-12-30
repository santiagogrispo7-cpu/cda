-- Rollback manual de la migración M: publicaciones de contenido institucional.
--
-- Revierte únicamente los objetos creados por
-- `20261229120000_contenido_publicaciones.sql`. No ejecutar en remoto sin
-- aprobación. Aplicar dentro de una transacción. El historial de auditoría y
-- las publicaciones se eliminan junto con las tablas; si se necesita conservar
-- información, hacer un backup previo.

begin;

-- 1. RPC públicas y helper que depende del tipo compuesto de la tabla.
drop function if exists public.despublicar_contenido(uuid);
drop function if exists public.publicar_contenido(uuid, timestamptz);
drop function if exists public.actualizar_contenido(uuid, jsonb);
drop function if exists public.crear_contenido(jsonb);

drop function if exists private.contenido_admin_json(public.contenido_publicaciones);
drop function if exists private.normalizar_datos_contenido(jsonb, boolean);
drop function if exists private.leer_texto_contenido(jsonb, text, text, integer, boolean);
drop function if exists private.exigir_gestion_contenido();

-- 2. Vista, tablas (eliminan sus triggers) y luego funciones de trigger.
drop view if exists public.contenido_publico;
drop table if exists public.contenido_eventos;
drop table if exists public.contenido_publicaciones;

drop function if exists private.proteger_contenido_eventos();
drop function if exists private.auditar_contenido_publicacion();
drop function if exists private.preparar_contenido_publicacion();

-- 3. Tipos.
drop type if exists public.accion_contenido;
drop type if exists public.estado_contenido;
drop type if exists public.tipo_contenido;

commit;
