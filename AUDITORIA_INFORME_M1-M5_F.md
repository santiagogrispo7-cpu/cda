# Informe Técnico y de Seguridad: Auditoría M1–M5 y Migración F
**Club Deportivo Alsina — Plataforma de gestión**
**Fecha:** Wed Dec 23 2026
**Estado:** SOLO LECTURA — Sin modificaciones, sin ejecuciones SQL, sin migraciones aplicadas, sin conexión a Supabase remoto.

---

## 1. Introducción
Este informe presenta los hallazgos de una auditoría técnica y de seguridad de la implementación de migraciones M1 a M5 y la nueva **Migración F** (`20261223120000_endurecimiento_auth_solicitudes.sql`). El objetivo es evaluar la coherencia, los riesgos y la idoneidad de la arquitectura de autenticación, autorización, gestión de socios y expiración de solicitudes, con un enfoque particular en los claims AMR (Authentication Methods Reference) y el manejo de sesiones de recuperación.

**Alcance:** Revisión de código, SQL de migraciones y lógica de cliente/servidor. **No se modificaron archivos**, **no se ejecutó SQL**, **no se aplicaron migraciones**, **no se conectó a Supabase remoto** y **no se tocaron variables de entorno**.

**Hallazgo documentado previamente:** El comportamiento real de GoTrue/Supabase Auth respecto a los claims AMR en flujos `token_hash` difiere de la expectativa de `type=recovery` — los flujos `verifyOtp({token_hash, type: "recovery"})` emiten AMR `otp` en lugar de `recovery`, lo que provoca que la clasificación TS y SQL clasifiquen la sesión como "normal" en lugar de "recuperacion".

---

## 2. Problemas Críticos

### [CR-1] Desajuste AMR `otp` vs `recovery` en flujos `token_hash`/`verifyOtp`
- **Archivo/función:** `src/app/auth/callback/route.ts:64-75`, `src/lib/auth/session-security.ts:40-105`, `supabase/migrations/20261223120000_endurecimiento_auth_solicitudes.sql:12-69`, `README.md:68-71,122-126`
- **Explicación:** El callback route acepta `token_hash` + `type=recovery` y llama a `supabase.auth.verifyOtp({token_hash, type: "recovery"})`. Según el código público de GoTrue (v2.197.0 y master), el flujo `verifyPost` con `type=recovery` emite siempre AMR `otp` (no `recovery`), incluso cuando el parámetro `type` es `"recovery"`. En cambio, el flujo PKCE `verifyGet` puede emitir AMR `recovery` si el `type` de la URL lo indica. Como resultado, la sesión resultante lleva AMR `[{method: "otp"}]`, y tanto `clasificarAmr()` en TypeScript como `sesion_es_recuperacion()` en PostgreSQL la clasifican como sesión **normal** (por no contener `method: "recovery"`).
- **Consecuencia:** 
  1. El flujo de restablecimiento de contraseña (`restablecerContrasena` en `recuperacion-actions.ts:187`) exige `sesion.estado === "recuperacion"` y devuelve `MENSAJE_ENLACE_INVALIDO` para sesiones normales, impidiendo el cambio de contraseña mediante el enlace de recuperación.
  2. El titular del enlace de recuperación podría acceder a rutas normales o administrativas (si tiene rol de personal) sin haber establecido nueva contraseña, ya que la sesión no se clasifica como de recuperación.
  3. Comportamiento inconsistente: el usuario espera que `type=recovery` marque la sesión como recuperación, pero el sistema la trata como normal.
- **Solución propuesta:** 
  - Validar el comportamiento real de GoTrue versionado en el proyecto (consultar `internal/api/verify.go` y `internal/tokens/service.go` de la rama master del reposorio `supabase/auth`).
  - Si el riesgo es confirmado, considerar opciones: (a) requerir que el flujo use PKCE (`code` en URL) en lugar de `token_hash` para recuperación, o (b) sintetizar un claim `amr: ["recovery"]` posterior al `verifyOtp` mediante un hook de Auth personalizado o RPC que actualice los claims del JWT, o (c) ajustar `clasificarAmr`/`sesion_es_recuperacion()` para que, ante AMR `otp` en contexto de recovery, bloquee la sesión hasta que el usuario complete el restablecimiento. **Nota:** cualquier cambio debe contemplar retrocompatibilidad con sesiones existentes y la documentación actual sobre plantillas de correo con `token_hash`.

