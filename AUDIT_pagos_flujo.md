# Auditoría Completa: Flujo de Registro y Aplicación de Pagos (CDA)

## Fecha: 2026-12-27
## Modo: Solo lectura - Sin modificaciones a base de datos, archivos o configuraciones

---

## 1. REGISTRO DE PAGOS

### Función principal: `registrarPago` (`pagos-service.ts`, líneas 200-298)

#### Flujo de trabajo:

1. **Parseo y validación de esquema Zod** (`pagos-schema.ts`, líneas 132-137):
   - `anularPagoSchema` y `registrarPagoSchema` validan entrada
   - Schema estricto (`.strict()`) rechaza campos no esperados

2. **Autorización centralizada** (`require-admin.ts`, líneas 16-28):
   - `requerirGestionSocios()` verifica:
     - Sesión normal verificada
     - Rol `admin_general` o `admin_socios` (`puedeGestionarSocios`)
     - Ausencia de bloqueo administrativo
   - Retorna `{ ok: true, supabase, userId }` o `{ ok: false, error: "No autorizado." }`

3. **Validación de datos sensibles en logs** (línea 706-708 de test):
   - Errores de RPC no deben filtrar datos personales (tokens, montos, IDs)

#### Datos obligatorios (validados por Zod `registrarPagoSchema`):

| Campo | Tipo | Validación |
|-------|------|-----------|
| `socioId` | UUID | Debe ser UUID válido, debe existir en `auth.users` |
| `importe` | string (monetario) | Mayor a 0, máximo 2 decimales |
| `fechaPago` | date | No futura (validado en RPC), formato YYYY-MM |
| `observaciones` | string | Opcional, máximo `MAX_OBSERVACIONES_PAGO` caracteres |
| `aplicaciones` | array | Opcional, pero si se envía, debe tener estructura válida |

#### Validación de importe (migración I: `20261225100000_cuotas_pagos.sql`):

```sql
-- Constraints en tabla pagos
constraint pagos_fecha_pago_check check (fecha_pago >= date '2000-01-01');
-- Validación en zona horaria del club
p_fecha_pago > v_fecha_hoy  -- where v_fecha_hoy = (now() at time zone 'america/argentina/buenos_aires')::date
```

#### Identificación del socio:

1. **Validación en schema Zod**: `idUuidSchema` valida formato UUID
2. **RPC `registrar_pago`**: Recibe `p_socio_id uuid` y valida existencia
3. **Check de membresía**: El socio debe tener `membresia_estado = 'activa'` (validado en generación de cuotas, no directamente en registrar_pago)
4. **Error si socio no encontrado**: Lanzado desde la RPC con mensaje "Socio no encontrado"

#### Permisos necesarios:

| Rol | ¿Puede registrar pagos? |
|-----|------------------------|
| `admin_general` | ✅ Sí - acceso completo |
| `admin_socios` | ✅ Sí - gestión de socios y pagos |
| `admin_contenido` | ❌ No - bloqueado por `requerirGestionSocios()` |
| `socio` | ❌ No - sin permisos de gestión |
| Anónimo | ❌ No - requiere sesión autenticada |

**Autorización server-side**: El botón oculto no es autorización. El check en `exigir_gestion_cuotas_pagos()` dentro de la RPC es lo que realmente impone el control. El servicio TypeScript `requerirGestionSocios()` verifica el rol *antes* de llamar a la RPC.

#### Mensajes de error en español (validación cliente y servidor):

| Escenario | Mensaje |
|-----------|---------|
| Importe cero | `El importe debe ser mayor a cero` |
| Importe negativo | `El importe debe ser mayor a cero` |
| Importe con más de 2 decimales | `El importe debe tener como máximo dos decimales` |
| Fecha futura | `La fecha de pago no puede ser futura` |
| Fecha inválida (ej. 30 de feb) | `La fecha de pago es inválida` |
| Sin sesión | `No autorizado.` |
| Bloqueo administrativo | `No autorizado.` |

---

## 2. APLICACIÓN DE PAGOS A CUOTAS

