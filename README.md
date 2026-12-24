# Club Deportivo Alsina — Plataforma de gestión

Base inicial de la aplicación web para administrar socios, cuotas, pagos, informes y usuarios del club.

## Tecnologías

- Next.js (App Router) + React + TypeScript en modo `strict`.
- Supabase (`@supabase/ssr` + `@supabase/supabase-js`) para Auth y datos.
- Tailwind CSS v4.
- ESLint (flat config, `eslint-config-next`) + Prettier.
- Vitest + React Testing Library para pruebas unitarias y de componentes.
- Node.js 24 (ver `.nvmrc`).

Playwright y las funcionalidades del club se incorporarán en etapas posteriores.

## Requisitos

- Node.js 24 (se recomienda `nvm use` para respetar `.nvmrc`).
- npm 11 o superior.

## Puesta en marcha

```bash
npm install
npm run dev
```

Copiá `.env.example` a `.env.local` y completá las variables públicas de tu proyecto de Supabase:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

No agregues claves secretas ni `service_role` a variables `NEXT_PUBLIC_*`. `.env.local` está ignorado por Git.

## Supabase

- `src/lib/supabase/client.ts` — cliente de navegador (`createBrowserClient`).
- `src/lib/supabase/server.ts` — cliente de servidor para Server Components, Server Actions y Route Handlers (cookies).
- `src/lib/supabase/proxy.ts` + `src/proxy.ts` — actualización de sesión por cookies en cada request (`getClaims`).
- `supabase/migrations/20261222150000_registro_socios.sql` — tablas, restricciones, trigger de alta, RPC de aprobación/rechazo y políticas RLS.
- `supabase/migrations/20261223090000_estado_expirada_enum.sql` — migración A: agrega el valor `expirada` al enum de solicitudes.
- `supabase/migrations/20261223090100_reserva_temporal_dni.sql` — migración B: reserva temporal de DNI, índice único parcial, vencimientos, historial `socios_eventos`, recuperación y reapertura.
- `supabase/migrations/20261223090200_pg_cron_expiracion.sql` — migración C: programa la expiración periódica solo si `pg_cron` ya está habilitado.
- `supabase/migrations/20261223100000_roles_permisos_rls.sql` — migración D: roles definitivos (`admin_general`, `admin_socios`, `admin_contenido`), helpers de permisos, RLS y RPC administrativas.
- `supabase/migrations/20261223110000_privilegios_service_role.sql` — migración E: corrección idempotente para revocar los privilegios directos de `service_role` sobre `public.socios`, `public.socios_eventos` y `public.socios_eventos_id_seq` cuando la migración D ya fue aplicada.
- `supabase/migrations/20261223120000_endurecimiento_auth_solicitudes.sql` — migración F (local, pendiente de revisión y aplicación manual, **no ejecutada**): endurecimiento de sesiones de recuperación, materialización perezosa de reservas vencidas, recuperación de solicitudes expiradas y RPC de aprobación/rechazo con retorno tipado. Retira `dni_disponible(text)` sin `CASCADE` y elimina/recrea `aprobar_solicitud`/`rechazar_solicitud` sin `CASCADE`. Requiere las migraciones A–E aplicadas.

La aplicación queda disponible en http://localhost:3000. La raíz redirige a `/login`:

