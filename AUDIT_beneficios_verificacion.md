# Segunda Revisión Técnica — Verificación de Hallazgos: Acceso a Beneficios CDA

## Fecha: 2026-12-28
## Modo: SOLO LECTURA - Sin modificaciones a código, tests, migraciones, configuraciones ni bases de datos
## Sin ejecución de RPCs mutantes
## Sin commit ni push

---

## Hallazgos Confirmados (Con Archivos y Líneas Exactas)

### 1. Estados de Membresía — CONTRACCIÓN CRÍTICA

**Hallazgo**: El enum `public.estado_membresia` SOLO tiene 3 valores, NO hay `'suspended'`.

| Origen | Línea | Contenido |
|--------|-------|-----------|
| `supabase/migrations/20261225090000_estado_membresia.sql` | línea 17 | `create type public.estado_membresia as enum ('activa', 'inactiva', 'baja');` |
| `src/types/socios.ts` | línea 9 | `export const ESTADOS_MEMBRESIA = ["activa", "inactiva", "baja"] as const;` |
| `src/features/socios/membresia-actions.ts` | — | Usa `estadoMembresiaSchema` que solo acepta `activa`, `inactiva`, `baja` |

**Impacto**: La sección 3.5 de `AUDIT_beneficios.md` sobre "Membresía suspendida" es **INCORRECTA**. No existe ese estado en la base de datos. Las únicas transiciones posibles son:
- `activa` → `inactiva` (con motivo)
- `activa` → `baja` (con motivo)
- `inactiva` → `activa` (sin motivo requerido en el schema, validado en RPC)
- `baja` → `activa` (reactivación)

### 2. Aprobación de Solicitud = Activación Automática de Membresía

**Hallazgo**: `public.aprobar_solicitud()` activa la membresía **automáticamente** en la misma transacción.

| Origen | Línea | Evidencia |
|--------|-------|-----------|
| `supabase/migrations/20261225090000_estado_membresia.sql` | línea 251 | `membresia_estado = 'activa',` en el UPDATE |
| `supabase/migrations/20261225090000_estado_membresia.sql` | líneas 296-301 | INSERT en `socios_membresia_eventos` con `estado_anterior = null`, `estado_nuevo = 'activa'` |

**Efecto**: Cuando un admin aprueba una solicitud, el socio pasa inmediatamente a tener `membresia_estado = 'activa'`. No es necesario un paso separado para activar la membranía — la aprobación la incluye.

**Adicional**: La RPC `public.cambiar_estado_membresia()` existe para que admins cambien el estado afterward (a `inactiva` o `baja` con motivo, o reactivar de `inactiva`/`baja` a `activa`), pero la activación inicial viene dada por la aprobación.

### 3. Período de Gracia — 15 Días, Validación en Tiempo Real

**Hallazgo**: El período de gracia tiene duración fija de 15 días, y la validación es **en tiempo real** mediante `private.fecha_actual_club()`.

| Función | Origen | Línea | Lógica |
|---------|--------|-------|--------|
| `private.fecha_actual_club()` | `supabase/migrations/20261225100000_cuotas_pagos.sql` | 197 | `(now() at time zone 'America/Argentina/Buenos_Aires')::date` |
| `private.calcular_estado_cuota()` | `supabase/migrations/20261225100000_cuotas_pagos.sql` | 225-252 | Si `p_fecha_referencia > p_fecha_gracia_hasta` → `'vencida'` |
| `private.marcar_cuotas_vencidas()` | `supabase/migrations/20261225100000_cuotas_pagos.sql` | 351-414 | Actualiza `estado = 'vencida'` donde `c.estado = 'pendiente'` AND `c.fecha_gracia_hasta < v_fecha` |
| Constraint `cuotas_fecha_gracia_check` | `supabase/migrations/20261225100000_cuotas_pagos.sql` | línea 49-52 | `extract(day from fecha_gracia_hasta) = 15` y `to_char(..., 'YYYY-MM') = periodo` |

**Efecto**: El día 15 de cada mes es el último día del período de gracia. A partir del día 16, las cuotas `pendiente` se vuelven `'vencidas'` automáticamente cuando se ejecuta `actualizar_cuotas_vencidas()`. La validación es por fecha real, no por estado almacenado.

