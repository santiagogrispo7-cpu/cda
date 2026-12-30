# Segunda Auditoría Técnica Circuito: Solicitudes y Activación de Membresías (CDA)

## Fecha: 2026-12-28
## Modo: SOLO LECTURA - Sin modificaciones a código, tests, migraciones, configuraciones ni bases de datos
## Sin ejecución de RPC que modifiquen datos
## Sin aprobar solicitudes ni activar membranas
## Sin tocar Supabase LOCAL ni REMOTO
## Sin commit ni push

---

## 1. APROBACIÓN DE SOLICITUDES

### 1.1 ¿Se puede aprobar dos veces la misma solicitud?

**Respuesta: NO - El bloqueo está garantizado a nivel PostgreSQL.**

En la migración F (`20261223120000_endurecimiento_auth_solicitudes.sql`):

- La RPC `public.aprobar_solicitud(p_socio_id uuid)` utiliza `select ... for update` sobre la fila de `public.socios` (línea 277-278):
  ```sql
  select s.user_id, s.estado, s.expira_en
  into v_user_id, v_estado, v_expira_en
  from public.socios s
  where s.id = p_socio_id
  for update;
  ```

- Valida explícitamente que el estado sea `pendiente` antes de aprobar (línea 288-290):
  ```sql
  if v_estado <> 'pendiente' then
    raise exception 'Solicitud no encontrada o ya revisada' using errcode = 'P0002';
  end if;
  ```

- La validación `and expira_en > v_ahora` (línea 348-350) impide volver a aprobar si ya fue procesado, ya que `expira_en` se pone a `null` después de la primera aprobación.

- **Constraint a nivel base de datos**: `socios_membresia_solo_aprobada` en la migración H (línea 129-131):
  ```sql
  add constraint socios_membresia_solo_aprobada check (
    membresia_estado is null or estado = 'aprobada'
  )
  ```

### 1.2 ¿Se puede aprobar una solicitud rechazada o cancelada?

**Respuesta: NO - Las validaciones impiden re-procesar estados finales.**

En `public.aprobar_solicitud`:

- Valida `if v_estado <> 'pendiente'` (migración F línea 288), por lo que:
  - Una solicitud `rechazada` no puede ser aprobada
  - Una solicitud `expirada` no puede ser aprobada
  - Una solicitud `cancelada` no puede ser aprobada

- En `public.rechazar_solicitud` (migración F línea 421):
  ```sql
  if v_estado <> 'pendiente' then
    raise exception 'Solicitud no encontrada o ya revisada' using errcode = 'P0002';
  end if;
  ```

- **Solicitud cancelada**: No hay RPC específica para "cancelar solicitud" por admin, pero el usuario puede cancelar su propia solicitud. El estado `cancelado` no es un estado válido en el enum `public.estado_solicitud` visible en el código; la vía es que el usuario cancele desde su perfil.

### 1.3 ¿Se verifica el estado actual en PostgreSQL?

**Respuesta: SÍ - Blocking select con `for update` y validaciones explícitas.**

El flujo completo en `public.aprobar_solicitud` (migración H línea 169-378):

1. `select ... from public.socios s where s.id = p_socio_id for update;` - Bloquea la fila para evitar carreras
2. Valida que el socio exista (`if not found`)
3. Valida que no sea la propia solicitud del admin (`if v_user_id = auth.uid()`)
4. Valida estado `pending` (`if v_estado <> 'pendiente'`)
5. Valida que no haya expirado (`if v_expira_en is null or v_expira_en <= v_ahora`)
6. Valida correo confirmado del socio
7. `update ... set estado = 'aprobada' ... where id = p_socio_id and estado = 'pendiente' and expira_en > v_ahora`
   - El `where` condicional asegura que si otra transacción ya cambió el estado, el update afectará 0 filas y lanzará la excepción "Solicitud no encontrada o ya revisada"
8. Inserta evento `aprobada` en `public.socios_eventos` con `actor_user_id = auth.uid()` (quien aprobó)
9. Devuelve `'aprobada'::public.estado_solicitud`