### Función principal: `aplicarPagoACuotas` (`pagos-service.ts`, líneas 240-298)

#### Flujo de trabajo:

1. **Autorización**: Mismo `requerirGestionSocios()` que registrar pago
2. **Parseo de entrada**: `aplicarPagoSchema` valida:
   - `pagoId: uuid` válido
   - `aplicaciones: array` de `{ cuotaId: uuid, importe: string }`
3. **Llamada RPC `aplicar_pago_a_cuotas`**: Ejecuta la lógica en BD

#### Distribución de pago entre varias cuotas:

La aplicación distribuye el importe pagado entre las cuotas ordenadamente:

```typescript
// Ejemplo con PAGO ID: 44444444-... y 2 aplicaciones:
// APLICACION_1: cuota CUOTA_ID, importe "3200.50"
// APLICACION_2: cuota CUOTA_ID_2, importe "2000"

// Pago total: 5200.50
// Se aplica $3200.50 a la cuota CUOTA_ID y $2000 a CUOTA_ID_2
```

#### Cálculo del saldo disponible:

```typescript
// Pago fixture (base):
{
  importe: "5200.50",
  importe_aplicado: "5200.50",
  saldo_disponible: "0.00",
  aplicaciones: [APLICACION_1, APLICACION_2]
}
```

- `saldo_disponible = importe_total - sum(importe de todas las aplicaciones activas)`
- Cuando `saldo_disponible = "0.00"`, el pago está totalmente distribuido

#### Cómo se impide aplicar más dinero del disponible:

| Nivel | Validación | Mensaje |
|-------|-----------|---------|
| **Schema Zod** (`aplicarPagoSchema`) | Valida que `aplicaciones` no esté vacío y tenga estructura correcta | Error de formato |
| **RPC `aplicar_pago_a_cuotas`** | Verifica `p_aplicaciones` no superan `p_importe` | `MENSAJE_APLICACIONES_SUPERAN_PAGO` |
| **Servicio TypeScript** (`pagos-service.ts:532-536`) | Traduce error RPC a español | `MENSAJE_APLICACIONES_SUPERAN_PAGO` |

#### Cómo se impide aplicar más dinero del saldo pendiente de una cuota:

| Nivel | Validación | Mensaje |
|-------|-----------|---------|
| **Schema Zod** (`agregarErroresDeCuotasRepetidas`) | Detecta cuotas repetidas (mismo `cuotaId`) | `MENSAJE_CUOTA_REPETIDA` |
| **RPC `aplicar_pago_a_cuotas`** | Valida que `importe aplicado por cuota` no supere `importe de la cuota` | `MENSAJE_SALDO_CUOTA_EXCEDIDO` |
| **Servicio TypeScript** | Traduce y retorna `fieldErrors.aplicaciones` | Error en campo específico |

#### Qué ocurre cuando queda dinero sin aplicar:

Escenario: Pago de $5200.50 aplicado a 2 cuotas:
- Cuota 1: $3200.50 (total cubre)
- Cuota 2: $2000.00 (total cubre)
- **Saldo restante: $0.00**

Si el total de aplicaciones es menor al importe del pago, el sistema:
- Aplica lo que puede en orden
- Deja `saldo_disponible > 0` en el registro del pago
- **No devuelve error** - es un caso de negocio permitido (pago parcial)

Ejemplo de test existente (línea 431-466 de pagos-service.test.ts):
```typescript
it("registra un pago sin aplicaciones ni observaciones", async () => {
  // Pago sin aplicaciones, saldo_disponible = importe total
  const pagoSinAplicaciones = pagoFixture({
    importe: "5200.00",
    aplicaciones: [],
    saldo_disponible: "5200.00",
  });
  // ... registro exitoso con saldo_disponible: "5200.00"
```
</>

## 3. REGLAS ECONÓMICAS

### Manejo de centavos (formato string en PostgreSQL numeric(12,2)):

| Concepto | Representación |
|----------|----------------|
| Importe $25.000 | `"25000.00"` en string |
| Pago $5.200 | `"5200.50"` en string |
| Cálculos internos | `numeric(12,2)` en BD, convertido a string en API |

