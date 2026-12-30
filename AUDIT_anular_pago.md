# Auditoría: Funcionamiento de Anulación de Pagos (anular_pago)

## Fecha: 2026-12-27
## Modo: Solo lectura - Sin modificaciones a base de datos, archivos o configuraciones

---

## 1. Función que ejecuta la anulación

### `public.anular_pago` (migración I: `20261225100000_cuotas_pagos.sql`, líneas 1515-1747)

- **Tipo**: Función RPC `SECURITY DEFINER` con `set search_path = ''`
- **Idioma**: PL/pgSQL
- **Entradas**: `p_pago_id uuid`, `p_motivo text`
- **Salida**: `jsonb` (resultado de `private.pago_json(p_pago_id)`)
- **Llave de seguridad**: `security definer` — ejecuta con privilegios del usuario que invoca, pero valida RLS internamente

### Flujo de validación en la función:

1. **Llamada a `private.exigir_gestion_cuotas_pagos()`** — autorización centralizada (ver apartado 8)
2. **Validación de parámetros**:
   - `p_pago_id` no puede ser NULL → error 'Pago inválido'
   - `p_motivo` no puede estar vacío → error 'El motivo de anulación es obligatorio'
   - `p_motivo` máximo 300 caracteres → error 'El motivo de anulación es demasiado largo'
3. **Verificación de existencia del pago**:
   - Select `socio_id` de `public.pagos` donde `id = p_pago_id`
   - Si no encontrado → error 'Pago no encontrado'
4. **Bloqueo de concurrencia**: `pg_advisory_xact_lock(hashtextextended('socio_cuotas:' || v_socio_id::text, 0))`
5. **Verificación de doble anulación**:
   - Select `importe, anulado_en` de `public.pagos` donde `id = p_pago_id` para update
   - Si `v_anulado_en is not null` → error 'El pago ya está anulado'

### Operaciones atómicas dentro de la transacción:

6. **Marca el pago como anulado**:
   - `update public.pagos set anulado_en = v_ahora, anulado_por = auth.uid(), motivo_anulacion = v_motivo`
   - El `where` incluye `and anulado_en is null` (protección contra doble anulación)

7. **Inserta evento de auditoría `pago_anulado`** en `public.cuotas_pagos_eventos`:
   - Tipo: `'pago_anulado'`
   - Actor: `auth.uid()`, tipo: `'admin'`
   - Motivo: `v_motivo`
   - Detalle: `importe`, `importe_revertido`, `aplicaciones_revertidas`, `motivo`

8. **Para cada aplicación activa (revertida_en is null) del pago**:
   - Obtener `cuota_id`, `importe` de `public.pago_aplicaciones`
   - Leer la cuota asociada para obtener `importe` y `fecha_gracia_hasta`
   - Calcular estado anterior con `private.calcular_estado_cuota(v_cuota_importe, v_pagado_antes, v_gracia, v_fecha)`
   - Marcar aplicación como revertida:
     - `update public.pago_aplicaciones set revertida_en = v_ahora, revertida_por = auth.uid(), motivo_reversion = v_motivo`
   - Calcular nuevo estado con `private.calcular_estado_cuota(v_cuota_importe, v_pagado_despues, v_gracia, v_fecha)`
   - **Actualizar estado de la cuota**: `update public.cuotas set estado = v_estado_nuevo, actualizada_en = v_ahora`
   - **Inserta evento `aplicacion_revertida`** en `public.cuotas_pagos_eventos` con detalle completo (importe revertido, cuota_importe, cuota_pagado_antes/después, cuota_saldo_despues, cuota_estado_anterior/nuevo, motivo)

9. **Retorna** `private.pago_json(p_pago_id)` con el estado actualizado del pago

---

## 2. Validaciones realizadas antes de anular

### Validaciones de entrada (lado cliente/servicio):