- `/login` — inicio de sesión real de socios con correo y contraseña (`signInWithPassword`). Redirige a `/inicio` si la solicitud está `aprobada` o a `/solicitud-pendiente` en los demás estados. Muestra avisos para errores de callback (`?error=confirmacion` o `?error=registro`) y para la confirmación de contraseña actualizada (`?contrasena-actualizada=1`). Incluye enlace a `/reenviar-confirmacion`. El botón de Google sigue siendo visual y muestra que no está disponible.
- `/crear-cuenta` — registro público de socios en dos pasos: identificación personal (DNI, nombre, apellido, fecha de nacimiento, teléfono) y creación de cuenta (correo, contraseña, confirmación y términos). La solicitud queda con estado `pendiente` y rol `socio`; el correo debe confirmarse mediante `/auth/callback?flujo=confirmacion`. Solo se valida el formato del DNI (7 u 8 dígitos), sin consultar disponibilidad; la respuesta es genérica ante éxito, correo ya existente o cuenta ya registrada, y los errores de Auth se clasifican por `code` (un 422 o error desconocido nunca se informa como correo duplicado). El correo admite hasta 254 caracteres.
- `/auth/callback` — procesa `code` (PKCE) o `token_hash` + `type` (`signup`/`email` para confirmación de registro; `recovery` para recuperación desde cualquier dispositivo). El parámetro `next` solo permite los valores exactos `/restablecer-contrasena` y `/restablecer-contrasena?acceso=admin`; cualquier otro destino redirige al login con error sin llamar a Supabase. `flujo=confirmacion` identifica el callback de registro/reenvío y no habilita `next`. Al confirmar, verifica que la sesión resultante sea normal y redirige a `/inicio` si la solicitud está `aprobada` o a `/solicitud-pendiente` en los demás estados. En recuperación redirige al restablecimiento conservando el contexto administrativo.
- `/solicitud-pendiente` — estado de la solicitud para usuarios con sesión normal todavía no aprobados: muestra pendiente, rechazada (con motivo) o expirada. Antes de leer materializa las reservas vencidas mediante `materializar_reservas_vencidas()`; en estado `expirada` permite recuperar la solicitud mediante `recuperar_solicitud_expirada()`. Incluye cierre de sesión real.
- `/inicio` — portal de socios; requiere sesión normal (AMR válido, sin recuperación) y solicitud `aprobada`, e incluye cierre de sesión real.
- `/admin/solicitudes` — listado de solicitudes pendientes, rechazadas y expiradas para `admin_general` y `admin_socios` (`app_metadata.role`) con sesión normal, con acciones de aprobar, rechazar y reabrir mediante RPC (la reapertura exige motivo). Antes de leer materializa las reservas vencidas; si falla la materialización o la verificación de sesión no consulta las solicitudes. Aprobar o rechazar una solicitud pendiente ya vencida la marca atómicamente como `expirada`, registra el evento como `sistema` y devuelve `expirada`, que la interfaz informa para recargar la lista. `admin_contenido` no puede acceder a la gestión de socios.
- `/admin/login` — acceso real del personal autorizado con correo y contraseña. `admin_general` y `admin_socios` van a `/admin/solicitudes`; `admin_contenido` inicia sesión pero recibe un aviso porque su sección todavía no está disponible; roles no autorizados se rechazan con cierre de sesión local. Muestra la confirmación con `?contrasena-actualizada=1` y enlaza al reenvío de confirmación con `?acceso=admin`. No ofrece Google.
- `/recuperar-contrasena` — envía el correo real de recuperación (`resetPasswordForEmail`) con confirmación genérica para no revelar si la cuenta existe. Construye el callback con el origen público del sitio (`NEXT_PUBLIC_SITE_URL` prioritario o, si no está definido, los headers del request) y conserva el contexto administrativo con `?acceso=admin`. El límite de intentos muestra un aviso específico sin registrar el error.
- `/restablecer-contrasena` — muestra el formulario solo si la sesión verificada es de recuperación. Sin sesión de recuperación muestra únicamente el aviso de enlace inválido y un enlace para solicitar uno nuevo conservando `?acceso=admin`; la acción del servidor también rechaza sesiones normales antes de llamar a `updateUser`. Tras cambiar la contraseña intenta cerrar la sesión con `signOut({ scope: "global" })` y, si falla, con `signOut({ scope: "local" })`, y redirige a `/admin/login?contrasena-actualizada=1` si el usuario tiene un rol de personal válido o a `/login?contrasena-actualizada=1` en caso contrario. No promete la revocación de otras sesiones fuera de lo que permita Supabase.
- `/reenviar-confirmacion` — formulario de reenvío de confirmación para socios (y para el personal con `?acceso=admin`). Valida el correo con Zod (máximo 254 caracteres) y llama a `resend({ type: "signup" })` con `emailRedirectTo` apuntando a `/auth/callback?flujo=confirmacion`. Responde con un mensaje genérico exista o no una cuenta pendiente y un 429/rate limit se informa como tal sin registrar detalles.

### Autenticación: estado y pendientes de configuración

Las pantallas de login, cierre de sesión, recuperación, restablecimiento y reenvío de confirmación ya están conectadas a Supabase Auth, y las acciones administrativas/de socios llaman a las RPC existentes. Para funcionar contra un proyecto real requieren las migraciones A–F aplicadas y la configuración de Email, URLs, plantillas y roles indicada abajo. La migración F está versionada localmente pero **no fue ejecutada**; en esta entrega no se validó contra un proyecto Supabase remoto ni se aplicaron migraciones.