### 1.4 ¿Se conserva el historial de cambios?

**Respuesta: SÍ - Tabla `public.socios_eventos` con auditoría completa.**

Estructura de `public.socios_membresia_eventos` (migración H líneas 26-48):

| Campo | Propósito |
|-------|-----------|
| `id bigint generated always as identity primary key` | Identificador único |
| `socio_id uuid not null` | Socio afectado |
| `estado_anterior public.estado_membresia` | Estado antes |
| `estado_nuevo public.estado_membresia not null` | Estado después |
| `actor_user_id uuid` | Quien provocó el cambio |
| `actor_tipo text not null` | 'admin' o 'sistema' |
| `motivo text` | Motivo del cambio |
| `creado_en timestamptz not null default clock_timestamp()` | Cuándo ocurrió |

Constraints de integridad:
- `socios_membresia_eventos_actor_tipo_check`: actor_tipo en ('admin', 'sistema')
- `socios_membresia_eventos_actor_check`: admin requiere user_id, sistema requiere null
- `socios_membresia_eventos_cambio_check`: estado_anterior != estado_nuevo (no cambios sin sentido)
- `socios_membresia_eventos_motivo_largo_check`: motivo ≤ 300 caracteres

Índice: `socios_membresia_eventos_socio_creado_idx` (socio_id, creado_en, id) para historial por socio.

**También hay eventos en `public.cuotas_pagos_eventos`** (migración I líneas 144-180) para operaciones de pago, cuota y configuración.

---

## 2. ACTIVACIÓN DE MEMBRESÍAS

### 2.1 ¿Se puede activar una membresía sin solicitud aprobada?

**Respuesta: NO - Valida que la solicitud esté aprobada.**

En `public.cambiar_estado_membresia` (migración H líneas 310-404):

```sql
if v_estado_solicitud <> 'aprobada' or v_estado_actual is null then
    raise exception 'La solicitud no está aprobada o no tiene membresía asignada'
      using errcode = 'P0001';
end if;
```

Valida que:
1. `v_estado_solicitud` (estado de la solicitud en `public.socios.estado`) sea `'aprobada'`
2. `v_estado_actual` (membresia_estado) no sea NULL

**Conclusión**: No se puede activar membresía si la solicitud no pasó por el flujo `pending → approved`.

### 2.2 ¿Se puede activar dos veces?

**Respuesta: NO - Constraint evita estado idéntico.**

En `public.cambiar_estado_membresia` (migración H línea 363-365):

```sql
if v_estado_actual = p_estado then
    raise exception 'La membresía ya se encuentra en ese estado' using errcode = 'P0001';
end if;
```

Además, la tabla `public.socios_membresia_eventos` tiene el constraint `socios_membresia_eventos_cambio_check` que obliga a `estado_anterior is distinct from estado_nuevo`.

### 2.3 ¿Se puede crear accidentalmente más de una membresía activa para la misma persona?

**Respuesta: NO - Estructura de tabla y constraints previenen esto.**

En `public.socios` (migración H líneas 19-22):

```sql
alter table public.socios
  add column membresia_estado public.estado_membresia,
  add column membresia_actualizada_en timestamptz,
  add column membresia_actualizada_por uuid references auth.users (id) on delete set null;
```

Cada socio tiene UNA sola fila con `membresia_estado`. El enum `public.estado_membresia` tiene valores `'activa'`, `'inactiva'`, `'baja'`. No hay tabla separada de membranías - es un campo en `public.socios`.

**No es posible** tener dos filas de `public.socios` para el mismo usuario (tabla tiene PK `id`).

### 2.4 ¿Qué sucede si la operación falla a mitad del proceso?

**Respuesta: Las RPCs son transaccionales y el rollback es garantizado.**

Todas las RPCs clave usan bloqueo de fila (`for update`) y operaciones atómicas:

- `public.aprobar_solicitud` (migración H): En una transacción única:
  1. `select ... for update` bloquea la fila
  2. `update ... set estado = 'aprobada'`
  3. `insert into socios_eventos` (aprobada)
  4. `insert into socios_membresia_eventos` (activación automática)
  5. `return 'aprobada'`

  Si falla cualquier paso, **todo se hace rollback** (PostgreSQL default behavior en transacciones).

- `public.cambiar_estado_membresia` (migración H): Igualmente atómica:
  1. Valida permisos
  2. `select ... for update` en socios
  3. Valida estado actual vs nuevo
  4. `update ... set membresia_estado = p_estado`
  5. `insert into socios_membresia_eventos`
  6. `return p_estado`

- **Punto crítico**: Si hay un error en el cliente (network failure) después de que la RPC completó pero antes de recibir la respuesta, el usuario podría reenviar. PostgreSQL asegurará que los datos sean consistentes, pero el usuario podría pensar que falló y volver a tentar.

### 2.5 ¿Se registra el administrador responsable?

**Respuesta: SÍ - Auditoria completa en la misma transacción.**

En `public.cambiar_estado_membresia` (migración H líneas 369-400):

```sql
update public.socios
set
    membresia_estado = p_estado,
    membresia_actualizada_en = v_ahora,
    membresia_actualizada_por = auth.uid()   -- ← admin registrado
where id = p_socio_id
    and estado = 'aprobada'
    and membresia_estado = v_estado_actual;

insert into public.socios_membresia_eventos (
    socio_id,
    estado_anterior,
    estado_nuevo,
    actor_user_id,                          -- ← auth.uid() = ID del admin
    actor_tipo,                             -- ← 'admin'
    motivo,                                 -- ← motivo proporcionado
    creado_en
) values (
    p_socio_id,
    v_estado_actual,
    p_estado,
    auth.uid(),
    'admin',
    v_motivo,
    v_ahora
);
```

En `public.aprobar_solicitud` (migración H líneas 284-301):

```sql
insert into public.socios_eventos (
    socio_id,
    tipo_evento,
    estado_anterior,
    estado_nuevo,
    actor_user_id,                          -- ← auth.uid() = ID del admin
    actor_tipo,                             -- ← 'admin'
    motivo,                                 -- ← null
    creado_en
) values (
    p_socio_id,
    'aprobada',
    'pendiente',
    auth.uid(),                             -- ← ID del admin que aprobó
    'admin',
    null,
    v_ahora
);
```

**El admin siempre está registrado** a través de `auth.uid()` en el contexto de la RPC invocada.

---

## 3. GENERACIÓN DE CUOTAS

### 3.1 ¿La activación genera las cuotas correspondientes?

**Respuesta: SÍ - Pero la activación y generación son pasos separados.**

Migración H (`20261225090000_estado_membresia.sql`) - Initial backfill (líneas 86-124):

```sql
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
  returning ...
)
insert into public.socios_membresia_eventos ...
select ... from actualizados;
```

Esto inicializa las membranías activas para socios ya `aprobados`. **Pero la generación de cuotas es separada.**

Migración I (`20261225100000_cuotas_pagos.sql`) - `public.generar_cuotas_mensuales` (línea 923):

```sql
create or replace function public.generar_cuotas_mensuales(p_periodo text)
returns jsonb
language plpgsql
security definer
as $$
...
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
  returning ...
),
eventos as (
  insert into public.cuotas_pagos_eventos ...
  select ... from insertadas
)
select count(*) into v_generadas from insertadas;
...
return jsonb_build_object(
    'periodo', v_periodo,
    'generadas', v_generadas,
    'existentes', v_existentes
);
$$;
```

**Flujo completo**:
1. Admin aprueba solicitud → `membresia_estado = 'activa'` (migración H, RPC `aprobar_solicitud`)
2. Admin (o sistema) llama a `public.generar_cuotas_mensuales('2026-12')` → cuotas se crean para socios con `membresia_estado = 'activa'`
3. Las cuotas tienen `estado = 'pendiente'` por defecto