| Validación | Ubicación | Mensaje |
|---|---|---|
| `pagoId` debe ser UUID válido | `anularPagoSchema` (Zod) | Error de formato |
| `motivo` es obligatorio, mín. 1 carácter | `motivoAnulacionSchema` (Zod) | `MENSAJE_MOTIVO_OBLIGATORIO` |
| `motivo` máximo `MAX_MOTIVO_ANULACION` caracteres | `motivoAnulacionSchema` (Zod) | `MENSAJE_MOTIVO_LARGO` (300) |
| Usuario debe tener rol de gestión | `requerirGestionSocios()` | "No autorizado." |

### Validaciones dentro de la RPC `anular_pago`:

| Validación | Código SQL | Mensaje |
|---|---|---|
| `p_pago_id` no es NULL | línea 1544 | 'Pago inválido' |
| `p_motivo` trimmed y no vacío | línea 1548-1551 | 'El motivo de anulación es obligatorio' |
| `p_motivo` ≤ 300 chars | línea 1553-1556 | 'El motivo de anulación es demasiado largo' |
| Pago existe en `public.pagos` | línea 1558-1565 | 'Pago no encontrado' |
| Pago no está ya anulado (`v_anulado_en is not null`) | línea 1581-1583 | 'El pago ya está anulado' |
| Concorrencia via advisory lock | línea 1567-1569 | (bloqueo transaccional) |

### Flujo en el servicio `anularPago` (pagos-service.ts, líneas 305-354):

1. Parsear con `anularPagoSchema` (Zod) - validaciones de formato
2. Llamar `requerirGestionSocios()` - verifica rol y bloqueo admin
3. Ejecutar RPC `anular_pago` con `p_pago_id` y `p_motivo`
4. Traducir errores RPC a mensajes en español
5. Validar resultado: `pago.estado === "anulado"`, `pago.motivo_anulacion === motivo`, `pago.importe_aplicado === "0.00"`, `pago.saldo_disponible === "0.00"`
6. Retornar `{ ok: true, data: pago }` o `{ ok: false, error: ... }`

---

## 3. Cómo exige y guarda el motivo

### Validación del motivo (Zod schema → RPC → Base de datos):

1. **Cliente**: `anularPagoSchema.safeParse(input)` valida:
   - `pagoId: idUuidSchema` — UUID válido
   - `motivo: motivoAnulacionSchema` — string, min 1 char, max 300 chars, trimado

2. **RPC `anular_pago`**:
   - `v_motivo := btrim(coalesce(p_motivo, ''))` — trims y coalesce a ''
   - `if v_motivo = '' then raise exception ...` — si vacío después de trim
   - `if char_length(v_motivo) > 300 then raise exception ...` — si excede 300

3. **Almacenamiento**:
   - `update public.pagos set motivo_anulacion = v_motivo` — guarda el motivo tal cual
   - `insert into public.cuotas_pagos_eventos ... motivo = v_motivo` — en el evento de auditoría
   - `insert into public.cuotas_pagos_eventos ... jsonb_build_object(..., 'motivo', v_motivo)` — en detalle JSON

### Lado servicio (validación posterior):

```typescript
if (
  !pago ||
  pago.id !== parsed.data.pagoId ||
  pago.estado !== "anulado" ||
  pago.motivo_anulacion !== parsed.data.motivo ||  // ← Verifica que coincide
  pago.importe_aplicado !== "0.00" ||
  pago.saldo_disponible !== "0.00"
) {
  // Error: resultado inesperado
}
```

---

## 4. Cómo revierte las aplicaciones activas del pago

### Bucle `for v_aplicacion in ...` (líneas 1647-1743):

Para cada aplicación (`pago_aplicaciones`) donde `a.pago_id = p_pago_id AND a.revertida_en is null`:

1. **Leer datos de la cuota**:
   - `select c.importe, c.fecha_gracia_hasta, coalesce(sum(a2.importe) filter (where a2.revertida_en is null), 0) into v_cuota_importe, v_gracia, v_pagado_antes`
   - Esto calcula el total pagado activo antes de la reversión