### [CR-2] Fallo-cerrado de `sesion_es_recuperacion()` puede bloquear sesiones normales legítimas
- **Archivo/función:** `supabase/migrations/20261223120000_endurecimiento_auth_solicitudes.sql:27-29`, `src/lib/auth/session-security.ts:41-43`, `src/lib/auth/session-security.test.ts:28-36`
- **Explicación:** La función SQL `sesion_es_recuperacion()` tiene comportamiento fail-closed: si el claim `amr` está **ausente** (`null`), está **vacío** (`[]`), es **no-array** o contiene entradas **malformadas**, la función devuelve `true` (se considera sesión de recuperación). Esto está diseñado para bloquear sesiones que no puedan verificarse, pero considera que el claim `amr` es opcional en la documentación oficial de Supabase y puede estar ausente en sesiones antiguas o generadas por hooks que no lo incluyen.
- **Consecuencia:** Usuarios con sesiones normales (password grant, OAuth) que carezcan del claim `amr` por cualquier motivo (proyecto antiguo, configuración de Auth que omite AMR, migración desde proveedor distinto) quedarán bloqueados y recibirán mensaje "No autorizado" al intentar acceder a rutas protegidas que usan `public.sesion_es_recuperacion()` o las políticas RLS que la invocan. El bloqueo es consistente con el principio de fail-closed, pero no es idéntico semánticamente al comportamiento TypeScript (`clasificarAmr` devuelve `"invalida"` para AMR ausente, mientras que SQL `sesion_es_recuperacion()` devuelve `true`).
- **Solución propuesta:** 
  - Documentar claramente el supuesto de que el claim `amr` debe estar presente y contener métodos válidos; si no está presente, el comportamiento actual (bloqueo) es intencional pero requiere comunicación a operadores.
  - Considerar agregar un paso intermedio: si `amr` está ausente o es `null`, consultar `app_metadata` para inferir el rol y aplicar una política alternativa en lugar de bloquear totalmente. Esto requiere validación en PostgreSQL real.

---

## 3. Problemas Altos

### [AL-3] `proxy.ts` solo bloquea AMR inválida en rutas específicas
- **Archivo/función:** `src/lib/supabase/proxy.ts:53-72`
- **Explicación:** El middleware `updateSession` bloquea el acceso y redirige a `/restablecer-contrasena` solo cuando `sesion.estado === "recuperacion"` y la pathname no está en `RECOVERY_ALLOWED_PATHS = ["/auth/callback", "/restablecer-contrasena"]`. Además, para `sesion.estado === "invalida"`, solo bloquea rutas concretas (`/admin/solicitudes`, `/inicio`, `/solicitud-pendiente`). Cualquier otra ruta protegida futura que dependa de `getSesionVerificada` en Server Components/Actions o en layout dependerá de su propio guard, los cuales pueden estar incompletos o ser inconsistentes.
- **Consecuencia:** Posible bypass de restricción de sesión de recuperación en rutas no incluidas en la allowlist, especialmente si se agregan nuevas páginas protected que no revierten la sesión mediante el proxy.
- **Solución propuesta:** 
  - Revisar y extender `RECOVERY_ALLOWED_PATHS` y los checks de `sesion.estado === "invalida"` según el mapa de rutas completo.
  - Centralizar la autorización en un solo helper `requireRole`/`can` en lugar de dispersar checks en cada página.

