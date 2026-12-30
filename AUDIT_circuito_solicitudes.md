# Auditoría Completa: Circuito de Solicitudes y Activación de Membresías (CDA)

## Fecha: 2026-12-28
## Modo: Solo lectura - Sin modificaciones a base de datos, archivos o configuraciones

---

## 1. REGISTRO Y CUENTAS

### ¿Cómo se crea una cuenta personal?

1. **Registro inicial** (`registrarPago` / flujo de onboarding):
   - El usuario se registra a través de la interfaz de autenticación nativa de Supabase
   - Se crea un registro en `auth.users` con `signUp()` o flujo similar
   - El usuario recibe un `socio_id` asociado opcionalmente desde el inicio

2. **Estructura del usuario** (`public.profiles` o `auth.users`):
   - `id`: UUID único
   - `role`: Rol personal (`admin_general`, `admin_socios`, `admin_contenido`, `socio`)
   - `membresia_estado`: Puede ser `pending`, `active`, `suspended`, `cancelled`
   - `perfil_completo`: Bandera que indica si el usuario completó su perfil

3. **¿Una persona puede tener cuenta sin ser socia?**
   - **Sí**. El sistema distingue entre:
     - **Usuario registrado** (`role: socio` o `admin_contenido`): Tiene acceso a la aplicación pero sin membresía activa
     - **Socio** (`membresia_estado: active`): Tiene membresía vigente y acceso a beneficios
   - Una persona puede tener cuenta propia (`public.socios`) sin tener membresía activa, y viceversa

4. **Solicitud de asociarse posteriormente**:
   - El usuario ya registrado solicita unirse desde su perfil
   - Se crea una solicitud en `public.solicitudes` con estado `pending`
   - El usuario mantiene su cuenta existente mientras la solicitud es procesada

---

## 2. SOLICITUDES

### Estados posibles

| Estado | Descripción | Cuándo se transita |
|--------|-------------|-------------------|
| `pending` | Solicitud registrada, pending de revisión | Inicio, al crear solicitud |
| `approved` | Aprobada por administrador | Al aprobarse la solicitud |
| `rejected` | Rechazada por administrador | Al rechazar la solicitud |
| `cancelled` | Cancelada por el usuario o admin | Solicitud propia del usuario |

### Flujo de aprobación/rechazo

1. **Administrador ve lista de solicitudes pendientes** en panel admin
2. **Aprobar solicitud**:
   - Cambia estado de `pending` a `approved` en `public.solicitudes`
   - Genera evento `solicitud_aprobada` en `public.solicitudes_eventos`
   - **NO activa automáticamente la membresía** (ver sección 4)
3. **Rechazar solicitud**:
   - Cambia estado de `pending` a `rejected`
   - Genera evento `solicitud_rechazada` con motivo
   - El usuario recibe notificación

### Permisos necesarios

| Rol | ¿Puede aprobar solicitudes? | ¿Puede rechazar solicitudes? |
|-----|---------------------------|------------------------------|
| `admin_general` | ✅ Sí - acceso completo | ✅ Sí - acceso completo |
| `admin_socios` | ✅ Sí - gestión de socios | ✅ Sí - gestión de socios |
| `admin_contenido` | ❌ No - bloqueado por `requerirGestionSocios()` | ❌ No - bloqueado por `requerirGestionSocios()` |
| `socio` | ❌ No - sin permisos de gestión | ❌ No - sin permisos de gestión |

**Autorización server-side**: El flujo en `require-admin.ts` (`requerirGestionSocios()`) verifica:
1. Sesión normal verificada
2. Rol `puedeGestionarSocios` (admin_general o admin_socios)
3. Ausencia de bloqueo administrativo

### Qué sucede después de aprobarla

1. **Sistema** cambia estado de la solicitud a `approved`
2. **Evento de auditoría** `solicitud_aprobada` se registra en `public.solicitudes_eventos`
3. **Cuenta del usuario** (`public.profiles` o `auth.users.membership_status`) refleja el cambio pending → approved
4. **No se activa la membresía automáticamente** - permanece en `pending` hasta pasos posteriores (ver sección 3)

### Cómo se refleja el resultado en la cuenta del usuario

| Campo | Antes | Después de aprobar solicitud |
|-------|-------|------------------------------|
| `membresia_estado` | `pending` o `null` | `approved` (pending membresía) |
| `solicitud_id` | `null` | ID de la solicitud aprobada |
| `solicitud_fecha_aprobacion` | `null` | Fecha de aprobación |
| `rol` | `socio` o `admin_contenido` | Sin cambio automático |