- **Google** no está implementado: el botón «Continuar con Google» de `/login` solo muestra un aviso y no autentica ni redirige. Falta configurar el provider OAuth en Supabase y el flujo asociado.
- **URLs de correo**: los enlaces de confirmación y reenvío usan `/auth/callback?flujo=confirmacion` y los de recuperación usan `/auth/callback?next=%2Frestablecer-contrasena` o `/auth/callback?next=%2Frestablecer-contrasena%3Facceso%3Dadmin` (el valor de `next` viaja URL-encoded). El servidor arma esas URLs con `getSiteOrigin()`: prioriza `NEXT_PUBLIC_SITE_URL` (solo `http`/`https`, sin credenciales) y, si falta o es inválida, usa `origin`/`x-forwarded-host`/`host` del request. Configurá `NEXT_PUBLIC_SITE_URL` en producción para que el origen sea determinista.
- **Allowlist de Redirect URLs**: en Supabase deben estar permitidas las URLs de callback anteriores para el origen del sitio. Agregá el callback base y las variantes con sus parámetros de query; si la consola pide un patrón, limitarlo al path `/auth/callback` del origen propio (evitá comodines amplios sobre todo el sitio) y verificá que `NEXT_PUBLIC_SITE_URL` coincida con el origen permitido. Si una URL no está permitida, Supabase puede redirigir al Site URL y el flujo no llegará al callback.
- **Plantillas de correo manuales (apertura en otro dispositivo)**: el callback acepta tanto `code` (PKCE, mismo navegador) como `token_hash` + `type`. Para que la confirmación y la recuperación funcionen al abrir el enlace desde otro dispositivo o navegador, personalizá en **Authentication → Email Templates** los enlaces de las plantillas **Confirm signup** y **Reset password** para que apunten al callback con `token_hash`:
  - Confirm signup: `{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=signup` (también lo usa el reenvío de confirmación).
  - Reset password: `{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=recovery`.
  Esto requiere que `.RedirectTo` esté permitido en la allowlist y llegue con query (`?flujo=confirmacion` o `?next=...`). Las plantillas por defecto basadas en `{{ .ConfirmationURL }}` / PKCE pueden depender del navegador donde se solicitó el correo. No se modificaron plantillas ni configuración externa en esta entrega.
- **Sesiones y recuperación**: `src/lib/auth/session-security.ts` verifica la sesión con `getClaims()` y clasifica el AMR de forma estricta y fail-closed (AMR ausente, vacío o malformado se trata como inválido; cualquier entrada `recovery` prevalece). `src/lib/supabase/proxy.ts` solo permite una sesión de recuperación en `/auth/callback` y `/restablecer-contrasena` exactos, y redirige el resto a `/restablecer-contrasena` conservando cookies y headers. Con AMR inválida redirige `/inicio` y `/solicitud-pendiente` a `/login` y `/admin/solicitudes` a `/admin/login`. Además del proxy, las páginas y acciones del servidor exigen sesión normal; la migración F refuerza lo mismo en base: `sesion_es_recuperacion()` fail-closed, `rol_personal_actual()` devuelve `null` en recuperación, las políticas RLS de `socios`/`socios_eventos` bloquean recuperación y las RPC administrativas/de recuperación rechazan ese estado.
- **Cambio de contraseña**: solo se acepta con sesión de recuperación; una sesión normal o inválida recibe el mensaje de enlace inválido sin llamar a `updateUser`. Después del cambio se intenta `signOut({ scope: "global" })` con fallback a `signOut({ scope: "local" })` y se redirige al login que corresponda con la confirmación; no se afirma que otras sesiones o refresh tokens queden revocados más allá del cierre que Supabase efectivamente complete.

### Antiabuso y límites de correo

Controles implementados en la aplicación:

- Confirmación genérica y uniforme en registro, recuperación y reenvío de confirmación (no revelan si el correo o el DNI existen), y errores de Auth clasificados por `code`.
- Eliminación de la consulta pública `dni_disponible(text)` (migración F) y de cualquier verificación previa de disponibilidad; la unicidad se valida al crear la solicitud y en las transiciones.
- Límite de intentos nativo de Supabase Auth traducido a un mensaje claro; los errores de rate limit no se registran.