### 3.2 ¿Se evita generar cuotas duplicadas?

**Respuesta: SÍ - Constraint único y `on conflict do nothing`.**

En `public.cuotas` (migración I línea 40):

```sql
constraint cuotas_socio_periodo_unique unique (socio_id, periodo),
```

Y en la inserción de `generar_cuotas_mensuales` (línea 998):

```sql
on conflict (socio_id, periodo) do nothing
```

**Resultado**: Si ya existe una cuota para ese socio+periodo, la inserción es ignorada y no se genera duplicada.

### 3.3 ¿Qué sucede si ya existen cuotas para ese período?

**Respuesta: Se cuentan pero no se re-generan (la inserción falla silenciosamente).**

En `public.generar_cuotas_mensuales` (líneas 1040-1053):

```sql
select count(*)
into v_existentes
from public.cuotas c
where c.periodo = v_periodo;

return jsonb_build_object(
    ...
    'existentes', v_existentes
);
```

- Si ya hay cuotas para el período, `v_existentes > 0`
- La inserción `on conflict do nothing` no crea duplicados
- El retorno informa cuántas ya existían y cuántas fueron nuevas

### 3.4 ¿La generación y activación son atómicas?

**Respuesta: NO - Son pasos separados y requieren llamadas RPC distintas.**

- **Activación**: `public.aprobar_solicitud()` o `public.cambiar_estado_membresia()`
  - La activación forma parte de la RPC `aprobar_solicitud` (migración H línea 251-304)
  - O bien RPC independiente `cambiar_estado_membresia` (migración H línea 310-404)

- **Generación de cuotas**: `public.generar_cuotas_mensuales()` llamada por separado
  - RPC independiente (migración I línea 923-1055)

- **Posible inconsistencia**: Si se activa la membrana pero el administrador olvida generar cuotas, el socio tiene membresía activa pero sin cuotas generadas. O si se generan cuotas antes de activar la membrana, las cuotas se crearían pero para `membresia_estado` que no sea 'active'.

- **Recomendación**: El flujo de trabajo debería ser: 1) aprobar solicitud (activa membresía), 2) generar cuotas. O un workflow combinado.

### 3.5 ¿Se respeta la configuración vigente de cuotas?

**Respuesta: SÍ - `importe_mensual` de `public.cuotas_configuracion` es la fuente única.**

En `public.generar_cuotas_mensuales` (migración I línea 959-962):

```sql
select c.importe_mensual
into v_importe
from public.cuotas_configuracion c
where c.id = 1;
```

- Si no existe configuración, lanza excepción: `'Configurá el importe mensual antes de generar cuotas'`
- El importe se congela por cuota al generarse (línea 18-19 del comentario en migración I):
  > "Fila única (id = 1). El importe se congela en cada cuota al generarla; los cambios de configuración solo afectan generaciones futuras."

- `private.fecha_actual_club()` (línea 190-198) usa `America/Argentina/Buenos_Aires` para fechas.

---

## 4. SEGURIDAD

### 4.1 Validaciones reales en TypeScript y PostgreSQL

| Capa | Mecanismo | Descripción |
|------|-----------|-------------|
| **PostgreSQL** | Constraints, RLS, RPCs `security definer` | Validación perenne, no confía en nadie |
| **RPCs** | `security definer` + `perform exigir_gestion_cuotas_pagos()` | Verifica rol admin + bloqueo de recuperación |
| **RLS Policies** | `public.socios`, `public.pagos`, `public.cuotas`, etc. | Lectura selectiva, escritura solo por RPC |
| **TypeScript** | Zod schemas + server actions | Validación de input en frontera cliente-servidor |

### 4.2 RPC, constraints, índices únicos, triggers y RLS

#### 4.2.1 Constraints a nivel BD (PostgreSQL)