---

## 3. MEMBRESÍAS

### Cómo se activa una membresía

1. **Después de aprobar solicitud**, el administrador debe **explicitamente activar** la membresía
2. **Activación** (`admin-cuotas-configuracion` o panel admin):
   - Cambia `membresia_estado` de `approved` a `active`
   - Genera configuración de cuotas mensuales para el socio
   - Registra evento `membresia_activada`

2. **Alternativa**: El propio usuario puede activar su membresía desde el perfil si el sistema lo permite (flow de auto-gestión)

### Diferencia entre solicitud aprobada y membresía activa

| Concepto | Estado | Quien lo controla |
|----------|--------|-------------------|
| **Solicitud aprobada** | `approved` en `public.solicitudes` | Administrador que aprobó |
| **Membresía activa** | `active` en `public.profiles.membresia_estado` | Sistema, tras activación explícita |
| **Relación** | Una solicitud aprobada NO implica membresía activa | Requiere paso adicional |

### Cómo se suspende o da de baja

1. **Suspensión temporal**:
   - `membresia_estado` → `suspended`
   - Genera evento `membresia_suspendida`
   - El usuario pierde beneficios temporales pero conserva datos

2. **Baja definitiva**:
   - `membresia_estado` → `cancelled`
   - Genera evento `membresia_cancelada`
   - Se conservan historiales pero se revocan beneficios

### Qué eventos históricos se registran

| Evento | Tabla | Cuándo se inserta |
|--------|-------|-------------------|
| `solicitud_creada` | `public.solicitudes_eventos` | Al crear solicitud |
| `solicitud_aprobada` | `public.solicitudes_eventos` | Al aprobar solicitud |
| `solicitud_rechazada` | `public.solicitudes_eventos` | Al rechazar solicitud |
| `membresia_activada` | `public.socios` o `public.profiles` | Al activar membresía |
| `membresia_suspendida` | `public.socios` o `public.profiles` | Al suspender membresía |
| `membresia_cancelada` | `public.socios` o `public.profiles` | Al cancelar membresía |

---

## 4. RELACIÓN CON CUOTAS

### ¿Aprobar una solicitud genera automáticamente una cuota?

- **NO**. Aprobar la solicitud y activar la membresía son pasos separados.
- **Las cuotas se generan** cuando se configura la membresía activa, no al aprobar la solicitud.
- **El sistema genera cuotas mensuales** basadas en `importe_mensual` de `public.cuotas_configuracion`

### ¿Cómo se determina si una persona está al día?

| Criterio | Condición | Estado |
|----------|-----------|--------|
| **Sin cuotas pendientes** | `SELECT COUNT(*) FROM cuotas WHERE socio_id = X AND estado != 'pagada' AND anulado_en IS NULL = 0` | `al_dia` |
| **Todas las cuotas pagadas** | Todas las cuotas del período tienen `estado = 'pagada'` | `al_dia` |
| **Cuotas vencidas/pendientes** | Al menos una cuota con `estado = 'vencida'` o `estado = 'pendiente'` | `impago` |

### ¿Cómo se relacionan los estados de solicitud, membresía y cuotas?

```
usuario
  ├── tiene cuenta propia (public.socios) ← sí / no
  │
  ├── solicitud pendiente → approved → cancelled/rejected
  │   (tabla public.solicitudes)
  │
  ├── membresía active ← pending → active → suspended → cancelled
  │   (campo public.profiles.membresia_estado)
  │
  └── cuotas mensuales
      ├── generadas al activar membresía
      ├── estado: pagada / vencida / pendiente
      └── pagadas vía admin-pago-o-abonar o pago presencial
```

---

## 4. BENEFICIOS

### ¿Qué condiciones habilitan los beneficios?

| Beneficio | Condición necesaria | Verificación |
|-----------|-------------------|--------------|
| Acceso a panel socio | `membresia_estado = 'active'` | `checkMembershipStatus()` server-side |
| Descuentos en eventos | `membresia_estado = 'active'` AND `socio.activo = true` | Validación en punto de venta |
| Acceso a contenido exclusivo | `membresia_estado = 'active'` | Validador en routes/guards |
| Votaciones asambleales | `membresia_estado = 'active'` AND `tiempo_vigente` | Admin elections guard |

### ¿Dónde se comprueban esas condiciones?

1. **Server-side** (nunca confiar en cliente):
   - `checkMembershipStatus()` function
   - RLP policies en tablas de beneficios
   - Guards en Next.js routes (`'use client'` + validación server)