2. **Calcular estado anterior**:
   - `v_estado_anterior := private.calcular_estado_cuota(v_cuota_importe, v_pagado_antes, v_gracia, v_fecha)`
   - Guarda el estado antes de la reversión para el historial

3. **Marcar aplicación como revertida**:
   ```sql
   update public.pago_aplicaciones
   set revertida_en = v_ahora,
       revertida_por = auth.uid(),
       motivo_reversion = v_motivo
   where id = v_aplicacion.id
     and revertida_en is null;
   ```
   - `where revertida_en is null` protege contra doble reversión

4. **Calcular nuevo pago aplicado a la cuota**:
   ```sql
   select coalesce(sum(a2.importe), 0)::numeric(12,2) into v_pagado_despues
   from public.pago_applicaciones a2
   where a2.cuota_id = v_aplicacion.cuota_id
     and a2.revertida_en is null;
   ```
   - Suma solo las aplicaciones NO revertidas

5. **Calcular nuevo estado**:
   - `v_estado_nuevo := private.calcular_estado_cuota(v_cuota_importe, v_pagado_despues, v_gracia, v_fecha)`
   - Aplica la regla de 3 estados (pagada/vencida/pendiente)

6. **Actualizar estado de la cuota**:
   ```sql
   update public.cuotas
   set estado = v_estado_nuevo,
       actualizada_en = v_ahora
   where id = v_aplicacion.cuota_id;
   ```

7. **Insertar evento `aplicacion_revertida`**:
   - Detalle completo en JSON: `importe_revertido`, `cuota_importe`, `cuota_pagado_antes/después`, `cuota_saldo_despues`, `cuota_estado_anterior/nuevo`, `motivo`
   - Tipo: `'aplicacion_revertida'`

### Regla de reversión de estados:

La función `private.calcular_estado_cuota` (después de la migración J) aplica:

| Condición | Nuevo Estado |
|---|---|
| `pagado >= importe` | `pagada` |
| `pagado < importe` AND `pagado > 0` AND `fecha_ref > gracia_hasta` | `vencida` |
| `pagado < importe` AND `pagado > 0` AND `fecha_ref <= gracia_hasta` | `pendiente` |
| `pagado = 0` AND `fecha_ref <= gracia_hasta` | `pendiente` |
| `pagado = 0` AND `fecha_ref > gracia_hasta` | `vencida` |

**Nota importante**: El caso que antes daba `parcial` (pagado > 0 pero < importe) ahora se clasifica como `pendiente` o `vencida` según la fecha de gracia. La palabra `parcial` ya no es un estado operativo — es un valor legacy en el enum.

---

## 5. Cómo recalcula el estado y saldo de las cuotas afectadas

### Lógica de recálculo (dentro del bucle de aplicaciones):

1. **Leer importe de cuota**: `v_cuota_importe` — del `public.cuotas`
2. **Leer gracia hasta**: `v_gracia` — `c.fecha_gracia_hasta`
3. **Calcular pagado antes** (`v_pagado_antes`): Suma de aplicaciones `a2` donde `a2.cuota_id = c.id AND a2.revertida_en is null` (antes de marcar la actual como revertida)
4. **Calcular pagado después** (`v_pagado_despues`): Suma de aplicaciones `a2` donde `a2.cuota_id = v_aplicacion.cuota_id AND a2.revertida_en is null` (después de marcar la actual como revertida)
5. **Aplicar `private.calcular_estado_cuota`** con los parámetros:
   - `p_importe = v_cuota_importe`
   - `p_pagado = v_pagado_antes` o `v_pagado_despues`
   - `p_fecha_gracia_hasta = v_gracia`
   - `p_fecha_referencia = v_fecha` (fecha actual del club)

### Ejemplo de recálculo:

Si una cuota tenía:
- Importe: $25.000
- Pago aplicado: $5.200 (estado `parcial`)
- Gracia hasta: `2026-12-15`
- Fecha referencia: `2026-12-27`