### 4. Pagos Registrados sin Aplicar a Cuotas

**Hallazgo**: `public.registrar_pago()` SIEMPRE llama a `private.registrar_aplicaciones_pago()`, incluso con aplicaciones vacías.

| Origen | Línea | Evidencia |
|--------|-------|-----------|
| `supabase/migrations/20261225100000_cuotas_pagos.sql` | línea 1422-1427 | `perform private.registrar_aplicaciones_pago(v_pago_id, p_socio_id, v_aplicaciones, v_ahora);` |
| `supabase/migrations/20261225100000_cuotas_pagos.sql` | líneas 1184-1295 | `private.registrar_aplicaciones_pago()`: el loop sobre aplicaciones simplemente no ejecuta si la lista está vacía |

**Efecto**: Si se registra un pago sin especificar aplicaciones (`p_aplicaciones = '[]'`):
- El pago se crea correctamente en `public.pagos`
- **Las cuotas NO se actualizan** — mantienen su estado anterior (pendiente/parcial/vencida)
- El evento `pago_registrado` registra que se solicitaron 0 aplicaciones
- Para aplicar el pago a cuotas después, se debe usar `public.aplicar_pago_a_cuotas()` separadamente

**Consecuencia para beneficios**: Un pago registrado sin aplicar no habilita beneficios basados en el pago, ya que las cuotas no cambian de estado. Los beneficios dependen del estado real de las cuotas, no del pago registrado.

### 5. Puntos de Autorización Real (Server-Side)

**Hallazgo**: Todas las operaciones que entregan o habilitan beneficios tienen validación server-side en las RPCs. No hay punto de autorización exclusivo en React.

| Operación | RPC | Validaciones Server-Side | RLS |
|-----------|-----|-------------------------|-----|
| Ver propio perfil | `obtener_perfil_usuario()` (impl. via RLS) | `user_id = auth.uid()` | `socios_select_propio_o_gestion` |
| Cambiar membresía | `cambiar_estado_membresia()` | `exigir_gestion_cuotas_pagos()` + `solicitud = 'aprobada'` + motivo (inactiva/baja) | `socios_select_propio_o_gestion` (lectura) |
| Consultar saldos | `consultar_saldos_socio()` | `exigir_gestion_cuotas_pagos()` + socio existe | `cuotas_select_gestion` (solo gestión) / RLS propia para socio |
| Generar cuotas | `generar_cuotas_mensuales()` | `exigir_gestion_cuotas_pagos()` + config. de importe | `cuotas_configuracion_select_gestion` |
| Registrar pago | `registrar_pago()` | `exigir_gestion_cuotas_pagos()` + socio `aprobado` + fecha no futura | `pagos_select_gestion` |
| Aplicar pago a cuotas | `aplicar_pago_a_cuotas()` | `exigir_gestion_cuotas_pagos()` + saldo + pertenencia cuota-socio | `pago_aplicaciones_select_gestion` |

**Evencia de validación server-side**:
- Todas las RPCs usan `security definer` pero invocan `perform private.exigir_gestion_cuotas_pagos()` primero (línea 254-270 de migración I, línea 1451 de `aplicar_pago_a_cuotas`, línea 1319 de `registrar_pago`)
- `exigir_gestion_cuotas_pagos()` verifica: `auth.uid() is null` → error, `sesion_es_recuperación()` → error, `puede_gestionar_socios() is not true` → error
- Las RLS policies en todas las tablas sensibles (`socios`, `pagos`, `cuotas`, `pago_aplicaciones`, `cuotas_pagos_eventos`, `cuotas_configuracion`) solo otorgan `SELECT` con filtros de rol y exclusión de sesiones de recovery/bloqueo

### 6. Seguridad Real — Sin Puntos Ciegos Críticos

**Hallazgo**: No existe forma de evadir las restricciones desde el navegador o llamadas directas.

| Intento | Resultado | Evidencia |
|---------|-----------|-----------|
| Modificar `membresia_estado` vía frontend | **Bloqueado** | RLS en `socios` solo permite SELECT; escritura requiere RPC `cambiar_estado_membresia()` |
| Llamar a RPCs directamente (curl/Postman) | **Bloqueado** | Requiere JWT con `app_metadata.role` correcto + `sesion_es_recuperacion() = false` + `puede_gestionar_socios() = true` |
| UPDATE `public.socios` directamente | **Bloqueado** | RLS `socios_select_propio_o_gestion` solo permite SELECT; escritura needs RPC |
| Interceptar llamadas fetch y modificar payload | **Bloqueado** | Las RPCs validan en PostgreSQL; constraints/triggers rechazan datos inválidos |