### Redondeos:

- **Ninguno explícito**: Los importes vienen de la configuración `importe_mensual` (numeric(12,2))
- **Validación Zod**: `.transform()` normaliza importes `"5200,50"` → `520050` (entero de centavos) internamente, pero se muestra como `"5200.50"` en API
- **Validación RPC**: `p_importe numeric(12,2)` - la BD maneja precisión nativa

### Importes cero o negativos:

| Escenario | Validación | Resultado |
|-----------|-----------|-----------|
| `importe: "0"` | Schema Zod `min(1)` + constraint SQL | Error: `MENSAJE_IMPORTE_CERO` |
| `importe: "-100"` | Schema Zod valida `> 0` | Error: `MENSAJE_IMPORTE_CERO` |
| Importe negativo en RPC | Constraint `check (fecha_pago >= date '2000-01-01')` no impide negativos | Rechazado por schema antes de llegar a RPC |

### Pagos superiores a la deuda:

- **Sistema permite**: Aplicar pago mayor a la deuda total
- **Distribución**: Se distribuye entre cuotas hasta agotar el pago
- **Saldo resultante**: `saldo_disponible = importe_pago - sum(aplicaciones)`
- **Ejemplo**: Pago $5000 aplicado a deudas de $3000 total → `saldo_disponible: "2000.00"`, cuotas todas a "pagada"

### Aplicaciones parciales:

- **Concepto**: Pago que cubre parcialmente una o más cuotas
- **Comportamiento**:
  - Si pago $3000 y cuota cuesta $5000 → cuota queda con saldo $2000 pendiente (estado `pendiente` o `vencida`)
  - Si pago $7000 y cuota cuesta $5000 → cuota queda `pagada`, resto $2000 se aplica a siguiente cuota
- **Estado de cuota**: Calculado por `private.calcular_estado_cuota()` (regla de 3 estados: pagada/vencida/pendiente)

### Varias aplicaciones de un mismo pago:

- Estructura: `aplicaciones: [{cuotaId, importe}, {cuotaId, importe}, ...]`
- **Validación**:
  - Mismo `cuotaId` no puede aparecer dos veces (error `MENSAJE_CUOTA_REPETIDA`)
  - Total de aplicaciones ≤ importe del pago (error `MENSAJE_APLICACIONES_SUPERAN_PAGO`)
  - Aplicación por cuota ≤ importe de cuota (error `MENSAJE_SALDO_CUOTA_EXCEDIDO`)
- **Orden de aplicación**: Las aplicaciones se procesan en el orden que aparecen en el array
- **Ejemplo real** (línea 130-153 de test):
  ```typescript
  const PAGO_APLICADO = pagoFixture({
    aplicaciones: [APLICACION_1, APLICACION_2], // 2 cuotas diferentes
  });
  ```

---

## 4. SEGURIDAD Y AUDITORÍA

### Permisos server-side:

| Capa | Función | Quien ejecuta |
|------|---------|----------------|
| **Service Layer** | `requerirGestionSocios()` | TypeScript cliente |
| **RPC Level** | `private.exigir_gestion_cuotas_pagos()` | Dentro de cada RPC `SECURITY DEFINER` |
| **RLS Level** | Políticas en `public.pagos`, `public.cuotas`, etc. | Base de datos PostgreSQL |

**`exigir_gestion_cuotas_pagos()`** (migración I, línea 1542 de anular_pago, y usada también en aplicar_pago y registrar_pago):

```sql
perform private.exigir_gestion_cuotas_pagos();
```

Esta función interna valida:
1. `auth.uid() is null` → error "no autorizado"
2. `public.sesion_es_recuperacion()` → error "no autorizado"
3. `public.acceso_administrativo_bloqueado()` → error "no autorizado"
4. `public.puede_gestionar_socios() is not true` → error "no autorizado"
5. Lanza `raise exception 'no autorizado'` si falla cualquier check

