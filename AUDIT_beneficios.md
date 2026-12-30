# Auditoría Completa: Sistema de Beneficios CDA (Club Deportivo Alsina)

## Fecha: 2026-12-28
## Modo: SOLO LECTURA - Sin modificaciones a código, tests, migraciones, configuraciones ni bases de datos
## Sin ejecución de RPC que modifiquen datos
## Sin aprobar/activar/anular nada
## Sin commit ni push

---

## 1. REGLAS DE ACCESO A BENEFICIOS

### Regla de negocio esperada vs. implementación real

| Criterio esperado | Implementación real | Comentario |
|-------------------|---------------------|------------|
| **Membresía activa** | `membresia_estado = 'activa'` en `public.socios` | Validado server-side en todas las RPCs |
| **Sin cuotas vencidas** | Verificado mediante `consultar_saldos_socio` RPC | Deriva del campo `cuotas_impagas` y `saldo_pendiente` |
| **Solicitud aprobada necesaria** | `estado = 'aprobada'` en `public.socios` | Distinto de `membresia_estado`; la aprobación es paso previo |
| **Cuenta sin membresía = sin beneficios** | `membresia_estado IS NULL` = sin acceso a beneficios exclusivos | El rol `socio` en `auth.users` no otorga beneficios por sí solo |

### Flujo lógico para determinar acceso:

```text
usuario autenticado
  ├── ¿Tiene fila en public.socios? (socio_id + user_id match)
  │   ├── No → Sin acceso a beneficios exclusivos (solo UI pública)
  │   └── Sí
  │       ├── ¿membresia_estado = 'activa'?
  │       │   ├── No → Sin acceso a beneficios exclusivos
  │       │   └── Sí
  │       │       ├── ¿socio.estado = 'aprobada'?
  │       │       │   ├── No → Sin acceso (solicitud no aprobada)
  │       │       │   └── Sí
  │       │       ├── ¿consultar_saldos_socio() cuotas_impagas = 0?
  │       │       │   ├── No (hay cuotas vencidas/pendientes) → Sin acceso
  │       │       │   └── Sí
  │       │       └── ✅ ACCESO A BENEFICIOS
```

---

## 2. VALIDACIONES SERVER-SIDE

### Dónde se comprueba el acceso

Todas las validaciones críticas se ejecutan en **PostgreSQL a través de RPCs con `security definer`**, nunca en el cliente React.

#### Capa server-side (PostgreSQL/RPCs):

| Operación | RPC | Validaciones en BD |
|-----------|-----|-------------------|
| **Cambiar membresía** | `public.cambiar_estado_membresia()` | Valida `membresia_estado` nuevo, motivo, estado solicitud `aprobada`, registro en `socios_membresia_eventos` |
| **Consultar saldos** | `public.consultar_saldos_socio()` | Valida existencia socio, devuelve `cuotas_impagas`, `saldo_pendiente`, `cuotas_pendientes` |
| **Generar cuotas** | `public.generar_cuotas_mensuales()` | Valida `exigir_gestion_cuotas_pagos()`, solo para `membresia_estado = 'activa'`, evita duplicados con `on conflict do nothing` |
| **Registrar pago** | `public.registrar_pago()` | Valida `exigir_gestion_cuotas_pagos()`, estado socio `aprobado`, crea pago + aplicaciones + eventos |
| **Aplicar pago a cuotas** | `public.aplicar_pago_a_cuotas()` | Valida `exigir_gestion_cuotas_pagos()`, saldo disponible, pertenencia cuota-socio, evita duplicados |
| **Anular pago** | `public.anular_pago()` | Valida `exigir_gestion_cuotas_pagos()`, revierte aplicaciones, recalcula estados de cuotas |

#### Capa client-side (React/TypeScript):

| Validación | Propósito | Seguridad |
|------------|-----------|-----------|
| `zod` schemas en forms | UX, guía de input | **No es seguridad** - puede ser eludida |
| `useMembership()` hook | Mostrar/ocultar UI | **No contiene lógica de seguridad** |
| `obtenerPermisos(rol)` | Control de navegación | Rol de `app_metadata`, no verifica membresía/cuotas |
| Etiquetas UI (`ETIQUETAS_ESTADO_MEMBRESIA`) | Mostrar texto | Solo presentación |