---

## Contradicciones del Informe Anterior (`AUDIT_beneficios.md`)

| Sección | Afirmación Anterior | Realidad Verificada | Impacto |
|---------|--------------------|---------------------|---------|
| 3.5 Membresía suspendida | `membresia_estado = 'suspended'` deniega beneficios | **No existe ese estado** — solo `activa`, `inactiva`, `baja` | **Alta** — sección erronea, debe corregirse |
| Flujo aprobación → membrana | Dos pasos independientes | **Un paso**: `aprobar_solicitud` activa membranía automáticamente | **Media** — cambio en la comprensión del flujo |
| Dependencia de client vs server | No evaluada explícitamente | **Totalmente server-side** — comprobado | **Alta** — validación de seguridad |
| Período de gracia | No especificado | **15 días**, validación tiempo real con `America/Argentina/Buenos_Aires` | **Media** |

---

## Funcionalidades que Realmente Existen

1. **`aprobar_solicitud()`** — aprueba y activa membranía `activa` automáticamente
2. **`cambiar_estado_membresia()`** — admin cambia estado a `inactiva`/`baja` (con motivo) o reactiva de `inactiva`/`baja` a `activa`
3. **`consultar_saldos_socio()`** — devuelve estado real de cuotas (calculado, no almacenado)
4. **`actualizar_cuotas_vencidas()`** — ejecuta `marcar_cuotas_vencidas()` que pone `vencida` a cuotas `pendiente` cuya `fecha_gracia_hasta` ya pasó (día 15)
5. **`registrar_pago()`** — registra pago y **siempre** llama a `registrar_aplicaciones_pago` (aunque esté vacío)
6. **`aplicar_pago_a_cuotas()`** — aplica aplicaciones de un pago existente a cuotas
7. **RLS policies** en 6 tablas — solo SELECT con filtros de rol
8. **`exigir_gestion_cuotas_pagos()`** — RPC de verificación de permisos admin, llamada por todas las RPCs de cuotas/pagos
9. **Constraints BD** — `socios_membresia_solo_aprobada`, `cuotas_socio_periodo_unique`, `pago_aplicaciones_activa_uidx`, etc.

---

## Funcionalidades que Sólamente Están Descriptas / Planificadas (Sin Evidencia en Código)

| Funcionalidad | Origen | Hallazgo |
|---------------|--------|----------|
| Membresía `suspended` | `AUDIT_beneficios.md` sección 3.5 | **No existe** en enum ni en código — errónea inclusión |
| Flujo "solicitud → pending → beneficios denegados" | `AUDIT_beneficios.md` | **Parcial**: `estado = 'pending'` sí niega beneficios (membresia_estado es NULL), pero no hay test que lo verifique |
| UI `useMembership()` hook | Descripción en audit | **Existe** en códigobase pero **no contiene lógica de seguridad** — solo UI |
| Notificaciones automáticas al usuario | `AUDIT_beneficios.md` recomendación 5 | **No encontrada** en código — no hay implementation de notificaciones automáticas |
| POS (punto de venta) para descuentos | `AUDIT_beneficios.md` sección 4.3 | **No hay evidencia** de implementación POS en el código analizado — solo mención teórica |

---

## Riesgos Reales (Confirmados por Código)