Pendientes de configuración o implementación externa (no implementados en esta entrega, documentados como propuesta):

- **CAPTCHA** (Turnstile/hCaptcha) verificado en servidor e integrado en Supabase Auth para registro, login, recuperación y reenvío; hoy el formulario no envía token de captcha.
- **WAF / rate limiting en el borde** (por IP y por ruta) antes de llegar a las Server Actions y al callback.
- **Almacenamiento persistente de intentos/auditoría** para cuotas propias por correo/IP y monitoreo; la aplicación no mantiene un store de rate limiting propio.
- **SMTP propio** para producción. El SMTP integrado de Supabase es de mejor esfuerzo y tiene límites bajos (en proyectos gratuitos suele limitar el envío a unos pocos correos por hora), por lo que confirmaciones, reenvíos y recuperación pueden demorar o fallar; configurá un proveedor SMTP verificado y dominio propio.
- **Monitoreo y alertas** de picos de registro/reenvío/recuperación y de errores de Auth.

No se implementaron CAPTCHA, WAF, almacenamiento persistente adicional ni cambios de plantillas/configuración de Supabase porque quedan fuera del alcance de esta entrega.

### Registro de socios: configuración manual en Supabase

Orden de migraciones (aplicar en este orden; no fusionar la A con la B ni la D con la E; la F requiere A–E aplicadas):

1. `supabase/migrations/20261222150000_registro_socios.sql` — base inicial: `public.socios`, `UNIQUE` de `dni`/`user_id`, checks de formato, trigger `socios_handle_new_user` sobre `auth.users`, RPC y RLS.
2. `supabase/migrations/20261223090000_estado_expirada_enum.sql` — migración A: agrega `expirada` al enum `public.estado_solicitud`. Debe confirmarse en su propia transacción antes de aplicar la B.
3. `supabase/migrations/20261223090100_reserva_temporal_dni.sql` — migración B: agrega `expira_en`/`confirmado_en`, constraint de vigencia por estado, índice único parcial `socios_dni_activo_uidx`, índice de vencimiento, tabla `socios_eventos`, backfill de solicitudes existentes, `user_id` nullable con `ON DELETE SET NULL`, funciones, triggers, permisos y RLS. Hace `LOCK TABLE public.socios IN ACCESS EXCLUSIVE MODE`; aplicarla en una ventana de mantenimiento con las altas pausadas y backup previo. En Supabase CLI cada archivo se ejecuta como migración separada; no ejecutar sentencias sueltas en el SQL Editor sin envolverlas en una transacción.
4. `supabase/migrations/20261223090200_pg_cron_expiracion.sql` — migración C: si `pg_cron` ya está habilitado, desprograma cualquier job homónimo `expirar-reservas-socios` y lo vuelve a programar cada 5 minutos (sin duplicados). Si no está habilitado o el rol no tiene permisos sobre `cron`, emite un aviso claro sin ocultar errores inesperados. En ese caso, habilitar `pg_cron` desde **Dashboard → Database → Extensions** (configuración externa) y ejecutar manualmente como `postgres` u otro rol que tenga permisos sobre `cron` y sea dueño o tenga `EXECUTE` sobre `private.expirar_reservas_vencidas()` (el job se ejecuta con el rol que lo programa):
   ```sql
   select cron.schedule(
     'expirar-reservas-socios',
     '*/5 * * * *',
     'select private.expirar_reservas_vencidas();'
   );
   ```
   Verificar con `select jobid, jobname, schedule, command, active, username from cron.job;`. Sin `pg_cron`, la expiración perezosa sigue funcionando: el trigger de alta, `materializar_reservas_vencidas()` (invocada por las vistas de socio y administración) y `recuperar_solicitud_expirada()` materializan las reservas vencidas.