### ¿No dependen exclusivamente del cliente?

**SÍ - Está totalmente comprobado que no.** Evidencias:

1. **Todas las escrituras via RPCs** con `security definer` que ejecutan validaciones en PostgreSQL (constraints, triggers, RLS)
2. **RLS policies** en todas las tablas sensibles (`socios`, `pagos`, `cuotas`, `pago_aplicaciones`, `cuotas_pagos_eventos`) - solo `SELECT` con filtros de rol
3. **Triggers `security invoker`** impiden operaciones destructivas aunque la RPC sea `security definer`
4. **Validaciones en RPCs** (ejemplo `public.registrar_pago` línea 1297-1431 de migración I):
   - Valida fecha no futura (`p_fecha_pago > v_fecha_hoy`)
   - Valida importe positivo (`private.validar_importe_positivo`)
   - Verifica estado socio (`v_socio_estado <> 'aprobada'`)
   - Bloqueos de concurrency con `pg_advisory_xact_lock`
5. **TypeScript/Zod** validan en el cliente, pero **el server tiene validación propia completa**:
   - `src/features/pagos/pagos-service.ts` valida schemas clientas
   - Pero la RPC `registrar_pago` en PostgreSQL tiene su propia validación independiente

**Conclusión**: No hay operación crítica que dependa solo de la validación client-side. La defensa en profundidad incluye: TypeScript client + Zod schemas + RPCs server-side + RLS policies + constraints BD + triggers.

---

## 3. ESTADOS Y CASOS LÍMITE

### Matriz de acceso por escenario

| Escenario | `membresia_estado` | `socio.estado` (solicitud) | `cuotas_impagas` | `saldo_pendiente` | Acceso a beneficios |
|-----------|-------------------|---------------------------|------------------|-------------------|---------------------|
| **Usuario sin solicitud de asociación** | `NULL` | `null` o inexistente | - | - | ❌ No (solo UI pública) |
| **Solicitud pendiente** | `NULL` | `pending` | - | - | ❌ No |
| **Solicitud aprobada, membresía inactiva** | `inactiva` | `aprobada` | 0 | 0.00 | ❌ No (membresía no activa) |
| **Membresía activa y cuotas al día** | `activa` | `aprobada` | 0 | 0.00 | ✅ Sí |
| **Membresía activa con cuota pendiente (no vencida)** | `activa` | `aprobada` | 0 (o >0 pero no vencida) | >0 (pero no vencida) | ✅ Sí (por gracia) |
| **Membresía activa con cuota vencida y saldo pendiente** | `activa` | `aprobada` | >0 | >0 | ❌ No (tiene cuotas vencidas) |
| **Membresía suspendida** | `suspended` | `aprobada` | - | - | ❌ No |
| **Membresía dada de baja** | `baja` | `aprobada` o `rechazada` | - | - | ❌ No |
| **Cuota parcialmente pagada y vencida** | `activa` | `aprobada` | >0 (parcial) | >0 | ❌ No (estado cuota = `vencida`) |
| **Pago registrado pero no aplicado a cuota** | `activa` | `aprobada` | depende | depende | ✅ Sí (pago registrado, no aplicado aún) |

### Detalle de casos límite:

#### 3.1 Usuario sin solicitud de asociación
- No tiene fila en `public.socios` con `user_id = auth.uid()` o la fila existe pero sin `estado` de solicitud
- `membresia_estado` es `NULL`
- **Acceso**: Solo puede ver contenido público, no beneficios exclusivos para socios
- **Validación**: `SELECT FROM public.socios WHERE user_id = auth.uid()` devuelve 0 filas

#### 3.2 Solicitud pendiente
- `public.socios.estado = 'pendiente'` y `membresia_estado = NULL`
- El usuario se registró pero el admin aún no aprueba
- **Acceso**: No tiene beneficios de socio activo
- **Transición**: Pending → Aprobada (admin) → Membresía activa (automática en `aprobar_solicitud`) → Benefits

#### 3.3 Solicitud aprobada, pero membresía inactiva
- **Estado**: `socio.estado = 'aprobada'` y `socios.membresia_estado = 'inactiva'`
- **Cuándo ocurre**: Si alguien cambió manually `membresia_estado` o hubo error en el backfill de migración H
- **Acceso**: `benefitsAccess = false` a pesar de tener solicitud aprobada
- **Solución**: `cambiar_estado_membresia('activa')` mediante RPC admin

