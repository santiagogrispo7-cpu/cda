# Estado de membresía separado del estado de solicitud

## Estado de la implementación

La etapa está implementada en el código de la aplicación y en la migración local
`supabase/migrations/20261225090000_estado_membresia.sql` (migración H). Requiere las migraciones
A–G aplicadas.

**Pendiente de aplicar y probar en vivo:** la migración H no se ejecutó en PostgreSQL ni en
Supabase durante esta tarea; no se tocaron datos reales ni `.env.local`. El SQL y la interfaz se
validaron con pruebas unitarias, de componentes y estáticas (ver *Pruebas*). Antes de usar la
funcionalidad contra una base real hay que aplicar la migración H con backup previo en un entorno
de prueba y verificar las RPC, RLS y la UI.

## Diagnóstico del esquema previo

- `public.socios.estado` es de tipo `public.estado_solicitud` (`pendiente`, `aprobada`,
  `rechazada`; `expirada` se agrega en `20261223090000_estado_expirada_enum.sql`). Representa
  únicamente el estado de la **solicitud de alta**.
- Antes de la migración H no existía columna, tabla, enum ni política RLS que representara el
  **estado de membresía** (`activa`, `inactiva`, `baja`).
- `public.socios.rol` es un campo legado (`rol_usuario`) y no es un estado de membresía.
- `public.socios_eventos` registra transiciones de `estado_solicitud`; sus columnas
  `estado_anterior`/`estado_nuevo` son del mismo enum de solicitud.
- `public.socios` solo permite `SELECT` a `authenticated` (propio o con
  `public.puede_gestionar_socios()`); no hay privilegios de `UPDATE`/`DELETE` para usuarios.

## Reglas de negocio

- El estado de membresía es `public.estado_membresia`: `activa`, `inactiva` o `baja`.
- La membresía es independiente del estado de solicitud. **La deuda de cuotas no cambia
  automáticamente el estado de membresía**; las cuotas y pagos todavía no están implementados.
- Solo las solicitudes `aprobada` tienen membresía. Las solicitudes `pendiente`, `rechazada` y
  `expirada` tienen `membresia_estado NULL` y la interfaz muestra «Sin membresía». La membresía
  nunca se deriva de `socios.estado`.
- Al aprobar una solicitud pendiente vigente y con correo confirmado, se actualiza
  `estado = 'aprobada'` y `membresia_estado = 'activa'` en el mismo `UPDATE`, con ambos eventos de
  auditoría en la misma transacción. Una solicitud vencida se marca `expirada` sin asignar
  membresía.
- Los socios existentes con solicitud `aprobada` se inicializan como `activa` en la migración H.
- Las transiciones administrativas permiten cualquier cambio entre estados distintos
  (`activa` ↔ `inactiva` ↔ `baja`), incluida la reactivación desde `baja`. El mismo estado se
  rechaza en base y en la UI.
- `inactiva` y `baja` exigen motivo no vacío (máximo 300 caracteres). `activa` admite motivo
  opcional.
- Cada cambio conserva en `public.socios_membresia_eventos`: fecha (`creado_en`), administrador
  responsable (`actor_user_id`/`actor_tipo`), estado anterior, estado nuevo y motivo. Los eventos
  automáticos o sin revisor usan `actor_tipo = 'sistema'`.

## Modelo de datos (migración H)

### Tipo, columnas y restricciones

```sql
create type public.estado_membresia as enum ('activa', 'inactiva', 'baja');

alter table public.socios
  add column membresia_estado public.estado_membresia,
  add column membresia_actualizada_en timestamptz,
  add column membresia_actualizada_por uuid references auth.users (id) on delete set null;
```

- `membresia_estado` es nullable: `NULL` significa que la solicitud todavía no tiene membresía.
- `socios_membresia_solo_aprobada`: `membresia_estado is null or estado = 'aprobada'`.
- `socios_membresia_aprobada_completa`: `(estado = 'aprobada') = (membresia_estado is not null)`;
  toda solicitud aprobada tiene membresía y ninguna otra la tiene.
- `socios_membresia_actualizacion_coherente`: exige que, si no hay membresía, los tres campos de
  membresía sean nulos; si hay membresía, exige `membresia_actualizada_en` no nula (el responsable
  puede quedar nulo si la cuenta fue eliminada o si el backfill no tenía revisor).
- Índice `socios_membresia_estado_idx` sobre `public.socios (membresia_estado)`.

### Backfill

La migración inicializa como `activa` solo las filas con `estado = 'aprobada'`, tomando
`coalesce(revisado_en, updated_at, created_at)` como fecha y `revisado_por` como responsable, e
inserta un evento de auditoría por cada socio (`estado_anterior NULL` → `estado_nuevo activa`).
Las filas `pendiente`, `rechazada` y `expirada` quedan con `membresia_estado NULL`. No usa
`CASCADE`, no borra datos ni modifica columnas de solicitud.

### Auditoría

`public.socios_membresia_eventos`:

- `id bigint generated always as identity primary key`.
- `socio_id uuid not null references public.socios (id) on delete restrict`.
- `estado_anterior public.estado_membresia` (nullable), `estado_nuevo public.estado_membresia not null`.
- `actor_user_id uuid` (nullable), `actor_tipo text not null` con `check (actor_tipo in ('admin', 'sistema'))`
  y coherencia entre `actor_tipo` y `actor_user_id` (`admin` exige usuario; `sistema` lo prohíbe).
- `motivo text` con `check (motivo is null or char_length(motivo) <= 300)`.
- `creado_en timestamptz not null default clock_timestamp()`.
- `check (estado_anterior is distinct from estado_nuevo)`.
- Índice `socios_membresia_eventos_socio_creado_idx (socio_id, creado_en, id)`.

## RPC y seguridad

### `public.aprobar_solicitud(p_socio_id uuid)`

La migración H hace `CREATE OR REPLACE` conservando firma, retorno
(`public.estado_solicitud`), `SECURITY DEFINER`, `search_path = ''` y las validaciones de la
migración F (autorización de gestión, `FOR UPDATE`, prohibición de autoaprobación, estado
`pendiente`, correo confirmado y detección de vencimiento).

- Si la solicitud pendiente ya venció, la marca `expirada` y registra el evento de sistema **sin
  asignar membresía**.
- Si la aprueba, en el mismo `UPDATE` establece `estado = 'aprobada'`, limpia `expira_en` y
  `motivo_rechazo`, registra `revisado_por`/`revisado_en`, asigna `membresia_estado = 'activa'` y
  completa `membresia_actualizada_en`/`membresia_actualizada_por`. Inserta el evento de solicitud
  (`pendiente` → `aprobada`) y el de membresía (`NULL` → `activa`, motivo
  «Activación automática al aprobar la solicitud») en la misma transacción.

### `public.cambiar_estado_membresia(p_socio_id uuid, p_estado public.estado_membresia, p_motivo text default null)`

Devuelve `public.estado_membresia`; es `SECURITY DEFINER` con `search_path = ''`.

1. Exige `auth.uid() is not null`, `not public.sesion_es_recuperacion()` y
   `public.puede_gestionar_socios() is true`; si falta, error `42501`.
2. Valida que `p_estado` no sea nulo (`22023`), normaliza el motivo (`btrim`/`nullif`), limita el
   largo a 300 (`22001`) y exige motivo para `inactiva`/`baja` (`P0001`).
3. Bloquea la fila del socio con `FOR UPDATE`; si no existe devuelve `P0002`. Exige
   `estado = 'aprobada'` y `membresia_estado` no nulo.
4. Rechaza si el estado destino es igual al actual.
5. Actualiza `membresia_estado`, `membresia_actualizada_en` y `membresia_actualizada_por` con
   `WHERE id = ... AND estado = 'aprobada' AND membresia_estado = v_estado_actual`; si la fila
   cambió durante la operación, falla.
6. Inserta el evento de auditoría con el actor autenticado en la misma transacción. No contiene
   `COMMIT`/`ROLLBACK` ni captura excepciones.

### Permisos y RLS

- `public.socios_membresia_eventos` tiene RLS habilitada y una única política de `SELECT` para
  `authenticated`: exige `auth.uid()` no nulo, sesión que no sea de recuperación y
  `public.puede_gestionar_socios()` o que el socio pertenezca al usuario autenticado.
- Se revocan todos los privilegios de `public`, `anon`, `authenticated` y `service_role` sobre
  `public.socios`, `public.socios_membresia_eventos`, la secuencia
  `public.socios_membresia_eventos_id_seq` y ambas RPC. Solo se otorga `SELECT` sobre las tablas y
  `EXECUTE` sobre las RPC a `authenticated`. La escritura de membresía ocurre únicamente dentro de
  las RPC `SECURITY DEFINER`.
- `service_role` no conserva privilegios directos sobre estos objetos (los privilegios SQL son la
  barrera efectiva, ya que ese rol tiene `BYPASSRLS` en Supabase).
- Se comparte la guarda de sesión/recuperación/bloqueo administrativo usada por el resto de las
  RPC y helpers (`sesion_es_recuperacion`, `puede_gestionar_socios`,
  `acceso_administrativo_bloqueado`).

## Aplicación (Next.js)

- `src/types/socios.ts`: `ESTADOS_MEMBRESIA`, `estadoMembresiaSchema`, `SocioMembresiaEvento` y
  `actorTipoMembresiaSchema`; la membresía se tipa como `EstadoMembresia | null`.
- `src/features/socios/membresia-schema.ts`: validación Zod compartida para el cambio de membresía
  (`socioId`, `estado`, `motivo` con `trim` y máximo 300, `confirmado` booleano; motivo y
  confirmación obligatorios para `inactiva`/`baja`).