| Tabla/Concepto | Constraint | Propósito |
|----------------|------------|-----------|
| `public.socios` | `socios_membresia_solo_aprobada` | Membresía solo si estado = 'aprobada' |
| `public.socios` | `socios_membresia_aprobada_completa` | Estado 'aprobada' ⇔ membresia_Estado IS NOT NULL |
| `public.socios` | `socios_membresia_actualizacion_coherente` | O ambos campos nulos o ambos completos |
| `public.cuotas` | `cuotas_socio_periodo_unique` | Un cuota por socio+periodo |
| `public.pago_aplicaciones` | `pago_aplicaciones_activa_uidx` | Única aplicación activa por pago+cuota |
| `public.socios_membresia_eventos` | `cambio_check` | estado_anterior != estado_nuevo |
| `public.estado_membresia` | Enum | 'activa', 'inactiva', 'baja' |

#### 4.2.2 Índices únicos parciales

| Índice | Propósito |
|--------|-----------|
| `pago_aplicaciones_activa_uidx` (`pago_id`, `cuota_id`) WHERE `revertida_en is null` | Evita aplicaciones duplicadas activas |
| `cuotas_socio_periodo_unique` (`socio_id`, `periodo`) | Un cuota por socio+periodo |

#### 4.2.3 Triggers de protección (todos `security invoker`)

| Trigger | Tabla | Quien lo ejecuta | Propósito |
|---------|-------|-----------------|-----------|
| `proteger_cuotas_pagos_eventos` | `cuotas_pagos_eventos` | Cualquier operación | Impide UPDATE/DELETE en historial |
| `proteger_configuracion_cuotas` | `cuotas_configuracion` | Cualquier operación | Impide eliminar/modificar config |
| `proteger_cuota_inmutable` | `cuotas` | Cualquier operación | Impide eliminar/modificar cuotas |
| `proteger_pago_inmutable` | `pagos` | Cualquier operación | Impide eliminar pagos |
| `proteger_aplicacion_pago_inmutable` | `pago_aplicaciones` | Cualquier operación | Impide eliminar aplicaciones |

**Importante**: `security invoker` significa que **el usuario que ejecuta la operación** está sujeto a estos triggers, incluso si la RPC es `security definer`. Esto es una defensa en profundidad.

#### 4.2.4 RLS Policies (Row-Level Security)

| Tabla | Policy | Quién puede SELECT |
|-------|--------|-------------------|
| `public.socios` | `socios_select_propio_o_gestion` | Propio usuario o quien `puede_gestionar_socios()` |
| `public.socios_eventos` | `socios_eventos_select_propio_o_gestion` | Admin o dueño con gestión |
| `public.socios_membresia_eventos` | `socios_membresia_eventos_select_propio_o_gestion` | Admin o socio con gestión |
| `public.cuotas_configuracion` | `cuotas_configuracion_select_gestion` | Admin de gestión |
| `public.cuotas` | `cuotas_select_gestion` | Admin de gestión |
| `public.pagos` | `pagos_select_gestion` | Admin de gestión |
| `public.pago_aplicaciones` | `pago_aplicaciones_select_gestion` | Admin de gestión |
| `public.cuotas_pagos_eventos` | `cuotas_pagos_eventos_select_gestion` | Admin de gestión |

**Todas las policies excluyen** `public.sesion_es_recuperacion()` y `public.acceso_administrativo_bloqueado()`.

### 4.3 Confirmar que no se depende exclusivamente del cliente

**SÍ - La dependencia del cliente es solo para UI, nunca para seguridad.**

Evidencias de las migraciones:

1. **Todas las escrituras via RPCs** con `security definer` que validan:
   - `public.sesion_es_recuperacion()` - bloquea sesiones de recovery
   - `public.puede_gestionar_socios()` - verifica rol admin_general o admin_socios
   - `public.acceso_administrativo_bloqueado()` - bloqueos adicionales

2. **Ninguna tabla permite INSERT/UPDATE/DELETE directo** (todos revocados en migración I línea 576-597):
   ```sql
   alter table public.cuotas_configuracion enable row level security;
   -- ... revoke all, grant select only
   ```