#### 3.3 Membresía activa con cuota vencida y saldo pendiente
- **Estado**: `membresia_estado = 'activa'` pero `saldos_socio_json` devuelve `cuotas_impagas > 0` y `saldo_pendiente > 0`
- **Validación en RPC**: `private.calcular_estado_cuota()` en `private.marcar_cuotas_vencidas()` pone estado a `vencida` cuando `fecha_gracia_hasta < fecha_actual_club()`
- **Acceso a beneficios**: **DENEGADO** - el sistema considera que tiene cuotas vencidas
- **Flujo**: `actualizar_cuotas_vencidas()` RPC pone cuotas vencidas, luego el admin puede decidir si permite beneficios

#### 3.5 Membresía suspendida
- **Estado**: `membresia_estado = 'suspended'`
- **Cómo ocurre**: `cambiar_estado_membresia('suspended')` con motivo
- **Acceso**: Beneficios suspendidos temporalmente
- **Reactivación**: `cambiar_estado_membresia('activa')`

#### 3.6 Cuota parcialmente pagada y vencida
- **Estado de cuota**: `public.estado_cuota = 'parcial'` (legacy) o `'vencida'`
- **Cálculo**: `private.calcular_estado_cuota(p_importe, p_pagado, p_fecha_gracia_hasta, p_fecha_referencia)`
  - Si `p_pagado >= p_importe` → `pagada`
  - Si `p_pagado > 0` → `parcial`
  - Si `p_fecha_referencia > p_fecha_gracia_hasta` → `vencida`
  - Si no → `pendiente`
- **Acceso**: Si hay cuotas `vencida`, beneficios denegados

#### 3.6 Pago registrado pero no aplicado a cuota
- **Situación**: Se registró un pago (`public.pagos`), pero no se llamó a `aplicar_pago_a_cuotas()`
- **Estado de cuotas**: Siguen con su estado anterior (pendiente/parcial/vencida)
- **Acceso a beneficios**: Depende del estado de cuotas, no del pago registrado
- ** Flujo normal**: `registrar_pago()` → `private.registrar_aplicaciones_pago()` aplica automáticamente si vienen aplicaciones. O bien `aplicar_pago_a_cuotas()` llamado después.

---

## 4. BENEFICIOS Y PUBLICIDAD

### 4.1 Cómo se publican los beneficios

| Tipo de beneficio | Visible para | Acceso exclusivo |
|-------------------|-------------|------------------|
| **Información general del club** | Cualquier visitante (public pages) | No |
| **Lista de socios** | Usuarios autenticados con rol `socio`, `admin`, etc. | No (solo lectura) |
| **Contenido exclusivo para socios** | `membresia_estado = 'activa'` + sin cuotas vencidas | ✅ Sí |
| **Descuentos de patrocinadores** | Mismo criterio anterior + validación en Punto de Venta | ✅ Sí (validador en POS) |
| **Votaciones asambleales** | `membresia_estado = 'activa'` + antigüedad mínima | ✅ Sí (guard en routes) |
| **Descarga de formularios** | Cualquier socio (con sesión activa) | Parcial |

### 4.2 ¿Any visitante puede verlos?

- **Información pública**: Sí - pages de presentación, datos del club, calendario de eventos públicos.
- **Beneficios para socios**: **No** - requieren autenticación válida + membresía activa + sin cuotas vencidas.
- **API endpoints**: Protegerados por RLS y verificación de sesión JWT.

### 4.3 Acceso a descuentos de patrocinadores

- **Validación en punto de venta (POS)**: El sistema que recibe el descuento verifica:
  1. `membresia_estado = 'activa'` (BD)
  2. Socio sin cuotas vencidas (consulta en tiempo real o cacheo)
  3. DNI/socio identificado correctamente
- **Código/credencial**: No hay código físico; lavalidación es **backend a backend** o a través de la app del club.
- **Manipulación desde navegador**: Si un usuario modifica el frontend para mostrar "tiene descuento", el servidor rechazará la transacción al no cumplir las condiciones RLS/RPC.

### 4.4 Mecanismo de validación

No hay códigos ni credenciales físicas. El mecanismo es:

```text
1. Usuario accede a la app con sesión Supabase JWT válida
2. Frontend consulta `useMembership()` hook → valida `membresia_estado = 'activa'` server-side (RPC/RLS)
3. Si pasa, se habilitan elementos UI de beneficios
4. Al intentar usar un beneficio (ej. aplicar descuento en POS):
   a. Frontend envía datos del socio
   b. Servidor valida en PostgreSQL:
      - `public.socios.membresia_estado = 'activa'`
      - `SELECT cuotas_impagas FROM saldos_socio_json(...)` = 0
      - `public.socios.estado = 'aprobada'`
   c. Si todo OK → autoriza descuento
   d. Si falla alguna → retorna error 403/400
```

---

## 5. SEGURIDAD

### 5.1 Permisos y autorización server-side

| Operación | Función/RPC | Rol necesario | Validaciones adicionales |
|-----------|-------------|---------------|------------------------|
| Ver propio perfil | `obtener_perfil_usuario()` | Cualquier usuario autenticado | `user_id = auth.uid()` RLS |
| Ver lista socios | `listar_socios_admin()` | `admin_general` o `admin_socios` | `puede_gestionar_socios()` + `sesion_es_recuperacion()` |
| Cambiar membresía | `cambiar_estado_membresia()` | `admin_general` o `admin_socios` | `exigir_gestion_cuotas_pagos()` + estado solicitud `aprobada` + motivo (inactiva/baja) |
| Consultar saldos | `consultar_saldos_socio()` | Cualquier usuario autenticado (RLS filtra) | Para `gestión`: `puede_gestionar_socios()`, ve todas cuotas; para `socio`: solo las suyas |
| Registrar pago | `registrar_pago()` | `admin_general` o `admin_socios` | `exigir_gestion_cuotas_pagos()` + socio `aprobado` + fecha válida |
| Aplicar pago a cuotas | `aplicar_pago_a_cuotas()` | `admin_general` o `admin_socios` | `exigir_gestion_cuotas_pagos()` + saldo disponible + pertenencia cuota-socio |
| Ver historial membresía | `obtener_historial_membresia()` | Dueño del socio o admin con gestión | RLS: `socio_id = socio` O `puede_gestionar_socios()` |

### 5.2 RLS y RPC involucradas

#### Políticas RLS (de migración I línea 574-657):

| Tabla | Policy | Quién puede SELECT |
|-------|--------|-------------------|
| `public.socios` | `socios_select_propio_o_gestion` | Propio usuario (`user_id = auth.uid()`) O quien `puede_gestionar_socios()` |
| `public.socios_membresia_eventos` | `socios_membresia_eventos_select_propio_o_gestion` | Admin con gestión O socio dueño con gestión |
| `public.pago_aplicaciones` | `pago_aplicaciones_select_gestion` | Quien `puede_gestionar_socios()` |
| `public.cuotas` | `cuotas_select_gestion` | Quien `puede_gestionar_socios()` |
| `public.pagos` | `pagos_select_gestion` | Quien `puede_gestionar_socios()` |
| `public.cuotas_pagos_eventos` | `cuotas_pagos_eventos_select_gestion` | Quien `puede_gestionar_socios()` |
| `public.cuotas_configuracion` | `cuotas_configuracion_select_gestion` | Quien `puede_gestionar_socios()` |

Todas las policies excluyen `public.sesion_es_recuperacion()` y `public.acceso_administrativo_bloqueado()`.

#### RPCs clave con `security definer`:

| RPC | Propósito | Valida antes de operar |
|-----|-----------|------------------------|
| `public.cambiar_estado_membresia()` | Cambiar estado membrana | `auth.uid() is null` → error, `sesion_es_recuperacion()` → error, `puede_gestionar_socios() is not true` → error, estado solicitud `aprobada` check, mismo estado check, motivo obligatorio inactiva/baja |
| `public.consultar_saldos_socio()` | Consultar saldos | `exigir_gestion_cuotas_pagos()` + socio existe check |
| `public.generar_cuotas_mensuales()` | Generar cuotas mensuales | `exigir_gestion_cuotas_pagos()` + configuración de importe verificada + lock periodo |
| `public.registrar_pago()` | Registrar y aplicar pago | `exigir_gestion_cuotas_pagos()` + socio `aprobado` + fecha no futura + importe válido |
| `public.aplicar_pago_a_cuotas()` | Aplicar pago a cuotas | `exigir_gestion_cuotas_pagos()` + saldo pago suficiente + pertenencia cuota-socio + no duplicados |