5. `supabase/migrations/20261223100000_roles_permisos_rls.sql` — migración D: define los roles definitivos de personal (`admin_general`, `admin_socios`, `admin_contenido`), los helpers de permisos, las políticas RLS de lectura y la autorización de las RPC administrativas. También transiciona los roles legados de `app_metadata` (`admin` → `admin_general`; `contadora` y `secretaria` → `admin_socios`).
6. `supabase/migrations/20261223110000_privilegios_service_role.sql` — migración E: revoca de forma idempotente los privilegios directos de `service_role` sobre `public.socios`, `public.socios_eventos` y la secuencia `public.socios_eventos_id_seq`. Es necesaria para bases donde la migración D ya fue aplicada con el `REVOKE` anterior; en una base limpia se aplica después de D sin recrear objetos.
7. `supabase/migrations/20261223120000_endurecimiento_auth_solicitudes.sql` — migración F (local, pendiente de revisión y aplicación manual; **no ejecutada** en esta entrega): crea/reemplaza `sesion_es_recuperacion()`, `rol_personal_actual()`, `materializar_reservas_vencidas()` y `recuperar_solicitud_expirada()`; recrea las políticas RLS de lectura de `socios` y `socios_eventos` bloqueando sesiones de recuperación; elimina `dni_disponible(text)` y recrea `aprobar_solicitud`/`rechazar_solicitud` con retorno `public.estado_solicitud` (los `DROP FUNCTION` son explícitos y sin `CASCADE`: si existiera una dependencia inesperada, la migración debe fallar y revisarse en lugar de borrar objetos ajenos). Es idempotente, no modifica datos personales, no agrega tablas/columnas/índices y revoca todos los privilegios de las funciones nuevas/recreadas salvo `EXECUTE` para `authenticated`. Revisarla y aplicarla manualmente con backup previo; si se aplica con SQL Editor, envolverla en una transacción.

Luego de aplicar las migraciones:

1. **Authentication → Providers → Email**: habilitar Email y activar **Confirm email**.
2. **Authentication → URL Configuration**: configurar Site URL (`http://localhost:3000` en desarrollo) y agregar en Redirect URLs las variantes del callback para el origen del sitio (en producción, reemplazar por el dominio real):
   - `http://localhost:3000/auth/callback`
   - `http://localhost:3000/auth/callback?flujo=confirmacion` (confirmación y reenvío)
   - `http://localhost:3000/auth/callback?next=%2Frestablecer-contrasena` (recuperación de socio; `next=/restablecer-contrasena`)
   - `http://localhost:3000/auth/callback?next=%2Frestablecer-contrasena%3Facceso%3Dadmin` (recuperación de personal; `next=/restablecer-contrasena?acceso=admin`)
   Si la consola exige patrones comodín, limitarlos al path `/auth/callback` del origen propio y evitar comodines amplios sobre todo el sitio. Configurá además `NEXT_PUBLIC_SITE_URL` con ese mismo origen público: el servidor lo prioriza para construir las URLs de callback (confirmación, reenvío y recuperación); si falta o es inválida, usa los headers del request.
3. **Authentication → Email Templates**: para que los enlaces funcionen también al abrirse desde otro dispositivo o navegador, personalizar los enlaces de **Confirm signup** y **Reset password** para usar `token_hash` en lugar de depender solo de PKCE:
   - Confirm signup: `{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=signup`
   - Reset password: `{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=recovery`

   El callback acepta `type=signup` o `type=email` para confirmación y únicamente `type=recovery` para recuperación. Las plantillas por defecto que usan `{{ .ConfirmationURL }}` pueden requerir el mismo navegador donde se pidió el correo; para el flujo entre dispositivos hay que aplicar este ajuste manual. No se modificaron plantillas ni configuración de Supabase desde el repositorio. Para producción conviene configurar un SMTP propio (ver *Antiabuso y límites de correo*).
4. **Designar administradores**: el rol se guarda en `app_metadata` (no modificable por el usuario). Los roles de personal válidos son `admin_general`, `admin_socios` y `admin_contenido`:
   - `admin_general`: gestiona socios y contenido.
   - `admin_socios`: gestiona socios, no contenido.
   - `admin_contenido`: gestiona contenido, no socios.

   Desde el SQL Editor, por ejemplo para designar un administrador general:

   ```sql
   update auth.users
   set raw_app_meta_data =
     coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin_general"}'::jsonb
   where email = 'correo-del-admin@club.org';
   ```

   Sin un rol de personal válido, un usuario no puede listar socios ajenos ni ejecutar `aprobar_solicitud` / `rechazar_solicitud`. Los roles `admin`, `contadora` y `secretaria` son legados y no se aceptan en el código nuevo; la migración D los transiciona. Después de aplicar la migración, las sesiones administrativas existentes deben cerrar sesión y volver a iniciar para obtener los claims actualizados.