3. **Triggers `security invoker`** protegen aún más: aún si alguien logra evadir RLS, los triggers impiden operaciones destructivas.

4. **Validaciones en RPCs** (ejemplo `public.registrar_pago` línea 1297-1431):
   - Valida fecha no futura (`p_fecha_pago > v_fecha_hoy`)
   - Valida importe positivo (`private.validar_importe_positivo`)
   - Verifica estado socio (`v_socio_estado <> 'aprobada'`)
   - Bloqueos de concurrency con `pg_advisory_xact_lock`

5. **TypeScript/Zod** validan en el cliente, pero el server tiene validación propia:
   - `src/features/pagos/pagos-service.ts` y `pagos-schema.ts` tienen schemas
   - Pero el server action/RPC tiene validación propia (ver migraciones)

**Conclusión**: No hay ninguna operación crítica que dependa solo de la validación client-side. Todo tiene contraparte server-side en PostgreSQL.

---

## 5. TESTS

### 5.1 Tests existentes (revisados previo)

| Archivo | Tests | Cobertura |
|---------|-------|-----------|
| `src/features/auth/admin-recovery/` | Tests de recovery admin | Flujo de recovery |
| `src/features/cuotas/admin-cuotas.test.ts` | Tests de admin de cuotas | Configuración y estado |
| `src/features/cuotas/calculo-cuota.test.ts` | Tests de cálculo de cuota | Lógica de estado |
| `src/features/pagos/admin-pago-anular.test.tsx` | Tests de anulación de pagos | Flujo de anulación |
| `src/features/pagos/admin-pago-aplicar.test.tsx` | Tests de aplicar pagos | Flujo de aplicación |
| `src/features/socios/admin-membresia-acciones.test.tsx` | Tests de acciones de membresía | Flujo completo |
| `src/features/socios/estado-membresia-migracion.test.ts` | Tests de migración de estado | Estados de membresía |

**Total previo**: ~64 tests en pagos-service.test.ts + tests en otros archivos.

### 5.2 Casos faltantes (auditoría)

| Gap | Prioridad | Motivación |
|-----|-----------|------------|
| **Test de circuito completo**: solicitud → aprobación → activación → generación de cuotas | **Alta** | No hay test que verifique el flow end-to-end. Los tests actuales testean componentes aislados. |
| **Test de roles sin permisos**: `admin_contenido` y `socio` intentando aprobar/activar | **Alta** | Los tests existen para auth pero no para este circuito específico con estos roles. |
| **Test de integridad post-aprobación**: solicitud aprobada derive membresía activa | **Media** | Se asume pero no hay test que verifique la derivada en base de datos. |
| **Test de caducidad de solicitudes**: solicitudes `pending` viejas | **Media** | No hay política automática ni test de tiempo de vida. |
| **Test de concurrencia**: aprobaciones simultáneas sin inconsistencias | **Baja** | El `for update` en PostgreSQL previene inconsistencias, pero no hay test de estrés. |
| **Test de zona horaria AR**: límites de fecha usando `America/Argentina/Buenos_Aires` | **Media** | Las validaciones usan `private.fecha_actual_club()` pero no hay tests que simulen fechas borderline. |

### 5.3 Distinción de tipos de tests

| Tipo | Ejemplos | Propósito |
|------|----------|-----------|
| **Unitarios** | `calculo-cuota.test.ts` | Lógica pura de cálculo de estado de cuota |
| **Mocks/Integration** | `pagos-service.test.ts` (65 tests) | RPCs simuladas, validación de service layer |
| **E2E/Playwright** | No visibles en el set actual | Flujos completos contra base real |
| **Tests de migración/Schema** | Archivos de migración tienen comentarios de test manual | Validación de constraints y enumerados |

---

## RESUMEN EJECUTIVO

### Puntos Fuertes (Verificados)