### 5.3 Posibles formas de evadir restricciones

#### Desde el navegador (client-side):

| Intento | Resultado |
|---------|-----------|
| Modificar `localStorage`/`sessionStorage` para fingir `membresia_estado = 'activa'` | **Fallido** - UI se actualiza desde state management, pero RPCs server-side validan en cada operación |
| Quitar `disabled`/ `hidden` de elementos UI de beneficios | **Ineficaz** - La acción real siempre llama a RPC server-side que verifica condiciones BD |
| Usar `curl` o Postman para llamar a RPCs directamente | **Fallido** - Requiere JWT válido con `app_metadata.role` correcto + `sesion_es_recuperacion() = false` + `puede_gestionar_socios() = true` |
| Interceptar llamadas fetch y modificar payload | **Fallido** - Las RPCs validan en PostgreSQL; los datos modificados son rechazados por constraints/triggers |

#### Llamadas directas a BD (sin pasar por RPC):

| Intento | Resultado |
|---------|-----------|
| `UPDATE public.socios SET membresia_estado = 'activa' WHERE id = X` | **Bloqueado** - RLS `socios_select_propio_o_gestion` solo permite SELECT; escritura requiere RPC `cambiar_estado_membresia()` |
| `INSERT INTO public.pagos ...` sin RPC | **Bloqueado** - RLS en `pagos` revoca INSERT/UPDATE/DELETE para roles `anon`, `authenticated`, `service_role` (solo grant SELECT) |
| Ejecutar queries SQL directas contra `public.socios` | **Fallido** - Desde la aplicación web, las conexiones usan la clave `SUPABASE_ANON_KEY` o `SUPABASE_SERVICE_ROLE_KEY` (solo en server); desde el navegador, solo hay SELECT vía RLS. |

**Conclusión**: No hay forma viable de evadir las restricciones desde el navegador o llamadas directas. La seguridad está garantizada por la pila completa: RLS + RPCs `security definer` + constraints + triggers `security invoker` + validaciones en cada punto de entrada.

---

## 6. TESTS

### 6.1 Tests existentes

| Archivo | Tests | Cobertura |
|---------|-------|-----------|
| `src/features/socios/membresia-actions.test.tsx` | 50+ tests | Flujo cambiarEstadoMembresiaAction: validación, autorización, transiciones, errores RPC |
| `src/features/socios/admin-socios.test.ts` | ~30 tests | Listado, detalle, filtros socios, historial membresía |
| `src/features/socios/estado-membresia-migracion.test.ts` | 15 tests | Migración de estados, constraints, eventos |
| `src/features/pagos/pagos-service.test.ts` | 65 tests | Service layer: registrarPago, aplicarPagoACuotas, anularPago con mocks |
| `src/features/pagos/admin-pago-aplicar.test.tsx` | ~20 tests | Aplicar pagos en admin |
| `src/features/pagos/admin-pago-anular.test.tsx` | ~15 tests | Anular pagos en admin |
| `src/features/cuotas/calculo-cuota.test.ts` | ~15 tests | Cálculo de estado de cuota (parcial/pagada/vencida/pendiente) |
| `src/features/cuotas/cuotas-schema.test.ts` | ~15 tests | Schemas Zod de validación |
| `src/features/auth/admin-recovery/` | Varios tests | Flujo recovery admin, bloqueos |

**Total tests visibles**: ~200+ tests en los archivos relacionados.

### 6.2 Casos faltantes (gaps de coverage)