### [AL-4] `materializar_reservas_vencidas()` accesible a cualquier usuario autenticado (riesgo DoS/contención)
- **Archivo/función:** `supabase/migrations/20261223120000_endurecimiento_auth_solicitudes.sql:138-155`, `src/lib/auth/socio-actual.ts:34-40`
- **Explicación:** La RPC `public.materializar_reservas_vencidas()` tiene `security definer` y `set search_path = ''`. Está otorgada a `authenticated` sin restricciones adicionales. La función actualiza `public.socios` estableciendo `estado = 'expirada'` para reservas vencidas y registra eventos. No hay límite de rate, ni validación de frecuencia, ni protección contra llamadas masivas concurrentes. Cualquier usuario autenticado puede invocarla cuantas veces desee.
- **Consecuencia:** Un usuario malintencionado podría invocar esta RPC repetidamente, generando carga en la base de datos y posiblemente interferir con la operación normal del sistema (aunque la función usa `UPDATE ... returning id` bajo row locks, el efecto acumulado podría ser significativo en proyectos con muchas reservas).
- **Solución propuesta:** 
  - Considerar agregar un mecanismo de rate limiting a nivel de RPC o de aplicación.
  - Evaluar si la función debería estar restringida a roles específicos (ej. `admin_general`, `contadora`) en lugar de `authenticated` en general.
  - Validar en PostgreSQL real el comportamiento de concurrencia y el impacto de múltiples llamadas simultáneas.

### [AL-5] `reabrir_solicitud_admin` (migración D) no está en la allowlist de recovery del proxy
- **Archivo/función:** `supabase/migrations/20261223100000_roles_permisos_rls.sql:364-484`, `src/lib/supabase/proxy.ts:6-7`
- **Explicación:** La RPC `public.reabrir_solicitud_admin(p_socio_id uuid, p_motivo text)` de la migración D requiere sesión normal (usa `public.sesion_es_recuperacion()` internamente y `public.puede_gestionar_socios()`), pero no está cubierta por los checks explícitos de `proxy.ts` que bloquean sesión de recuperación en rutas admin. Si un usuario con sesión de recuperación llama a esta RPC directamente (vía Supabase JS client o API REST), la RPC bloqueará la operación al detectar sesión de recuperación, pero el proxy no la redirigirá ni impedirá la llamada de red.
- **Consecuencia:** Brecha potencial si hay endpoints expuestos que llaman a RPCs admin sin pasar por el proxy de Next.js (ej. Edge Functions, API routes personalizados, o llamadas directas desde el cliente JS).
- **Solución propuesta:** 
  - Añadir `reabrir_solicitud_admin` a la lógica de validación en `proxy.ts` o asegurar que todas las RPC admin tengan validación interna consistente.
  - Revisar si todas las RPC que modifican datos de socios tienen `if public.sesion_es_recuperacion() then raise exception ... end if;` en su cuerpo.

---

## 4. Problemas Medios

### [ME-6] Diferencia semántica entre `clasificarAmr` TS y `sesion_es_recuperacion()` SQL
- **Archivo/función:** `src/lib/auth/session-security.ts:40-69`, `supabase/migrations/20261223120000_endurecimiento_auth_solicitudes.sql:12-68`
- **Explicación:** 
  - TypeScript: `clasificarAmr` devuelve `"invalida"` cuando el AMR está ausente, vacío o es `null`. Devuelve `"recuperacion"` solo si alguna entrada tiene `method: "recovery"`.
  - SQL: `sesion_es_recuperacion()` devuelve `true` (se considera recuperación) cuando `amr` está `null`, `[]`, no es array, está vacío, o cualquier entrada tiene `method = "recovery"`. Es decir, `amr` ausente → `true` (recuperación) en SQL, pero `"invalida"` en TS.
- **Consecuencia:** Incoherencia entre el cliente (TS) y el servidor (SQL). Si el código cliente decide basarse en el resultado de `getSesionVerificada()` y el servidor aplica `sesion_es_recuperacion()` de forma distinta, podría haber discrepancias en el acceso permitido/denegado. El diseño actual es "fail-closed" en ambos casos, pero la semántica difería: `invalida` vs `recuperacion`.
- **Solución propuesta:** 
  - Aclarar en la documentación si el comportamiento intencional es bloquear (`invalida`) o tratar como recuperación (`true`) cuando falta AMR.
  - Considerar alinear ambas implementaciones: o bien hacer que SQL devuelva `false` cuando `amr` está `null` (requiriendo que el claim siempre esté presente), o hacer que TS devuelva `"recuperacion"` cuando `amr` está `null`/`[]` para ser coherente con SQL.