**Importante**: El flujo en `pagos-service.ts` es:
1. `const acceso = await requerirGestionSocios()` → valida rol en cliente
2. **Sólo si `acceso.ok`** → llama a `acceso.supabase.rpc("anular_pago", ...)` o registrar/ aplicar
3. La RPC también ejecuta `perform private.exigir_gestion_cuotas_pagos()` → doble protección

### Protección contra operaciones duplicadas:

| Tipo | Mechanim | Ubicación |
|------|----------|-----------|
| **Doble registro de pago** | `pagos_anulacion_coherente_check` en tabla `pagos` | Migración I |
| **Doble aplicación** | `pago_aplicaciones_reversion_coherente_check` + `unique (pago_id, cuota_id) where revertida_en is null` | Migración I |
| **Doble anulación** | `UPDATE ... WHERE anulado_en is null` afecta 0 filas → error "El pago ya está anulado" | RPC `anular_pago` línea 1581-1583 |
| **Concurrencia** | `pg_advisory_xact_lock(hashtextextended('socio_cuotas:' || v_socio_id::text, 0))` | RPC `anular_pago` línea 1567-1569 |

### Transacciones y concurrencia:

- **Todas las operaciones RPC** (`registrar_pago`, `aplicar_pago_a_cuotas`, `anular_pago`) se ejecutan en una **única transacción PostgreSQL**
- **`set local lock_timeout = '10s'`** y `set local statement_timeout = '120s'` en migraciones
- **`pg_advisory_xact_lock`** bloquea por sesión transaccional, previene race conditions en el mismo socio/período
- **Si falla la transacción**: Todo se revierte (atomicidad ACID)

### Registro de eventos históricos:

**Tabla: `public.cuotas_pagos_eventos`** (migración I)

| Tipo de evento | Cuándo se inserta | Datos clave |
|----------------|-------------------|-------------|
| `configuracion_importe_actualizada` | Cuando cambia el importe mensual | `importe_nuevo`, `importe_anterior` |
| `cuota_generada` | Al generar cuota mensual | `socio_id`, `periodo`, `estado_inicial` |
| `cuota_vencida` | Al marcar cuota como vencida | `cuota_id`, `periodo` |
| `pago_registrado` | Al registrar un pago nuevo | `pago_id`, `socio_id`, `importe`, `observaciones` |
| `pago_aplicado` | Al aplicar pago a cuotas | `pago_id`, `cuota_id`, `importe_revertido` |
| `pago_anulado` | Al anular un pago | `pago_id`, `motivo`, `importe_revertido`, `aplicaciones_revertidas` |
| `aplicacion_revertida` | Al revertir una aplicación | `pago_id`, `cuota_id`, `aplicacion_id`, `motivo_reversion` |

**Trigger `proteger_cuotas_pagos_eventos`**: Protege el historial de eliminaciones/actualizaciones no autorizadas en `cuotas_pagos_eventos`.

### Integridad de los datos ante errores:

| Escenario | Comportamiento |
|-----------|----------------|
| **Error en RPC `registrar_pago`** | Transacción rollback completa | No se crea pago, no se modifican cuotas |
| **Error en RPC `aplicar_pago_a_cuotas`** | Rollback: pago no se contabiliza, aplicaciones no se marcan | El pago queda en estado "activo" para intentar nuevamente |
| **Error en RPC `anular_pago`** | Rollback: pago no se anula, aplicaciones no se reverten | El pago mantiene estado anterior intacto |
| **Error de conexión** | El cliente recibe error y puede reintentar | La transacción en BD nunca se completó |

---

## 5. TESTS

### Tests Existentes (`pagos-service.test.ts` - 51 tests relacionados con pagos):

| Área | Tests | Cobertura |
|------|-------|-----------|
| **Validación de entrada** | 7 tests | Importos, fechas, cuotas repetidas |
| **Autorización** | 10 tests | Roles, bloqueo, recuperación |
| **Operaciones exitosas** | 13 tests | Registros, aplicaciones, anulaciones |
| **Errores de RPC** | 24 tests | Traducción de errores, casos edge |
| **Respuestas inesperadas** | 7 tests | Excepciones, datos sensibles en logs |