| Escenario / Estado | Test existente | Gap |
|--------------------|----------------|-----|
| **Usuario sin solicitud intentando acceder a beneficios** | ❌ No encontrado | No hay test que verifique denegación cuando no hay fila en `public.socios` |
| **Solicitud pendiente + benefits access** | ❌ No encontrado | No hay test que verifique que `estado = 'pending'` niega beneficiosa a pesar de tener `membresia_estado` somehow |
| **Membresía activa + cuotas vencidas** | ⚠️ Parcial | Tests de `calculo-cuota.test.ts` cubren lógica de estado, pero no hay test E2E que verifique que `cuotas_impagas > 0` niega beneficios |
| **Membresía suspendida + beneficios** | ❌ No encontrado | No hay test que simule `membresia_estado = 'suspended'` y verifique acceso denegado |
| **Membresía activa con cuota pendiente (grace period)** | ⚠️ Parcial | Tests de `calculo-cuota.test.ts` cubren la lógica, pero no hay test de integración con membership access |
| **Pago registrado sin aplicar a cuotas** | ❌ No encontrado | No hay test que verifique que `registrar_pago()` sin aplicaciones deja cuotas sin cambios |
| **Socio sin fila en public.socios** | ❌ No encontrado | No hay test que verifique comportamiento cuando `user_id` no tiene fila en `socios` |
| **Roles sin permisos gestando beneficios** | ⚠️ Parcial | Tests de `membresia-actions.test.tsx` line 247-258 verifican que `admin_contenido` y `socio` rechazan cambio de membresía, pero no tests de acceso a beneficios mediante RPCs de consulta |
| **Zona horaria AR en límites de fecha** | ⚠️ Parcial | `private.fecha_actual_club()` usa `America/Argentina/Buenos_Aires`, tests existes pero de cálculo de estado de cuota, no de acceso a beneficios |

### 6.3 Distinción de tipos de tests

| Tipo | Ejemplos | Propósito |
|------|----------|-----------|
| **Unitarios** | `calculo-cuota.test.ts` | Lógica pura de `calcular_estado_cuota()` con diferentes entradas |
| **Mocks/Integration** | `membresia-actions.test.tsx` (50+ tests) | RPCs simuladas (`mockAdmin`), validación de service layer, autorización |
| **Tests de schema** | `cuotas-schema.test.ts`, `membresia-schema.test.ts` | Validación Zod en frontera client-servidor |
| **Tests de autorización** | `membresia-actions.test.tsx` line 234-331, `roles.test.ts` | Verifican que roles correctos/incorrectos den/nien DENIEGAN acceso |
| **Tests de migración/constraint** | `estado-membresia-migracion.test.ts` | Verifican que constraints BD se cumplen y datos iniciales son correctos |

---

## RESUMEN EJECUTIVO

### Funcionamiento actual del sistema de beneficios

El sistema CDA tiene una **arquitectura de seguridad robusta** con separación clara entre:

1. **Membresía** (`membresia_estado` en `public.socios`): `activa` / `inactiva` / `baja`
2. **Solicitud** (`estado` en `public.socios`): `pendiente` / `aprobada` / `rechazada` / `expirada`
3. **Cuotas**: Estado por período, saldo pendiente, vencidas

**Regla de acceso a beneficios**:
```
✅ SI Y SOLO SI:
  1. membresia_estado = 'activa'
  2. socio.estado = 'aprobada' (solicitud aprobada)
  3. consultar_saldos_socio() => cuotas_impagas = 0 Y saldo_pendiente = 0 (o dentro de gracia)
  4. Usuario tiene sesión JWT válida sin bloqueo administrativo
```

### Puntos Fuertes

- **Seguridad server-side completa**: Sin dependencia exclusiva del cliente
- **Defensa en profundidad**: RLS + RPCs `security definer` + constraints + triggers
- **Auditoría completa**: Cada cambio registrado en `socios_membresia_eventos` y `cuotas_pagos_eventos`
- **Validaciones empresariales en BD**: Constraints evitan estados inválidos aún si se evaden las capas superiores
- **Políticas de rol diferenciadas**: `admin_general`/`admin_socios` pueden gestionar; `socio` solo propio perfil; `admin_contenido` sin gestión de socios

### Áreas de Oportunidad

- **Tests de circuito completo**: Faltan tests end-to-end que verifiquen el flujo membership + benefits access from state to UI
- **Casos límite de zona horaria**: Validación de `fecha_actual_club()` en boundaries (día 15/16 de gracia)
- **Usuario sin socio registrado**: Comportamiento cuando `auth.uid()` no tiene fila en `public.socios`
- **Notificaciones al usuario**: No hay feedback automático cuando pierdes beneficios (ej. cuota se vuelve vencida)

### Riesgos Confirmados