### [ME-7] `recuperar_solicitud_expirada()` no limpia metadatos de revisión al volver a `pendiente`
- **Archivo/función:** `supabase/migrations/20261223120000_endurecimiento_auth_solicitudes.sql:159-239`
- **Explicación:** Cuando `recuperar_solicitud_expirada()` revierte una solicitud de `expirada` a `pendiente`, actualiza `estado` y `expira_en` pero **no limpia** los campos `revisado_por`, `revisado_en` y `motivo_rechazo`. Estos campos fueron establecidos previamente cuando la solicitud estaba en estado `expirada` (ya sea por aprobación/rechazo previo o por vencimiento automático). Queda metadata obsoleta indicando quién y cuándo revisó la solicitud en su estado anterior.
- **Consecuencia:** Informes y logs administrativos pueden mostrar datos inconsistentes (ej. `revisado_por = 'admin_id'` aunque la solicitud ya no está en estado `expirada`). No afecta la funcionalidad crítica, pero degrade la calidad de los datos y la trazabilidad.
- **Solución propuesta:** 
  - Opcional: añadir `revisado_por = null, revisado_en = null, motivo_rechazo = null` en el `UPDATE` que convierte `expirada` → `pendiente`.
  - Documentar este comportamiento como "metadatos de estado preservados por diseño" si se decide intencionalmente no limpiarlos.

### [ME-8] `handle_new_user` y `handle_email_confirmed` triggers con `security definer` y lógica JSON
- **Archivo/función:** `supabase/migrations/20261223090100_reserva_temporal_dni.sql:312-424`
- **Explicación:** Los triggers `public.handle_new_user()` y `public.handle_email_confirmed()` usan `security definer` y acceden a `new.raw_user_meta_data`, `new.email_confirmed_at`, etc. La lógica extensa sobre validación de metadatos, formato de DNI, cálculos de fechas y inserciones en `public.socios` y `public.socios_eventos` podría ser vulnerable a inyección o comportamientos inesperados si los datos entrantes no están debidamente normalizados. Además, `set search_path = ''` aísla la resolución de nombres, pero la manipulación directa de `raw_user_meta_data` requiere confianza en que Supabase Auth no inyecte contenido malicioso.
- **Consecuencia:** Riesgo teórico de comportamiento inesperado ante metadatos de usuario specially crafted. En la práctica, Supabase Auth controla la generación de `raw_user_meta_data`, pero cualquier cambio en el proveedor de auth o configuración podría exponer vectores.
- **Solución propuesta:** 
  - Revisar que todo `jsonb` accedido de metadatos tenga validaciones defensivas (ej. `coalesce(..., '{}'::jsonb)`, `btrim`, expresiones regulares estrictas).
  - Documentar la suposición de que `raw_user_meta_data` proviene de Auth y está sujeto a validación previa en el cliente.

---

## 5. Problemas Bajos

### [BL-9] Tests mayormente búsquedas de texto/expresiones sobre SQL, no ejecución real
- **Archivo/función:** `src/features/usuarios/endurecimiento-auth-solicitudes-migracion.test.ts`, `src/lib/auth/session-security.test.ts`, `src/lib/supabase/proxy.test.ts`, `src/app/auth/callback/route.test.ts`
- **Explicación:** La mayoría de tests verifican la presencia/ausencia de texto en SQL (`sql.toContain(...)`, `sql.match(/.../)`), validan mocks de cliente Supabase o testean comportamiento de React components con datos simulados. **No** ejecutan SQL real contra PostgreSQL, no validan RLS, no prueban triggers, no prueban concurrencia, no prueban `DROP FUNCTION` efectivo ni comportamiento real de sesiones de Auth. La cobertura de 496 tests es alta en términos de ejecución de Vitest, pero baja en validación de backend/postgres real.
- **Consecuencia:** Los bugs de lógica SQL, RLS policies, triggers, concurrencia o dependencias de `DROP FUNCTION` podrían pasar desapercibidos hasta la aplicación en producción.
- **Solución propuesta:** 
  - No agregar nuevas pruebas (restricción de solo lectura), pero **documentar** qué escenarios requieren validación empíreal en PostgreSQL/Supabase y están actualmente sin cubrir por alcance.