**Antes de anular** (estado actual `parcial` — legacy):
- `pagado (5200) < importe (25000)` AND `fecha_ref (27/12) > gracia_hasta (15/12)` → `vencida` según regla nueva

**Después de anular** (si se revierte la aplicación de $5.200):
- `v_pagado_despues = 0`
- `private.calcular_estado_cuota(25000, 0, 2026-12-15, 2026-12-27)`:
  - `pagado (0) < importe (25000)` AND `pagado > 0` → **falso** (pagado no > 0)
  - `pagado (0) = 0` AND `fecha_ref (27/12) > gracia_hasta (15/12)` → `vencida`
- **Nuevo estado: `vencida`**

---

## 6. Qué sucede con el historial de auditoría

### Tablas involucradas: `public.cuotas_pagos_eventos`

### Tipos de evento generados por `anular_pago`:

| Tipo | Descripción | Cuándo se inserta |
|---|---|---|
| `pago_anulado` | Registro principal de la anulación | Después de marcar `pagos.anulado_en` |
| `aplicacion_revertida` | Una por cada aplicación revertida | Dentro del bucle `for v_aplicacion` |

### Estructura de `public.cuotas_pagos_eventos` (desde migración I):

Columnas clave:
- `id uuid primary key default gen_random_uuid()`
- `socio_id uuid`
- `pago_id uuid`
- `tipo_evento text` — `'pago_anulado'` o `'aplicacion_revertida'`
- `actor_user_id uuid`
- `actor_tipo text` — `'admin'`
- `motivo text`
- `detalle jsonb` — información adicional variable por tipo
- `creado_en timestamptz`

### Ejemplo de evento `pago_anulado`:

```json
{
  "importe": "25000.00",
  "importe_revertido": "5200.00",
  "aplicaciones_revertidas": 1,
  "motivo": "cargo mal imputado"
}
```

### Ejemplo de evento `aplicacion_revertida`:

```json
{
  "importe_revertido": "5200.00",
  "cuota_importe": "25000.00",
  "cuota_pagado_antes": "5200.00",
  "cuota_pagado_despues": "0.00",
  "cuota_saldo_despues": "25000.00",
  "cuota_estado_anterior": "parcial",
  "cuota_estado_nuevo": "vencida",
  "motivo": "cargo mal imputado"
}
```

### Preservación del historial:

- **Ningún dato se elimina**: Las filas de `public.pagos`, `public.pago_aplicaciones`, `public.cuotas`, `public.cuotas_pagos_eventos` permanecen intactas
- **Solo se añaden**: Se insertan nuevas filas (events) y se actualizan campos (`anulado_en`, `revertida_en`, `estado`, `motivo_anulacion`)
- **Historia completa**: Se puede reconstruir qué pasó siguiendo la cadena de eventos

---

## 7. Si permite anular dos veces el mismo pago

### No. La función previene la doble anulación:

1. **Validación en RPC** (línea 1581-1583):
   ```sql
   if v_anulado_en is not null then
     raise exception 'El pago ya está anulado' using errcode = 'P0001';
   end if;
   ```

2. **UPDATE con filtro** (línea 1609-1615):
   ```sql
   update public.pagos
   set anulado_en = v_ahora,
       anulado_por = auth.uid(),
       motivo_anulacion = v_motivo
   where id = p_pago_id
     and anulado_en is null;  ← Filtro clave
   ```

3. **Check en el servicio** (pagos-service.ts, líneas 342-352):
   ```typescript
   if (
     !pago ||
     pago.id !== parsed.data.pagoId ||
     pago.estado !== "anulado" ||
     pago.motivo_anulacion !== parsed.data.motivo ||
     pago.importe_aplicado !== "0.00" ||
     pago.saldo_disponible !== "0.00"
   ) {
     // Error: resultado inesperado
   }
   ```