- `src/features/socios/membresia-actions.ts`: server action `cambiarEstadoMembresiaAction`.
  Revalida con Zod, verifica autorización con `obtenerAccesoAdministrativo` +
  `puedeGestionarSocios`, llama a `cambiar_estado_membresia`, traduce errores seguros de la RPC y
  revalida `/admin/socios` y `/admin/socios/[id]`.
- `src/features/socios/admin-socios.ts`: selecciona `membresia_estado` y columnas de auditoría,
  valida con Zod (`nullable`), separa los filtros `solicitud` (`estado`) y `membresia`
  (`membresia_estado`), muestra «Sin membresía» cuando es `NULL`, calcula transiciones
  disponibles y consulta el historial ordenado por `creado_en`/`id` descendente.
- `src/features/socios/admin-membresia-acciones.tsx`: componente cliente de la ficha. Solo se
  muestra cuando hay membresía y ofrece únicamente transiciones distintas. Para `inactiva`/`baja`
  exige motivo y confirmación explícita mediante checkbox; para `activa` el motivo es opcional.
  Deshabilita controles durante el envío, evita dobles envíos, muestra errores de campo seguros,
  enfoca el campo con error y refresca la ficha al completar.
- `/admin/socios`: filtro de membresía habilitado (`activa`, `inactiva`, `baja`) independiente del
  filtro de solicitud; columna «Estado de membresía» con el valor real o «Sin membresía»; errores,
  carga vacía y estados de filtros aplicados.
- `/admin/socios/[id]`: tarjetas separadas de solicitud y membresía, acciones administrativas,
  última actualización e historial de membresía con fecha, cambio, responsable y motivo. Si no hay
  membresía no se ofrecen acciones y se explica que se asigna al aprobar la solicitud.
- `/admin/solicitudes`: al aprobar correctamente una solicitud se revalidan también
  `/admin/socios` y `/admin/socios/[id]`.
- La autorización de páginas y acciones sigue centralizada en `obtenerAccesoAdministrativo` y
  `puedeGestionarSocios`; `admin_contenido` no accede a la gestión de socios y las RLS/RPC son la
  barrera final en base.

## Pruebas

Cubren:

- Tipos y schemas Zod de membresía y eventos (`src/types/socios.test.ts`,
  `src/features/socios/membresia-schema.test.ts`).
- Filtros, columnas, listado, detalle e historial (`src/features/socios/admin-socios.test.ts`).
- Server action: validación, autorización, RPC, mensajes de error seguros, revalidaciones y
  resultados inesperados (`src/features/socios/membresia-actions.test.ts`).
- Componente de acciones: transiciones disponibles, motivo/confirmación obligatorios, cancelación,
  errores de servidor, foco accesible, estado de envío y reintento
  (`src/features/socios/admin-membresia-acciones.test.tsx`).
- Páginas `/admin/socios` y `/admin/socios/[id]`, incluida la visualización sin membresía y el
  historial (`src/app/admin/socios/page.test.tsx`, `src/app/admin/socios/[id]/page.test.tsx`).
- Revalidación tras aprobar solicitudes (`src/features/usuarios/solicitudes-actions.test.ts`).
- Contrato estático de la migración H: orden posterior a G y última migración, alcance sin
  `CASCADE` ni borrados, backfill exclusivo de aprobadas, restricciones, RLS/grants, RPC de cambio
  con bloqueo y auditoría atómica, y activación de membresía en el mismo `UPDATE` de
  `aprobar_solicitud` sin asignarla en la rama `expirada`
  (`src/features/socios/estado-membresia-migracion.test.ts`).
- Pruebas de orden de migraciones y contrato de roles/permisos actualizadas para incluir la
  migración H.

## Pasos pendientes antes de producción

1. Revisar la migración H y aplicar un backup de la base.
2. Aplicar A–F si faltan y luego G y H en orden (preferentemente primero en una base de prueba).
   Si se usa el SQL Editor, envolver la migración H en una transacción; con Supabase CLI, cada
   archivo se aplica como migración separada.
3. Verificar en base:
   - que solo las filas con `estado = 'aprobada'` tengan `membresia_estado = 'activa'` y el resto
     `NULL`;
   - que exista un evento de auditoría por cada socio aprobado inicializado;
   - las restricciones, RLS y privilegios de tablas/secuencia/RPC;
   - `aprobar_solicitud` (aprobación que activa la membresía en la misma transacción y rama de
     expiración que no la asigna) y `cambiar_estado_membresia` (autorización, mismo estado,
     motivo obligatorio, largo máximo, bloqueo y auditoría);
   - los flujos de UI en `/admin/solicitudes`, `/admin/socios` y `/admin/socios/[id]` con roles
     `admin_general`, `admin_socios` y un usuario no autorizado.

No se ejecutaron migraciones ni SQL en Supabase remoto en esta entrega.

## Fuera de alcance

El **estado de cuota** (`pendiente`, `parcial`, `pagada`, `vencida`) no existe todavía y no se
deriva de `socios.estado` ni de `membresia_estado`; se modelará en la etapa de cuotas y pagos. La
deuda de cuotas no modifica automáticamente el estado de membresía.