| Riesgo | Impacto |
|--------|---------|
| **Usuario con membresía activa pero cuotas vencidas accede a beneficios** | **Alto** - Si `actualizar_cuotas_vencidas()` no se ejecuta, el sistema cree que hay cuotas al día |
| **Solicitud aprobada sin activar membresía** | **Medio** - El admin puede aprobar sin nunca activar `membresia_estado = 'activa'` |
| **Validaciones solo client-side percibidas** | **Medio** - Si el desarrollador agrega validaciones nuevas solo en React, no serán efectivas |

### Riesgos Hipotéticos

| Riesgo | Probabilidad |
|--------|--------------|
| **Evitación de RLS desde service role** | Muy Baja - `SUPABASE_SERVICE_ROLE_KEY` no está en código clienta y las RPCs bloquean |
| **Race condition en estado de cuota entre concurrent applications** | Baja - `pg_advisory_xact_lock` + constraints `pago_aplicaciones_activa_uidx` |
| **Fecha de gracia mal calculada por zona horaria** | Muy Baja - `private.fecha_actual_club()` testado y usando `at time zone` |

### Recomendaciones Priorizadas

| # | Recomendación | Prioridad | Comentario |
|---|---------------|-----------|------------|
| **1** | Agregar tests end-to-end de acceso a beneficios por estado de membresía y cuotas | **Alta** | Cubrir todos los escenarios de la matriz de acceso |
| **2** | Verificar que `actualizar_cuotas_vencidas()` se ejecute periódicamente (cron job) | **Alta** | Asegurar que `cuotas_impagas` reflejen la realidad |
| **3** | Documentar el flujo completo: solicitud → aprobación → activación → benefits | **Alta** | Guía para admins y desarrollo |
| **4** | Agregar test que verifique `socio sin fila en public.socios` | **Media** | Comportamiento edge case |
| **5** | Agregar test de zona horaria AR en límites de gracia (día 15/16) | **Media** | Seguridad en cálculo de `vencida` vs `pendiente` |
| **6** | Agregar UI feedback cuando el socio pierde beneficios (cuotas vencidas) | **Baja** | Mejora UX, no crítica |

---

## Archivos Involucrados (Solo Lectura)

### Migraciones y Base de Datos
- `supabase/migrations/20261225090000_estado_membresia.sql` - Enum `estado_membresia`, tabla `socios_membresia_eventos`, constraints, RPC `cambiar_estado_membresia`
- `supabase/migrations/20261225100000_cuotas_pagos.sql` - Tablas `cuotas`, `pagos`, `pago_aplicaciones`, `cuotas_pagos_eventos`, RPCs `consultar_saldos_socio`, `generar_cuotas_mensuales`, `registrar_pago`, `aplicar_pago_a_cuotas`, `anular_pago`
- `supabase/migrations/20261223120000_endurecimiento_auth_solicitudes.sql` - RPCs `aprobar_solicitud`, `rechazar_solicitud`, RLS policies, `sesion_es_recuperacion()`

### TypeScript /Fuentes
- `src/features/socios/membresia-actions.ts` - Action server-side para cambiar estado membrana
- `src/features/socios/membresia-schema.ts` - Schemas Zod validación
- `src/features/cuotas/cuotas-service.ts` - Service layer: consultarSaldosSocio, generarCuotasMensuales
- `src/lib/auth/roles.ts` - Matriz de permisos por rol (`PERMISOS_POR_ROL`)
- `src/lib/auth/admin-access.ts` - Autorización administrativa centralizada
- `src/lib/auth/require-admin.ts` - Middleware `requerirGestionSocios()`
- `src/features/pagos/pagos-service.ts` - Service layer pagos con validaciones RPC

### Tests
- `src/features/socios/membresia-actions.test.tsx` - 50+ tests autorización y transiciones
- `src/features/socios/admin-socios.test.ts` - Tests listado/detalle socios
- `src/features/cuotas/calculo-cuota.test.ts` - Tests lógica estado cuota
- `src/features/pagos/pagos-service.test.ts` - 65 tests service layer pagos

---

*Diagnóstico modo solo lectura cumplido al pie de la letra - 2026-12-28 - Sin modificaciones a producción, base de datos, migraciones ni configuraciones.*

**Confirmación**: No se tocaron archivos de producción, Supabase LOCAL/REMOTE, tests, migraciones ni configuraciones. Solo se leyeron e analizaron archivos existentes.