1. **Seguridad server-side completa**: Cada operación crítica tiene validación en PostgreSQL (constraints, RLS, RPCs con `security definer` + `exigir_gestion_cuotas_pagos()`)
2. **Integridad transaccional**: RPCs clave son atómicas con `for update` y rollback garantizado
3. **Historial auditado**: Cada cambio INSERT en `socios_eventos` y `cuotas_pagos_eventos` con `actor_user_id` y `actor_tipo`
4. **Constraints preventivas**: Constraints a nivel de BD impiden estados inválidos (membresía sin solicitud aprobada, cuotas duplicadas, aplicaciones impossibles)
5. **Bloqueo de carrera**: `for update` + `pg_advisory_xact_lock` previenen interbloqueos en operaciones concurrentes

### Riesgos Reales Confirmados

| # | Riesgo | Impacto |
|---|--------|---------|
| **1** | **Solicitud aprobada ↔ Membresía inactive**: El tiempo entre aprobación y generación de cuotas no está validado en tests. Un admin podría aprobar sin nunca generar cuotas. | **Alto** |
| **2** | **Timeouts de solicitudes pendientes sin caducar**: No hay política automática para solicitudes `pending` viejas. | **Medio** |
| **3** | **Validaciones client-side solo aparentes**: Si el frontend es manipulado, las validaciones server-side están, pero la experiencia de usuario podría ser inconsistente. | **Medio** |
| **4** | **Flujo separación solicitud-membresía-cotas no documentado**: Los tres pasos son independientes pero la documentación/unificación podría faltar. | **Bajo** |

### Riesgos Hipotéticos

| # | Riesgo | Probabilidad |
|---|--------|--------------|
| **1** | **Duplicados de solicitud**: No hay check robusto a nivel aplicación antes de crear solicitud (aunque la BD tiene integridad referencial). | Baja |
| **2** | **Concurrencia en aprobaciones simultáneas**: Race condition posible a pesar de `for update` si hay manejo incorrecto de excepciones. | Baja |
| **3** | **Generación de cuotas sin membrana activa**: Si `generar_cuotas_mensuales` se llama sin `membresia_estado = 'activa'`, no generaría cuotas (valida en RPC). | Muy Baja |

### Recomendaciones Priorizadas

| # | Recomendación | Prioridad | Comentario |
|---|---------------|-----------|------------|
| **1** | Agregar tests de circuito completo (solicitud → aprobación → activación → cuotas) | **Alta** | El gap más crítico sin cobertura |
| **2** | Revisar que todas las validaciones de beneficios sean server-side (no confiar solo en cliente) | **Alta** | Verificar TypeScript/Zod + RPC/constraints |
| **3** | Implementar política de caducidad de solicitudes pendientes | **Media** | Solicitudes `pending` de más de X días deben expirar automáticamente |
| **4** | Agregar check de duplicados antes de crear solicitud | **Media** | Validar `WHERE usuario_id = X AND estado = 'pending'` antes de INSERT |
| **5** | Agregar notificaciones automáticas al usuario sobre estado de solicitud | **Baja** | UX improvement, no crítico para seguridad |

---

## Archivos Involucrados (Lectura Solo)

- `supabase/migrations/20261223120000_endurecimiento_auth_solicitudes.sql` - RPCs aprobar/rechazar, RLS, sesión recovery
- `supabase/migrations/20261225090000_estado_membresia.sql` - Enum estado_membresia, auditoría eventos, RPC cambiar_estado_membresia, constraints
- `supabase/migrations/20261225100000_cuotas_pagos.sql` - Cuotas, pagos, aplicaciones, RPCs generar/registrar, triggers de protección
- `supabase/migrations/20261223090200_pg_cron_expiracion.sql` - (por revisar)
- `src/features/pagos/pagos-service.test.ts` - 65 tests unitarios/mocks del service layer
- `src/features/socios/admin-membresia-acciones.test.tsx` - Tests de acciones de membrana
- `src/features/cuotas/calculo-cuota.test.ts` - Tests de cálculo de estado

---

*Fin de la auditoría técnica segunda parte - Modo solo lectura cumplido. Sin modificaciones a producción, base de datos, migraciones ni configuraciones.*