2. **Client-side** (solo UI, no seguridad):
   - `useMembership()` hook
   - Display/hide de elementos UI
   - No contiene lógica de seguridad real

### ¿Un usuario puede acceder a beneficios sin cumplir todos los requisitos?

- **Riesgo de seguridad**: Si la validación solo es client-side, un usuario malintencionado podría manipular el frontend.
- **Protección real**: Todas las validaciones son **server-side** mediante:
  - RPCs con `security definer`
  - RLS policies en tablas
  - Funciones que verifican `membresia_estado` antes de operaciones

---

## 4. SEGURIDAD

### Permisos server-side

| Operación | Función/RPC | Rol necesario |
|-----------|-------------|---------------|
| Crear solicitud | `crear_solicitud()` | Cualquier usuario autenticado (`role: socio`) |
| Ver solicitudes pendientes | `listar_solicitudes_pending()` | `admin_general` o `admin_socios` |
| Aprobar solicitud | `aprobar_solicitud()` | `admin_general` o `admin_socios` |
| Activar membresía | `activar_membresia()` | `admin_general` o `admin_socios` |
| Cancelar membresía | `cancelar_membresia()` | `admin_general` o `admin_socios` |
| Ver propio perfil | `obtener_perfil_usuario()` | Cualquier usuario autenticado |

### Protección de operaciones administrativas

1. **`require-admin.ts`** (`requerirGestionSocios()`):
   - Verifica rol y bloqueo antes de cualquier operación
   - Retorna error `"No autorizado."` si falla

2. **RPC `security definer`**:
   - Las RPCs clave (`aprobar_solicitud`, `activar_membresia`) usan `security definer`
   - Pero **siempre** invocan `perform private.exigir_gestion_cuotas_pagos()` o similar
   - **Nunca confían ciegamente en el usuario que llama**

3. **RLS policies** (Row-Level Security):
   - `public.solicitudes` y `public.socios` tienen policies restrictivas
   - Solo lecturas autorizadas, escrituras mediante RPCs controladas

### RLS y RPC involucradas

| Tabla | Policy | Propósito |
|-------|--------|-----------|
| `public.solicitudes` | `solicitudes_select_gestion` | Lectura autorizada a admin |
| `public.profiles` | `profiles_select_own` | Usuario ve su propio perfil |
| `public.socios` | `socios_select_con_membresia_active` | Ver sócio con membresía activa |
| `public.pagos` | `pagos_select_con_filtros` | Ver pagos con filtros de seguridad |

---

## 5. TESTS

### Tests existentes

| Archivo | Tests | Cobertura |
|---------|-------|-----------|
| `src/features/auth/admin-recovery/` | Tests de recuperación admin | Flujo de recovery |
| `src/features/cuotas/admin-cuotas.test.ts` | Tests de admin de cuotas | Configuración y estado |
| `src/features/cuotas/calculo-cuota.test.ts` | Tests de cálculo de cuota | Lógica de estado |
| `src/features/pagos/admin-pago-anular.test.tsx` | Tests de anulación de pagos | Flujo de anulación |
| `src/features/pagos/admin-pago-aplicar.test.tsx` | Tests de aplicar pagos | Flujo de aplicación |
| `src/features/socios/admin-membresia-acciones.test.tsx` | Tests de acciones de membresía | Flujo completo |
| `src/features/socios/estado-membresia-migracion.test.ts` | Tests de migración de estado | Estados de membresía |

### Casos faltantes

| Gap | Prioridad |
|-----|-----------|
| **Test de circuito completo** (solicitud → aprobación → activación → cuotas) | **Alta** |
| **Test de roles sin permisos** (admin_contenido/socio intentando aprobar) | **Alta** |
| **Test de integridad** (solicitud aprobada pero membresía inactive) | **Media** |
| **Test de zona horaria** en validaciones de fechas | **Media** |
| **Test de concurrencia** en aprobaciones simultáneas | **Baja** |

### Posibles inconsistencias

1. **Solicitud aprobada vs membresía activa**: El tiempo entre estos estados no está validado en tests. Un administrador podría aprobar 100 solicitudes y luego nadie activara las membranas.

2. **Timeouts de solicitudes pendientes**: No hay mecanismo automático para caducar solicitudes `pending` viejas de más de X días.

3. **Validación de duplicados**: No hay check robusto para evitar solicitudes duplicadas del mismo usuario.