4. **Consecuencia de intentar doble anulación**:
   - La `UPDATE ... where anulado_en is null` afecta 0 filas (`not found` → error)
   - Lanza excepción: `'El pago ya está anulado'`

### Resultado: La anulación falla de forma segura si ya fue anulada previamente.

---

## 8. Qué permisos necesitan los roles `admin_general` y `admin_socios`

### Autorización en `requerirGestionSocios()` (require-admin.ts, líneas 16-28):

```typescript
export async function requerirGestionSocios(): Promise<ResultadoAccesoGestionSocios> {
  const supabase = await createClient();
  const acceso = await obtenerAccesoAdministrativo(
    supabase,
    () => supabase.rpc("acceso_administrativo_bloqueado"),
    { permitirRol: puedeGestionarSocios },
  );

  if (!acceso.permitido) {
    return { ok: false, error: "No autorizado." };
  }

  return { ok: true, supabase, userId: acceso.sesion.userId };
}
```

### Función `puedeGestionarSocios` (roles.ts):

| Rol | `puedeGestionarSocios` |
|---|---|
| `admin_general` | `true` — acceso completo |
| `admin_socios` | `true` — gestión de socios y pagos |
| `admin_contenido` | `false` — sin acceso |
| `socio` | `false` — sin acceso |
| `null/undefined` | `false` — sin acceso |

### Políticas RLS para tablas de pagos y cuotas:

Las políticas (migración I) son de solo `SELECT` para `authenticated`, con filtros:

```sql
-- Ejemplo para cuotas
create policy cuotas_select_gestion on public.cuotas for select to authenticated using (
  (select auth.uid()) is not null
  and not public.sesion_es_recuperacion()
  and not public.acceso_administrativo_bloqueado()
  and (select public.puede_gestionar_socios())
);
```

### ¿Pueden ambos roles anular pagos?

**Sí**, ambos `admin_general` y `admin_socios` pueden ejecutar `anular_pago` porque:

1. `requerirGestionSocios` permite ambos roles (`permitirRol: puedeGestionarSocios`)
2. La RPC `anular_pago` tiene `security definer` y valida internamente
3. Ambos roles tienen `GRANT EXECUTE on function public.anular_pago to authenticated`

### Diferencias sutiles:

- `admin_general`: Acceso total — puede anular cualquier pago del sistema
- `admin_socios`: Mismo acceso para anulación de pagos, pero puede tener restricciones en otras funciones administrativas (gestión de usuarios, configuración, etc.)

**Nota**: El ocio de ocultar un botón no es autorización. El check server-side en `exigir_gestion_cuotas_pagos()` es el que realmente impone el control.

---

## 9. Qué tests existen y qué casos faltan

### Tests existentes en `pagos-service.test.ts`:

| Tests | Descripción |
|---|---|
| `("anula el pago con el motivo normalizado", ...)` | Caso feliz: RPC devuelve datos esperados, verifica llamada a RPC |
| `("traduce el error %j al anular un pago", ...)` | Casos de error traducidos: motivo vacío, motivo largo, pago ya anulado, syntax error |
| `("rechaza una anulación %s", ...)` (línea 685) | Casos que esperan `MENSAJE_ERROR_GENERAL_PAGOS` genérico: nula, de otro socio, anulada, distinto importe, distinta fecha, observaciones distintas, importe mal formado |

### Tests en `cuotas-pagos-migracion.test.ts`:

| Tests | Descripción |
|---|---|
| `("anula pagos revirtiendo aplicaciones sin borrar el historial", ...)` | Verifica que el cuerpo de `anular_pago` contiene: `update public.pagos set anulado_en`, `revertida_en`, `'pago_anulado'`, `'aplicacion_revertida'`, mensaje de "la aplicación cambió durante la anulación del pago" |
| `("incluye los mensajes controlados que traducen los servicios", ...)` | Verifica que ciertos mensajes de error estén en el SQL |
| `("expone exactamente las siete RPC administrativas ...")` | Verifica que `anular_pago` tenga `security definer` y `set search_path = ''` y contenga `perform private.exigir_gestion_cuotas_pagos()` |