5. **Formularios de autenticación**: `/login`, `/admin/login`, `/crear-cuenta`, `/recuperar-contrasena`, `/restablecer-contrasena`, `/reenviar-confirmacion` y el cierre de sesión ya llaman a Supabase Auth en el código. Con las migraciones A–F y la configuración anterior, el personal autorizado con rol `admin_general` o `admin_socios` puede aprobar, rechazar y reabrir solicitudes desde `/admin/solicitudes`. El botón de Google no está conectado y solo muestra un aviso.

Estados y reglas de vigencia:

- `pendiente`: reserva el DNI. Sin correo confirmado vence a las 48 horas; confirmado, vence a los 14 días desde la confirmación.
- `aprobada`: socio aprobado; el DNI queda reservado de forma permanente.
- `rechazada`: el DNI se libera de inmediato; la fila se conserva como historial.
- `expirada`: la reserva venció y el DNI se libera; la fila se conserva como historial. Sin `pg_cron`, las reservas vencidas se materializan de forma perezosa al consultar la solicitud del socio o el listado administrativo (`materializar_reservas_vencidas()`), al recuperar la solicitud y en el trigger de alta. Si un administrador intenta aprobar o rechazar una solicitud `pendiente` ya vencida, la RPC la marca como `expirada`, registra el evento como `sistema` y devuelve `expirada` (la interfaz pide recargar la lista) en lugar de dejarla atascada o aprobarla tarde. La confirmación tardía del correo no reactiva la solicitud; el usuario con sesión normal puede recuperarla con `recuperar_solicitud_expirada()` si el DNI sigue libre y el correo está confirmado.
- La reapertura de solicitudes `rechazada` o `expirada` solo la realiza un administrador mediante `reabrir_solicitud_admin(p_socio_id, p_motivo)`, con motivo obligatorio, sin poder reabrir su propia solicitud y sin poder reabrir solicitudes cuya cuenta de usuario haya sido eliminada (`user_id` nulo).
- Cada transición registra un evento atómico en `public.socios_eventos` (`creada`, `correo_confirmado`, `expirada`, `aprobada`, `rechazada`, `reabierta_usuario`, `reabierta_admin`).
- `public.materializar_reservas_vencidas()` exige usuario autenticado sin sesión de recuperación y delega en `private.expirar_reservas_vencidas()`; `public.recuperar_solicitud_expirada()` también materializa antes de evaluar la recuperación.

Notas de seguridad del flujo SQL:

- El alta en `public.socios` solo la crea el trigger sobre `auth.users` cuando el registro incluye los metadatos personales completos (como hace `/crear-cuenta`); los usuarios creados por el personal sin esos metadatos no generan solicitud y la metadata parcial falla cerrada. El usuario nunca elige `rol`, `estado` ni `expira_en`.
- No hay permisos ni políticas de `UPDATE`/`DELETE` para usuarios: no pueden cambiar DNI, rol, `user_id` ni estado.
- La disponibilidad pública de DNI ya no se expone: la migración F elimina `dni_disponible(text)` sin `CASCADE` para evitar enumeración. El registro solo valida el formato del DNI (7 u 8 dígitos) y no consulta existencia; la unicidad se resuelve al crear la solicitud con el índice único parcial `socios_dni_activo_uidx` (que reserva DNI de socios `aprobada` y reservas `pendiente` vigentes) y el trigger falla cerrado. La interfaz no debe mostrar mensajes que distingan DNI o correo existentes.
- `private.expirar_reservas_vencidas()` vive en el schema `private`, que no se expone por PostgREST, y tiene `EXECUTE` revocado para `public`, `anon`, `authenticated` y `service_role`; la invocan los triggers `security definer` propiedad de `postgres`, el job de `pg_cron`, `public.materializar_reservas_vencidas()` y `public.recuperar_solicitud_expirada()`.
- Todas las funciones `security definer` usan `set search_path = ''` y referencias calificadas por schema.
- Las decisiones de vencimiento usan `clock_timestamp()` después de adquirir `FOR UPDATE`. En la migración F, `aprobar_solicitud` y `rechazar_solicitud` retornan `public.estado_solicitud`: bajo `FOR UPDATE`, si la solicitud sigue `pendiente` pero ya venció (`expira_en` nulo o `<= v_ahora`), la actualizan a `expirada` y registran el evento `expirada` como `sistema` en la misma transacción, devolviendo `expirada` sin aprobar ni rechazar. Conservan las guardas de autoaprobación/autorechazo, correo confirmado (en la aprobación), motivo de rechazo normalizado (máximo 300 caracteres) y actualizaciones condicionadas por estado y vigencia.
- La detección de sesiones de recuperación es fail-closed en SQL y en TypeScript: `public.sesion_es_recuperacion()` considera recuperación cualquier AMR ausente, vacío, no-array o con entradas malformadas y cualquier método `recovery`; `public.rol_personal_actual()` devuelve `null` en recuperación; las políticas RLS de lectura de `socios` y `socios_eventos` exigen sesión autenticada, no recuperación y usuario propio o permiso de gestión; y `materializar_reservas_vencidas`, `recuperar_solicitud_expirada`, `aprobar_solicitud` y `rechazar_solicitud` rechazan recuperación con `42501`.
- Las funciones nuevas o recreadas por la migración F (`sesion_es_recuperacion`, `rol_personal_actual`, `materializar_reservas_vencidas`, `recuperar_solicitud_expirada`, `aprobar_solicitud`, `rechazar_solicitud`) revocan `EXECUTE` de `public`, `anon`, `authenticated` y `service_role` y solo lo otorgan a `authenticated`; las que cambian su firma/tipo de retorno se eliminan con `DROP FUNCTION` explícito sin `CASCADE` antes de recrearlas.
- `public.socios_eventos` tiene RLS de solo lectura (propia o administrador para `authenticated`, siempre con sesión normal), sin permisos de escritura para roles de la API.
- `service_role` no conserva privilegios directos sobre `public.socios`, `public.socios_eventos` ni `public.socios_eventos_id_seq`; las RPC y los helpers tampoco le otorgan `EXECUTE`. Los privilegios SQL son la barrera efectiva para ese rol, ya que en Supabase tiene `BYPASSRLS` y las políticas RLS no lo contienen.
- Los privilegios por defecto de Supabase pueden volver a otorgar permisos a `service_role` sobre objetos nuevos de `public`. Cada migración debe revocar explícitamente por objeto después de crearlo; evaluar en el futuro un endurecimiento global con `ALTER DEFAULT PRIVILEGES` queda fuera de la migración actual.
- El historial de `socios_eventos` se conserva aunque se elimine una cuenta de Auth: `socios.user_id` usa `ON DELETE SET NULL` y los eventos no dependen de una FK a `auth.users`.

El escudo original está en `imagenes/logo.jpeg` (se conserva sin cambios). La versión con fondo transparente usada por la interfaz vive en `public/brand/logo-cda.png`.

## Scripts

| Script                 | Descripción                               |
| ---------------------- | ----------------------------------------- |
| `npm run dev`          | Servidor de desarrollo de Next.js.        |
| `npm run build`        | Build de producción.                      |
| `npm run start`        | Servir el build de producción.            |
| `npm run lint`         | Ejecutar ESLint.                          |
| `npm run typecheck`    | Verificar tipos con `tsc --noEmit`.       |
| `npm test`             | Ejecutar Vitest en modo CI (una corrida). |
| `npm run test:watch`   | Ejecutar Vitest en modo watch.            |
| `npm run format`       | Formatear con Prettier.                   |
| `npm run format:check` | Verificar formato sin modificar archivos. |

## Estructura

```text
src/
  app/                  # Rutas, layouts y estilos globales (App Router)
  components/
    ui/                 # Primitivos reutilizables (Button, Input, Table, etc.)
    layout/             # Shell, encabezados y navegación
  features/             # Módulos por dominio (socios, cuotas, pagos, reportes, estadisticas, usuarios)
  lib/                  # Utilidades compartidas (auth, validation, formatting)
  test/                 # Configuración de pruebas (setup de Vitest)
  types/                # Tipos de dominio compartidos
e2e/                    # Pruebas end-to-end (Playwright, pendiente de incorporar)
```

Las carpetas de `features/` y `lib/` se irán completando con las reglas de negocio y el esquema de datos. El registro de socios vive en `src/features/auth` y la revisión administrativa en `src/features/usuarios`; las migraciones SQL en `supabase/migrations/`.

## Pruebas

Las pruebas viven junto al código que cubren (`*.test.ts` / `*.test.tsx` dentro de `src/`).

```bash
npm test
```

## Playwright (más adelante)

La configuración de referencia está en `playwright.config.example.ts` y las instrucciones de activación en `e2e/README.md`. No instalar Playwright hasta que se defina el alcance de las pruebas end-to-end.