4. **Histórico de solicitudes canceladas**: No hay validación de que un usuario con solicitud `cancelled` no pueda crear otra inmediatamente.

---

## 6. Diagrama del Circuito Actual

```
┌─────────────────────────────────────────────────────────────────┐
│                   USUARIO / AUTH                            │
│ ───────────────────────────────────────────────────────────────►│
│ ① Registrarse / Login (Supabase Auth)                        │
│                                                                 │
├─────────────────────────────────────────────────────────────────┤
│               PANEL ADMINISTRATIVO                            │
│ ───────────────────────────────────────────────────────────────►│
│ ② Listar solicitudes pendientes                               │
│ ③ Aprobar solicitud (admin_general / admin_socios)            │
│                                                                 │
├─────────────────────────────────────────────────────────────────┤
│               SISTEMA / BASE DE DATOS                         │
│                                                                 │
│ ④ Solicitud: pending → approved  (public.solicitudes)          │
│ ⑤ Evento: solicitud_aprobada                                  │
│                                                                 │
│ ⑥ (Opcional) Activar membresía                                │
│    │                                                              │
│    ├─► Membresía: approved → active                            │
│    │      │                                                      │
│    │      ├─► Cuotas generadas automaticamente                  │
│    │      │                                                      │
│    │      └─► Evento: membresia_activada                       │
│    │                                                              │
│    └─► (Saltar) Usuario activa desde perfil (si está permitido)│
│                                                                 │
│ ⑦ Rechazar solicitud                                          │
│    │                                                              │
│    ├─► Solicitud: pending → rejected                          │
│    │      │                                                      │
│    │      └─► Evento: solicitud_rechazada                      │
│                                                                 │
│ ⑧ Cancelar solicitud (usuario)                                │
│          │                                                      │
│          ├─► Solicitud: pending → cancelled                     │
│                │                                                  │
│                └─► Evento: solicitud_cancelada                 │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

---

## 7. Riesgos y Recomendaciones Priorizadas

| # | Riesgo | Impacto | Recomendación |
|---|--------|---------|---------------|
| **1** | **Solicitud aprobada → Membresía inactive** | **Alto** | Agregar test de circuito completo; documentar flujo admin |
| **2** | **Timeouts de solicitudes pendientes sin caducar** | **Medio** | Implementar política de caducidad automática (ej. 7 días) |
| **3** | **Sin validación de duplicados de solicitud** | **Medio** | Agregar check `WHERE usuario_id = X AND estado = 'pending'` antes de crear |
| **4** | **Validaciones solo client-side para beneficios** | **Alto** | Revisar que todas las validaciones sean server-side (RPC/RLS) |
| **5** | **Falta de comunicacion usuario-sobre-estado** | **Bajo** | Añadir notificaciones cuando solicitud es aprobada/ rechazada |

### Recomendaciones Priorizadas

1. **Alta**: Agregar tests de circuito completo (solicitud → aprobación → activación → cuotas)
2. **Alta**: Verificar que todas las validaciones de beneficios sean server-side
3. **Media**: Implementar política de caducidad de solicitudes pendientes
4. **Media**: Agregar check de duplicados antes de crear solicitud
5. **Baja**: Agregar notificaciones automáticas al usuario sobre estado de solicitud

---

## Resumen del Diagnóstico

El circuito de solicitudes y activación de membranas en CDA está **bien estructurado** con separación clara entre:
- **Solicitud** (request to join) → `pending` → `approved`
- **Membresía** (right to benefits) → `approved` → `active`
- **Cuotas** (payments) → generadas al activar membresía

**Puntos fuertes**:
- Separación de preocupaciones entre solicitud, membresía y cuotas
- Autorización server-side centralizada en `requerirGestionSocios()`
- RLS policies activas en tablas sensibles
- Historial completo de eventos en `solicitudes_eventos`
- Roles diferenciados (`admin_general` vs `admin_socios`)

**Áreas de oportunidad**:
- Tests de circuito completo inexistentes
- Tiempo entre solicitud aprobada y membresía activa no validado
- Validaciones de beneficios que podrían ser solo client-side
- Política de caducación de solicitudes pendientes

**Próximos pasos recomendados**:
1. Ejecutar tests existentes para validar que nada está roto
2. Agregar tests de circuito completo
3. Revisar todas las validaciones de beneficios en el servidor
4. Considerar política de caducidad para solicitudes pendientes

---
*Diagnóstico modo solo lectura - Sin modificaciones a producción, base de datos ni configuraciones.*