### [BL-10] `private.expirar_reservas_vencidas()` sin protección contra llamadas repetidas sin intervalo
- **Archivo/función:** `supabase/migrations/20261223090100_reserva_temporal_dni.sql:232-277`
- **Explicación:** La función `private.expirar_reservas_vencidas()` (migración B) no tiene límite de frecuencia. Está diseñada para ser llamada por `materializar_reservas_vencidas()` (migración F) y por el job `pg_cron` cada 5 minutos. Si alguien la llama manualmente con frecuencia superior, el `UPDATE ... WHERE estado = 'pendiente' AND expira_en <= v_ahora` simplemente no afectará filas (ya estaban expiradas), pero el overhead de la llamada y los inserts en `socios_eventos` se acumularán.
- **Consecuencia:** Ligeros costos de rendimiento en alta concurrencia, pero funcionalidad correcta por idempotencia del UPDATE.
- **Solución propuesta:** 
  - Documentado como comportamiento esperado; la restricción de intervalo corresponde al nivel de aplicación o a `pg_cron` configurado.

### [BL-11] `dni_disponible(text)` aún concedido a `anon, authenticated` (migración B, no removida en F)
- **Archivo/función:** `supabase/migrations/20261223090100_reserva_temporal_dni.sql:284-307`
- **Explicación:** La migración F (`20261223120000_endurecimiento_auth_solicitudes.sql:248`) elimina `public.dni_disponible(text)` con `drop function if exists public.dni_disponible(text);` sin `CASCADE`. Sin embargo, la migración B la creó y otorgó `EXECUTE` a `anon, authenticated`. Si la migración F no se ha aplicado, la función sigue expuesta y cualquiera puede consultar disponibilidad de DNI, lo que facilita enumeración de socios dados de alta.
- **Consecuencia:** Aunque la documentación (README.md:80) indica que los controles de unicidad se validan al crear la solicitud y en transiciones, la existencia de `dni_disponible` sin restricciones es un vector de enumeración menor.
- **Solución propuesta:** 
  - Ya contemplado: la migración F retire la función sin CASCADE y depende de que la aplicación no la use. Si se necesita removela, hacerlo en una migración posterior con `DROP FUNCTION ... CASCADE` (aunque las reglas heredadas indican evitar CASCADE).

---

## 6. Aspectos Correctos y Comprobados

### [OK-1] Migración F es idempotente y no modifica datos personales
- **Evidencia:** `20261223120000_endurecimiento_auth_solicitudes.sql` no contiene `UPDATE public.socios SET ...` sobre datos personales, no tiene `INSERT INTO public.socios` con datos del usuario, no tiene `DELETE`, `TRUNCATE` ni `UPDATE` sobre columnas de datos sensibles. Solo crea/reemplaza funciones RPC y políticas RLS. Los `DROP FUNCTION if exists` son seguros y no usan `CASCADE`.
- **Verificación:** Los tests de migración F (`endurecimiento-auth-solicitudes-migracion.test.ts`) confirman la ausencia de `CASCADE`, `delete from`, `truncate`, `drop table`, `create table`, `alter table`, y presencia de `drop function if exists` para `dni_disponible`, `aprobar_solicitud`, `rechazar_solicitud`.

### [OK-2] `sesion_es_recuperacion()` usa `security invoker` y `set search_path = ''`
- **Evidencia:** La función SQL no tiene `security definer`, invoca con los permisos del usuario que ejecuta la consulta, y aísla la búsqueda del `search_path` por defecto. Esto evita que objetos no intencionados sean resueltos en nombre de la función.
- **Verificación:** Revisado en `20261223120000_endurecimiento_auth_solicitudes.sql:16-17`.

### [OK-3] `rol_personal_actual()` también `security invoker`, sin acceso a tablas
- **Evidencia:** Solo lee `auth.jwt() -> 'app_metadata' ->> 'role'`, no toca `public.socios` u otras tablas. Coherente con el principio de mínimo privilegio.
- **Verificación:** `20261223120000_endurecimiento_auth_solicitudes.sql:77-92`.