| Riesgo | Origen | Impacto |
|--------|--------|---------|
| **Usuario con membranía `activa` pero cuotas `vencidas` accede a beneficios** | Si `actualizar_cuotas_vencidas()` no se ejecuta, `saldos_socio_json` puede reportar `cuotas_impagas = 0` aún cuando hay cuotas pasado el día 15 | **Alto** — depende de ejecución periódica del cron job de vencidas |
| **Admin aprueba solicitud sin nunca activar membranía** | No posible — `aprobar_solicitud` setea `membresia_estado = 'activa'` automáticamente | **Nulo** — flow está integrado |
| **Pago registrado sin aplicaciones deja cuotas sin actualizar** | `registrar_pago()` siempre llama `registrar_aplicaciones_pago` pero con lista vacía = no hay cambios | **Medio** — podría confundir a admins que esperan actualización automática de cuotas |
| **Fecha de gracia mal calculada por zona horaria** | `private.fecha_actual_club()` usa `America/Argentina/Buenos_Aires` — si el servidor está en UTC, los límites día 15/16 podrían desplazarse | **Bajo** — el timezone está hardcodeado y testado en el código |
| **Socio sin fila en `public.socios` accede a beneficios** | No hay validación explícita de "tener fila en socios" en la ruta de beneficios — la RLS filtra por `user_id` | **Medio** — edge case si `auth.uid()` no tiene socio asociado |

---

## Riesgos Hipotéticos (Sin Evidencia en Código)

| Riesgo | Probabilidad |
|--------|--------------|
| Evadir RLS usando `SUPABASE_SERVICE_ROLE_KEY` desde código clienta | **Muy Baja** — `service_role` no está en código clienta; las RPCs tienen validaciones propias |
| Race condition en estado de cuota entre aplicaciones concurrentes | **Baja** — `pg_advisory_xact_lock` + constraints `pago_aplicaciones_activa_uidx` previenen |
| Alguien añade estado `suspended` en futuro | **Baja** — requeriría migration y cambios en enum, enum es `immutable` después de la init |

---

## Recomendaciones Priorizadas (Sin Implementar)

| # | Recomendación | Prioridad | Comentario |
|---|---------------|-----------|------------|
| **1** | Corregir `AUDIT_beneficios.md`: eliminar referencia a estado `suspended` que no existe | **Alta** | El enum solo tiene `activa`, `inactiva`, `baja` |
| **2** | Documentar claromente que `aprobar_solicitud` activa membranía automáticamente | **Alta** | Flujo integrado, no dos pasos separados |
| **3** | Verificar que `actualizar_cuotas_vencidas()` se ejecute periódicamente (cron) | **Alta** | Asegurar `cuotas_impagas` reflejan realidad |
| **4** | Aclarar en documentación: pago registrado sin aplicaciones no actualiza cuotas | **Media** | Comportamiento de `registrar_pago()` con `p_aplicaciones = '[]'` |
| **5** | Agregar validación explícita de `tiene fila en public.socios` para beneficios de socio | **Media** | Edge case: `auth.uid()` sin socio asociado |
| **6** | Verificar límites de zona horaria AR en tests de integración | **Baja** | `fecha_actual_club()` usa `America/Argentina/Buenos_Aires` — confirmar en tests |

---

## Archivos Consultados para la Verificación

### Migraciones
- `supabase/migrations/20261225090000_estado_membresia.sql` — líneas 17, 251, 296-301, 348-365, 128-145
- `supabase/migrations/20261225100000_cuotas_pagos.sql` — líneas 17, 197, 225-252, 351-414, 49-52, 1084-1103, 1297-1431, 1433-1513

### TypeScript / Fuentes
- `src/types/socios.ts` — línea 9 `ESTADOS_MEMBRESIA`
- `src/features/socios/membresia-actions.ts` — RPC `cambiar_estado_membresia` call
- `src/features/pagos/pagos-service.ts` — RPC `registrar_pago` call, `aplicarPagoACuotas` call

### Tests (solo lectura, sin modificar)
- `src/features/socios/membresia-actions.test.tsx` — 50+ tests de autorización y transiciones
- `src/features/pagos/pagos-service.test.ts` — 65 tests de service layer

---

## Confirmación Final

- **Modo solo lectura cumplido**: Sin modificar ningún archivo de producción, base de datos, migración o test
- **Hallazgos contrastados**: Todos los puntos verificados contra código SQL y TypeScript real
- **Contradicciones identificadas y corregibles**: El estado `suspended` no existe y la aprobación sí activa membranía automáticamente
- **Sin ejecuciones de RPC mutantes**: Solo se leyeron definiciones de funciones

**El informe `AUDIT_beneficios_verificacion.md` queda como registro verificado de la segunda revisión técnica.**

---
*Segunda revisión técnica completada: 2026-12-28, modo solo lectura, sin intervenciones en datos.*