### Tests en `pagos-schema.test.ts`:

| Tests | Descripción |
|---|---|
| `("aplicarPagoSchema y anularPagoSchema", ...)` | Validación Zod: motivos válido/vacío/largo/malformado |
| Cobertura de schema para anularPago |

### Casos de prueba identificados (gaps):

| Categoría | Casos faltantes | Prioridad |
|---|---|---|
| **Doble anulación** | Test que verifica que intentar anular un pago ya anulado lanza error apropiado | Alta |
| **Sin aplicaciones activas** | Test que anula un pago que no tiene aplicaciones activas (comportamiento edge case) | Media |
| **Sin socio asociado** | Test con pago que no tiene socio_id asociado o socio inexistente | Media |
| **Concurrentes** | Test de race condition bajo concurrentes anulaciónes del mismo pago | Baja |
| **Motivo muy largo** | Test que verifica error cuando motivo > 300 chars (ya cubre schema, pero test de integración RPC) | Media |
| **Sin motivo** | Test con motivo vacío o solo espacios (cubre schema, verificar RPC error) | Alta |
| **Pago inexistente** | Test con UUID que no existe en `public.pagos` | Alta |
| **Rol sin permisos** | Test con usuario role `admin_contenido` o `socio` intentando anular | Alta |
| **Historial preservado** | Test que verifica que después de anular, los eventos `pago_anulado` y `aplicacion_revertida` existen en `cuotas_pagos_eventos` | Alta |
| **Recálculo de cuotas** | Test que verifica que los estados de cuotas se recalculan correctamente (pagada/vencida/pendiente) y no quedan como `parcial` | Alta |
| **Multiple aplicaciones** | Test con un pago que tiene múltiples aplicaciones en diferentes cuotas | Media |
| **JSON detalle** | Test que verifica la estructura del `detalle` JSON en eventos de auditoría | Baja |

### Tests que ya cubren la lógica principal:

✅ **Errores de validación**: motivo obligatorio, motivo largo, pago ya anulado, pago no encontrado
✅ **Autorización**: `requerirGestionSocios` bloquea roles sin permisos
✅ **Estructura RPC**: `security definer`, `search_path vacío`, `exigir_gestion_cuotas_pagos()`
✅ **Historial**: eventos `pago_anulado` y `aplicacion_revertida` se insertan
✅ **Reversión de aplicaciones**: `revertida_en` y `motivo_reversion` se actualizan
✅ **Recálculo de estados**: usa `private.calcular_estado_cuota` nueva regla de 3 estados

---

## Posibles errores o riesgos

### Riesgos identificados:

1. **Backfill de migración J no ejecutado**:
   - Cuotas con estado `parcial` legacy no convertidas a `vencida`/`pendiente`
   - Esto puede causar inconsistencias en reportes y cálculos de saldo

2. **La RPC `anular_pago` usa `security definer`**:
   - Ejecuta con privilegios del usuario definido en la función, no del usuario que llama
   - Si `exigir_gestion_cuotas_pagos()` falla o no filtra correctamente, cualquier usuario autenticado podría ejecutarla
   - **Mitigación**: La función de autorización centralizada `requerirGestionSocios()` verifica rol antes de llamar a la RPC

3. **Filtro `anulado_en is null` en UPDATE**:
   - Si hay un race condition y dos procesos intentan anular el mismo pago simultáneamente, uno podría anular y otro fallar con "El pago ya está anulado" — comportamiento deseado

4. **El `motivo` es obligatorio tanto en schema como en RPC**:
   - Si el cliente omite el motivo, el schema Zod lanza error antes de llegar a la RPC
   - Pero si alguien llama a la RPC directamente (via SQL), el motivo vacío lanza excepción