### Tests en `pagos-schema.test.ts` - 19 tests:

| Área | Tests |
|------|-------|
| Fechas y datos generales | 12 tests |
| Aplicaciones (validaciones) | 7 tests |
| `aplicarPagoSchema y anularPagoSchema` | 7 tests |

### Casos Faltantes / Gaps Identificados:

| Categoría | Casos Faltantes | Prioridad |
|-----------|----------------|-----------|
| **Aplicación con pago distinto** | Test que verifica error cuando el pago pertenece a otro socio | Alta |
| **Aplicación con cuota ajena** | Test que verifica que no se puede aplicar ajeno | Alta |
| **Concurrentes en aplicación** | Race condition en `aplicar_pago_a_cuotas` | Media |
| **Pago con aplicaciones exceeding** | Test que fuerza importes > cuota y verifica error | Alta |
| **Historial preservado después de error** | Verificar que eventos no se crean si falla RPC | Media |
| **Múltiples pagos mismo socio** | Test con 3+ cuotas en un solo pago | Baja |
| **Aplicación con observaciones extremas** | Test con observaciones a límite máximo | Baja |
| **Validación de fecha en zona Argentina** | Test con horarios borderline (22:00 AR vs 00:00 UTC) | Media |

### Posibles Errores o Inconsistencias:

1. **Fecha futura en RPC vs Schema**:
   - Schema Zod valida formato pero no validez de fecha
   - Validez la valida la RPC en zona `America/Argentina/Buenos_Aires`
   - **Riesgo**: Si el schema cambia, podría permitir fechas que la RPC rechaza o viceversa

2. **Manejo de centavos en string vs numeric**:
   - El envío es string `"5200,50"` → Zod parsea a número 520050 (centavos) o mantiene decimal
   - **Riesgo**: Inconsistencia si el transform no está en todos los paths

3. **`saldo_disponible` puede ser > 0**:
   - El sistema permite pagar parcialmente
   - **Riesgo**: Reportes que esperan `saldo_disponible = "0.00"` para todo pagado

4. **Rol `admin_socios` vs `admin_general` en pagos**:
   - Ambos pueden registrar/ aplicar/ anular según `requerirGestionSocios()`
   - **Riesgo**: Falta diferenciación fina (ej. `admin_socios` no puede gestionar usuarios)

### Recomendaciones Priorizadas:

| # | Recomendación | Impacto |
|---|---------------|---------|
| **1** | **Añadir tests de aplicación con pago ajena/cuota ajena** | Evita bug de seguridad de acceso cruzado |
| **2** | **Añadir tests de concurrentes** en `aplicar_pago_a_cuotas` | Prev race conditions en alta concurrencia |
| **3** | **Añadir tests de pago exceeding cuota** | Valida que error `MENSAJE_SALDO_CUOTA_EXCEDIDO` funcione |
| **4** | **Revisar consistencia zona horaria** entre schema Zod y RPC | Evita fechas aceptadas en un layer y rechazadas en otro |
| **5** | **Documentar comportamiento "pago parcial"** | Clarificar para contadora qué pasa con `saldo_disponible > 0` |
| **6** | **Considerar diferenciación de permisos `admin_socios` vs `admin_general`** | Si se necesita separación de tareas futuras |

### Resumen Ejecutivo

El flujo de pagos en CDA está bien estructurado con:
- **Validación dual** (cliente Zod + RPC PostgreSQL)
- **Autorización centralizada** server-side
- **Historial auditado** sin eliminaciones físicas
- **Regla de 3 estados** para cuotas (pagada/vencida/pendiente)
- **Transacciones atómicas** con protecciones de concurrencia

**Puntos fuertes**:
- Mensajes en español claros y accionables
- Errores diferenciados por campo (no solo banner superior)
- RLS y policies activas en todas las tablas
- Backtrace de eventos para auditoría completa

**Áreas de oportunidad**:
- Cobertura de tests para edge cases de aplicación
- Validación consistente de fechas en zonas
- Tests de concurrencia
- Documentación del comportamiento partial payment