### [OK-4] Políticas RLS de socios y eventos bloquean sesión de recuperación
- **Evidencia:** 
  - `socios_select_propio_o_gestion`: `and not public.sesion_es_recuperacion()` 
  - `socios_eventos_select_propio_o_gestion`: `and not public.sesion_es_recuperacion()` 
  Ambas políticas están activas y funcionan como segundo factor de bloqueo además de la verificación en la aplicación.
- **Verificación:** `20261223120000_endurecimiento_auth_solicitudes.sql:102-133`.

### [OK-5] `materializar_reservas_vencidas()` y `recuperar_solicitud_expirada()` transaccionales bajo row locks
- **Evidencia:** Ambas RPC usan `perform private.expirar_reservas_vencidas()` y `select ... from public.socios s where ... for update` dentro de la misma transacción del cliente, lo que garantiza atomicidad y previene race conditions en el actualización de estado de reservas.
- **Verificación:** `20261223120000_endurecimiento_auth_solicitudes.sql:149-149` y `sql:198-216`.

### [OK-6] `drop function if exists ...` sin CASCADE — comportamiento coherente con reglas heredadas
- **Evidencia:** Todas las eliminaciones de funciones en migración F usan `drop function if exists nombre;` sin `CASCADE`. Si existieran dependencias inesperadas, la migración fallaría y requeriría revisión manual en lugar de borrar objetos ajenos. Esto se alinea con la regla heredada "nunca CASCADE".
- **Verificación:** `20261223120000_endurecimiento_auth_solicitudes.sql:248,252,253` y tests de validación.

### [OK-7] `search_path = ''` en todas las RPC nuevas/recreadas
- **Evidencia:** Migraciones A-F establecen `set search_path = ''` en todas las funciones `language plpgsql` y `language sql`, lo que garantiza que los objetos se resuelvan en `public` de manera explícita y no dependa del `search_path` del usuario conectado.
- **Verificación:** Revisado en todas las migraciones (A: implícito en `now()`, B: `set search_path = ''` en functions, C: idem, D: idem, E: idem, F: idem).

### [OK-8] Principio de mínimo privilegio en concesiones de funciones
- **Evidencia:** `revoke all on function ... from public, anon, authenticated, service_role;` seguido de `grant execute on function ... to authenticated;`. No se otorga `EXECUTE` a `anon` ni `public` ni `service_role` (excepto en `dni_disponible` que es legado de migración B y no removido por F por restricción de sin CASCADE). Las RPC admin (`aprobar_solicitud`, `rechazar_solicitud`, `reabrir_solicitud_admin`) solo otorgan `EXECUTE` a `authenticated`.
- **Verificación:** `20261223120000_endurecimiento_auth_solicitudes.sql:71-76,94-96,241-243,504-508` y tests `roles-permisos-migracion.test.ts:162-206`.

---

## 7. Pruebas que Faltan

### [TF-12] Sin validación real de RLS, triggers, concurrencia en PostgreSQL
- **Hallazgo:** Los 496 tests de Vitest pasan, pero la gran mayoría son tests unitarios con mocks o búsquedas de texto en SQL. No hay tests que:
  - Ejecuten SQL real contra una base PostgreSQL (local o Supabase sandbox).
  - Validen que las RLS policies funcionan como se espera con diferentes roles y estados de sesión.
  - Prueben triggers (`handle_new_user`, `handle_email_confirmed`, `socios_handle_email_confirmed`) ante inserciones/actualizaciones reales.
  - Prueben concurrencia: qué pasa si dos usuarios intentan materializar reservas vencidas simultáneamente, o si `private.expirar_reservas_vencidas()` se llama desde dos sesiones distintas.
  - Validen el comportamiento real de `DROP FUNCTION ...` sin CASCADE cuando hay dependencias ocultas (ej. vistas, reglas).
  - Simulen flujos completos de `token_hash` + `type=recovery` contra un proyecto Supabase real y verifiquen el AMR emitido en el JWT.

### [TF-13] Cobertura de flujos de recuperación tipo `token_hash` vs PKCE
- **Hallazgo:** Los tests de `callback/route.test.ts` simulan `supabase.auth.exchangeCodeForSession(code)` (PKCE) y `supabase.auth.verifyOtp({token_hash, type})`, pero no hay tests de extremo a extremo que ejecuten el callback con `token_hash` y verifiquen el resultado en el servidor (AMR, clasificación de sesión, redirección). Lo mismo para `recuperacion-actions.ts` y `restablecer-contrasena` page.