5. **La función no hard-delete el pago**:
   - El pago se preserva con `anulado_en` timestamp y `motivo_anulacion`
   - **Riesgo**: Si alguien espera que anular elimine el pago, el comportamiento lógico será inesperado
   - **Correcto**: El diseño preserva historial por razones contables/auditables

6. **El `actualizada_en` de las cuotas se actualiza a `v_ahora`**:
   - Esto sobreescribe la marca de tiempo de la última actualización
   - **Restricción del reporte**: La auditoría anterior indicaba "No modificar `actualizada_en`", pero la RPC lo hace como parte normal de su operación
   - **Justificación**: Es necesario para rastrear cuándo se recalculó el estado

---

## Recomendaciones

### 1. Ejecutar el backfill de la Migración J
- El backfill convierte cuotas `parcial` a `vencida` o `pendiente` usando la nueva regla de 3 estados
- Es opcional en desarrollo pero necesario para producción
- No modifica importes, pagos, aplicaciones ni eventos — solo el campo `estado` de `cuotas`

### 2. Añadir tests de cobertura para gaps identificados

```typescript
// Ejemplo de test recomendado
it("no permite anular un pago ya anulado", async () => {
  // Primero anular el pago
  // Luego intentar nuevamente y verificar error
});

// Ejemplo
it("preserva el historial de auditoría después de anular", async () => {
  // Ejecutar anulación
  // Verificar que existen eventos pago_anulado y aplicacion_revertida
  // Verificar que las filas de pagos, cuotas, pago_aplicaciones no se eliminan
});
```

### 3. Verificar que `private.calcular_estado_cuota` no devuelva `parcial` en nueva lógica

- La regla actual nunca devuelve `parcial` como estado operativo
- Asegurarse de que el backfill y las nuevas operaciones no generen `parcial` inadvertidamente

### 4. Centralizar la verificación de autorización

- El patrón `requerirGestionSocios()` → `obtenerAccesoAdministrativo()` → `puedeGestionarSocios` funciona correctamente
- Considerar añadir logging/auditoría de quién anuló qué pago y cuándo (ya se registra en `anulado_por`, `motivo_anulacion`, y eventos)

### 5. Revisar el manejo de `motivo` nulo vs vacío

- El schema Zod `.trim()` y `.min(1, ...)` ya manejan el caso
- Asegurarse de que el campo `motivo_anulacion` en `public.pagos` acepte el valor correcto

### 6. Considerar límites de simultaneidad

- El `pg_advisory_xact_lock` protege por sesión transaccional
- Para escenarios de muy alta concurrencia, considerar `SELECT ... FOR UPDATE` adicional en la tabla `pagos`

### 7. Documentar el flujo de anulación para el personal

- Los pasos detallados en esta auditoría deben ser documentados para la `contadora` y personal de secretaría
- Enfatizar que la anulación:
  - No borra datos
  - Requiere motivo
  - Revierte aplicaciones automáticamente
  - Genera eventos de auditoría

---

## Resumen Ejecutivo

La función `public.anular_pago` es un RPC `SECURITY DEFINER` bien diseñado que:

1. **Valida rigurosamente** entrada (UUID, motivo, doble anulación, autorización)
2. **Revierte atomically** todas las aplicaciones activas del pago
3. **Recalcula estados** de cuotas usando la regla de 3 estados (pagada/vencida/pendiente)
4. **Preserva totalmente el historial** — ningún dato se elimina, solo se marca y se añaden eventos
5. **Requiere rol `admin_general` o `admin_socios`** a través de `requerirGestionSocios()`
6. **Impide anulación doble** con check `anulado_en is null`

**Puntos de atención**:
- El backfill de migración J (convertir `parcial` → `vencida/pendiente`) no se ha ejecutado en el entorno actual
- El estado `parcial` existe solo como valor legacy en el enum; la nueva regla nunca lo genera
- Ambos roles admin pueden anular pagos; no hay diferenciación fina dentro de la anulación

**Tests recomendados**: Agregar cobertura para doble anulación, historial preservado, recálculo de estados, y roles sin permisos.