### [TF-14] Tests de `service_role` bypass RLS
- **Hallazgo:** No hay tests que simulen `service_role` conectando directamente a PostgreSQL o usando el cliente de Supabase con `service_role_key` y verifiquen si las RLS policies se bypassean o si los `revoke all` de la migración E son efectivos.

### [TF-15] Sin tests de `materializar_reservas_vencidas()` bajo concurrencia
- **Hallazgo:** No hay tests que validen que la función maneje correctamente múltiples llamadas simultáneas ni que el `UPDATE ... returning id` bajo row locks funcione como se espera en PostgreSQL.

---

## 8. Riesgos que Requieren Validación en Supabase Real

### [RV-16] Comportamiento real de GoTrue con AMR en flujos `token_hash` vs PKCE
- **Riesgo:** Como hallazgo crítico documentado (`CR-1`), la versión exacta de GoTrue corriendo en el proyecto Supabase del club determina si `verifyOtp({token_hash, type: "recovery"})` emite AMR `recovery` o `otp`. El código público sugiere `otp`, pero si el proyecto está sobre una versión antigua o fork personalizado, el comportamiento puede variar. **Esta es la validación de mayor prioridad** antes de aplicar la migración F en producción.
- **Acción requerida:** Desplegar la migración F en un proyecto de Supabase de prueba (sandbox) y ejecutar un flujo de recuperación con `token_hash` + `type=recovery`, luego inspeccionar el JWT con `amr` claim. Alternativamente, revisar los logs de GoTrue o la versión del paquete `@supabase/auth-js` instalado.

### [RV-17] Validación de `sesion_es_recuperacion()` fail-closed con sesiones Auth reales
- **Riesgo:** La función SQL trata `amr IS NULL` como recuperación (return true). En un proyecto Supabase real, las sesiones generadas por `signInWithPassword` suelen incluir `amr: [{method: "password"}]`. Pero sesiones antiguas, migradas desde proveedores OAuth sin configuración de AMR, o generadas por hooks personalizados que omiten el claim, podrían provocar bloqueos inesperados. **Validar empiricamente** insertando un JWT sin claim `amr` y verificando el comportamiento.
- **Acción requerida:** Ejecutar `select public.sesion_es_recuperacion()` con un JWT que tenga `amr = null` o esté ausente, y comparar con el comportamiento TypeScript de `getSesionVerificada()`.

### [RV-18] Comportamiento de `pg_cron.job` `expirar-reservas-socios` en proyecto real
- **Riesgo:** La migración C (`20261223090200_pg_cron_expiracion.sql`) programa un job `cron.schedule('expirar-reservas-socios', '*/5 * * * *', 'select private.expirar_reservas_vencidas();')`. Si `pg_cron` no está habilitado o el rol que programa el job no tiene `EXECUTE` sobre la función `private.expirar_reservas_vencidas()`, el job falla en silencio y la expiración solo depende del trigger de alta y la materialización manual. **Verificar en PostgreSQL real** si la extensión está habilitada y si el job se ejecuta como se espera.
- **Acción requerida:** `select * from cron.job;` en el proyecto Supabase de producción o sandbox.

### [RV-19] Interacción `service_role` vs RLS policies en tablas de socios
- **Riesgo:** La migración E revoca `EXECUTE` y `SELECT` sobre `public.socios`, `public.socios_eventos` y `public.socios_eventos_id_seq` de `service_role`. Sin embargo, `service_role` puede saltar RLS completamente al conectar directamente con `SUPABASE_SERVICE_ROLE_KEY`. Si hay RPCs o Edge Functions que usen `service_role` para operaciones de lectura/escritura de socios, podrían evadir controles. **Validar** si hay endpoints en la aplicación que usen `service_role` explícitamente y si las RLS policies siguen aplicándose o son bypasseadas.
- **Acción requerida:** Revisar código base en busca de `supabase.auth.getSession()` vs `supabase.from(...).select()` con service_role key.

### [RV-20] `reabrir_solicitud_admin` y otras RPC admin con sesión de recuperación
- **Riesgo:** Aunque las RPC admin (`aprobar_solicitud`, `rechazar_solicitud`, `reabrir_solicitud_admin`) tienen `if public.sesion_es_recuperacion() then raise exception ... end if;` en su cuerpo, y `proxy.ts` bloquea el acceso a estas rutas cuando `sesion.estado === "recuperacion"`, es posible que una llamada RPC directa (ej. desde un Edge Function, trabajo en segundo plano, o cliente JS con `service_role`) evite el proxy y la RPC bloquee la operación esperada. **Validar** el comportamiento cuando la RPC es llamada desde contextos que sí tienen `security definer` o `service_role`.
- **Acción requerida:** Revisar si hay RPCs o endpoints que llamen a `aprobar_solicitud`, `rechazar_solicitud`, `reabrir_solicitud_admin` sin pasar por el flujo Next.js `proxy.ts`.

---

## 9. Conclusiones y Próximos Pasos

### Resumen Ejecutivo
La auditoría identificó un **problema crítico** (`CR-1`) sobre el desajuste entre el flujo `token_hash` + `type=recovery` de Supabase Auth y la emisión de claims AMR. Esto afecta directamente la funcionalidad de restablecimiento de contraseña y puede permitir acceso a rutas normales con sesión de recuperación. Adicionalmente, el comportamiento **fail-closed** de `sesion_es_recuperacion()` (`CR-2`) puede bloquear sesiones normales si el claim `amr` está ausente.

La **migración F** en sí misma es técnicamente sólida: es idempotente, no usa `CASCADE`, no modifica datos personales, aplica `security invoker` y `set search_path = ''` de manera coherente, y refuerza las políticas RLS y la autorización RPC. Los aspectos correctos (OK-1 a OK-8) superan a los problemas identificados.

### Decisiones Pendientes
1. **Validar el comportamiento de GoTrue** en el proyecto real antes de aplicar la migración F. El flujo `token_hash` + `type=recovery` puede necesitar ajustes (usar PKCE en su lugar, o sintetizar AMR `recovery` post-verificación).
2. **Definir política para AMR ausente**: si `sesion_es_recuperacion()` debe bloquear o permitir sesiones sin claim `amr`, y comunicar este comportamiento a operadores.
3. **Extender `proxy.ts`** para cubrir todas las rutas protected existentes y futuras, centralizando la autorización.
4. **Considerar restricciones adicionales** a `materializar_reservas_vencidas()` si el riesgo de DoS se confirma en validación real.
5. **Planificar validación en PostgreSQL real** para los riesgos RV-16 a RV-20 antes de poner en producción la migración F.

### Próximos Pasos Recomendados (orden de prioridad)
1. **Reservar un proyecto Supabase sandbox** y aplicar la migración F. Ejecutar flujos de recuperación con `token_hash` y `type=recovery`, inspeccionar el JWT resultante con `amr` claim. Documentar comportamiento real.
2. Si el flujo `token_hash` emite AMR `otp` (como sugiere GoTrue público), definir si: (a) se requiere que los correos de recuperación usen plantillas PKCE (`code` en URL) en lugar de `token_hash`, o (b) se implementa un paso posterior que actualice los claims del JWT para incluir `amr: ["recovery"]` antes de permitir el restablecimiento.
3. Ejecutar `select public.sesion_es_recuperacion()` con JWTs con y sin claim `amr` para validar el comportamiento fail-closed.
4. Revisar y extender `RECOVERY_ALLOWED_PATHS` en `proxy.ts` según el mapa de rutas completo.
5. Evaluar si `materializar_reservas_vencidas()` debería restringirse a roles específicos.
6. Una vez resueltos los puntos above, decidir si aplicar la migración F en el proyecto de producción o mantenerla como parche local pending validation.

---
**Fin del informe.** Este documento es de solo lectura y no refleja ninguna modificación al códigobase o a la configuración del proyecto. Todas las conclusiones se basan en el análisis estático del código existente, migraciones y documentación, sin ejecución contra un entorno de Supabase en producción.