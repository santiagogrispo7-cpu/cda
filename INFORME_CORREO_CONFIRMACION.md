# Informe — Correos de confirmación y recuperación (Supabase local)

- **Fecha:** 28/12/2026
- **Proyecto:** Club Deportivo Alsina (`C:\cda`)
- **Rama:** `feature/initial-scaffold`
- **Alcance:** Supabase LOCAL exclusivamente. No se tocó ningún Supabase remoto, no se ejecutó `db push`, no se modificaron migraciones existentes ni datos de socios, y no se hizo commit ni push.
- **Estado:** corrección implementada y flujo de confirmación probado manualmente hasta inicio de sesión exitoso. Quedan dos verificaciones manuales pendientes (clic después de 5 minutos y recuperación de contraseña).

## 1. Resumen ejecutivo

El problema original era que los correos de confirmación «no llegaban a Gmail». La verificación mostró dos causas encadenadas:

1. **Los correos nunca salían a Gmail:** Supabase local captura todos los correos de Auth en Mailpit (`http://127.0.0.1:54324`), un buzón de pruebas local que no reenvía a casillas reales.
2. **El enlace de confirmación fallaba si se abría pasados más de 5 minutos:** aunque Supabase Auth confirmaba el correo, `/auth/callback` intentaba canjear el código PKCE y fallaba con `422 flow_state_expired`, mostrando un mensaje de error engañoso.

Se corrigió la configuración local para exigir confirmación de correo, se agregaron las URLs de callback exactas a la allowlist, y se crearon plantillas propias de confirmación y recuperación basadas en `token_hash` directo a `/auth/callback`. Con eso, el enlace ya no depende del intercambio PKCE de 5 minutos.

La prueba final con una cuenta nueva confirmó que:
- el correo llega a Mailpit con la plantilla nueva en español;
- el enlace confirma la cuenta y permite iniciar sesión;
- no se crea ninguna fila en `public.socios`;
- el cierre de sesión y un nuevo inicio de sesión con contraseña funcionan.

## 2. Cronología de pedidos y resultados

1. **«No llegaban los correos a Gmail» / verificación del envío**
   - Se verificó que el SMTP local de Supabase entrega en Mailpit (`supabase_inbucket_cda`, UI en `http://127.0.0.1:54324`).
   - Se detectó que `auth.email.enable_confirmations` estaba en `false` y se cambió a `true`.
   - Se amplió la allowlist de redirect URLs con las variantes exactas de callback para `http://localhost:3000` y `http://127.0.0.1:3000`.
   - Se reinició únicamente el stack local del proyecto `cda` y se verificó `GOTRUE_MAILER_AUTOCONFIRM=false`.

2. **Prueba con cuenta nueva y enlace abierto después de 7 minutos**
   - Registro en Auth: `15:52:21Z`.
   - Correo recibido en Mailpit con el asunto por defecto de Supabase.
   - Apertura del enlace a las `16:00:02Z` (7 min 41 s después): Auth confirmó el correo (`GET /verify 303`, `user_signedup`).
   - `/auth/callback` intentó canjear el código PKCE a las `16:00:03Z` y falló con `422 flow_state_expired` porque `flow_state` vence a los 300 segundos.
   - La app redirigió a `/login?error=confirmacion` con el mensaje «No pudimos confirmar tu correo», aunque la cuenta ya estaba confirmada en Auth.
   - Un inicio de sesión manual con contraseña funcionó a las `16:04:30Z`.

3. **Comportamiento al registrar un correo ya existente**
   - Reintentar el registro con una cuenta ya existente devuelve el mismo mensaje genérico de éxito (anti-enumeración) y no envía correo nuevo.
   - Para una cuenta existente sin confirmar se debe usar el reenvío de confirmación.

4. **Problema operativo del entorno de desarrollo**
   - `http://127.0.0.1:3000` no hidrataba React porque Next dev bloquea `/_next/hmr` desde `127.0.0.1`; el formulario caía a un envío nativo.
   - Se indicó usar `http://localhost:3000`, que hidrata correctamente y está permitido en Supabase. No se modificó `next.config.ts`.

5. **Corrección autorizada: «Sí, confirmación y recuperación»**
   - Se crearon plantillas propias con `{{ .RedirectTo }}` + `token_hash` + `type`.
   - Se configuraron en `supabase/config.jsonc` y se documentaron en `README.md`.
   - Se reinició únicamente el stack local `cda`; Auth recargó las plantillas `confirmation` y `recovery` sin errores.

6. **Prueba final con cuenta nueva**
   - Registro de cuenta nueva: `16:40:23Z` (13:40:23 hora local).
   - Mailpit recibió 1 correo con asunto personalizado **«Confirmá tu correo electrónico - Club Deportivo Alsina»**.
   - La cuenta quedó primero como no confirmada; no se creó fila en `public.socios`.
   - Confirmación desde el enlace: `16:41:44Z` (`GET /verify 200`).
   - Inicio de sesión con contraseña: `16:44:25Z` (`POST /token 200`, `grant_type=password`), cierre de sesión `16:44:26Z` y nuevo inicio de sesión `16:44:38Z`.

7. **Consulta posterior sobre correo real**
   - Se explicó que para enviar a casillas reales hay que salir del Supabase local con Mailpit: configurar Supabase alojado con SMTP propio, dominio verificado, URLs públicas, plantillas y despliegue de la app.

## 3. Causas raíz identificadas

| Causa | Explicación | Resolución |
| --- | --- | --- |
| Mailpit local | Supabase local usa un SMTP de pruebas; todo queda en `127.0.0.1:54324` y no llega a Gmail. | Es el comportamiento esperado en desarrollo. Para correo real se necesita SMTP real + Supabase alojado. |
| Vencimiento PKCE a 5 minutos | El enlace por defecto usaba `code`/PKCE. El `flow_state` vence a los 300 s; abrir el enlace más tarde confirma en Auth pero falla el callback. | Plantillas con `token_hash` directo a `/auth/callback`, procesado con `verifyOtp` y sujeto a `otp_expiry` (3600 s). |
| Confirmación desactivada inicialmente | `enable_confirmations` estaba en `false` en la configuración local. | Cambiado a `true`. |
| Correo ya registrado | El registro de un correo existente responde genéricamente y no reenvía correo, por diseño anti-enumeración. | Usar una cuenta nueva o el flujo de reenvío de confirmación. |
| Origen `127.0.0.1:3000` | Next dev no hidrata desde ese host; el formulario no se comporta como SPA. | Usar `http://localhost:3000` en desarrollo. |
| Límite de envíos | `rate_limit.email_sent` es 2 por hora en la configuración local. | Evitar reenvíos innecesarios; el límite en memoria se reinicia al reiniciar Auth. |

## 4. Cambios realizados

### `supabase/config.jsonc`
- `auth.email.enable_confirmations: true`.
- `auth.additional_redirect_urls`: 8 URLs exactas de callback para `localhost:3000` y `127.0.0.1:3000`:
  - callback base;
  - `?flujo=confirmacion`;
  - `?next=%2Frestablecer-contrasena`;
  - `?next=%2Frestablecer-contrasena%3Facceso%3Dadmin`.
- `auth.email.template.confirmation` y `auth.email.template.recovery` con asuntos en español y `content_path` apuntando a `./supabase/templates/confirmation.html` y `./supabase/templates/recovery.html`.
- Se mantuvieron `site_url: http://127.0.0.1:3000`, `otp_expiry: 3600` y el resto de la configuración existente.

### `supabase/templates/confirmation.html` (nuevo)
- Plantilla HTML en español.
- Enlace: `{{ .RedirectTo }}&amp;token_hash={{ .TokenHash }}&amp;type=signup`.
- Incluye alternativa de enlace visible para copiar y pegar y aviso de vencimiento en 60 minutos.

### `supabase/templates/recovery.html` (nuevo)
- Plantilla HTML en español.
- Enlace: `{{ .RedirectTo }}&amp;token_hash={{ .TokenHash }}&amp;type=recovery`.
- Incluye alternativa de enlace visible y aviso de vencimiento en 60 minutos.

### `README.md`
- Se actualizó la documentación para indicar que las plantillas locales ya están versionadas y configuradas en `supabase/config.jsonc`, que los enlaces `token_hash` evitan el vencimiento PKCE de 5 minutos y que en un Supabase alojado hay que replicar los enlaces manualmente.

### Archivos no modificados en esta corrección
- No se modificó el código de registro, callback, recuperación ni sesión durante la corrección final; ya soportaban `token_hash` y el flujo de cuenta personal separada de `public.socios`.
- No se modificaron migraciones ni `.env.local` / `.env.development.local`.

## 5. Evidencia y verificaciones observadas

### Infraestructura local
- Solo se detuvo e inició el proyecto Supabase local `cda` (`supabase stop --project-id cda` y `supabase start`), conservando volúmenes y datos.
- Contenedores `supabase_*_cda` quedaron levantados; Auth `healthy`.
- Variables relevantes observadas en Auth:
  - `GOTRUE_MAILER_AUTOCONFIRM=false`
  - `GOTRUE_MAILER_SUBJECTS_CONFIRMATION` y `RECOVERY` con los asuntos nuevos.
  - Plantillas servidas por Kong en las rutas configuradas.
- Logs de Auth: recarga de `confirmation` y `recovery` sin errores de parseo.

### Base de datos (consulta final)
- `auth.users`: **8** usuarios.
- Usuarios sin confirmar: **0**.
- `public.socios`: **2** socios.
- Solicitudes pendientes: **0**.
- La última cuenta creada quedó confirmada y tuvo inicio de sesión posterior; no generó fila en `public.socios`.

### Mailpit
- Total de mensajes al cierre de la verificación: **1**.
- Asunto: **«Confirmá tu correo electrónico - Club Deportivo Alsina»**.
- Fecha del mensaje: `2026-12-28T16:40:23Z`.

### Pruebas y checks
- Vitest focalizado (callback, registro, recuperación, reenvío, recovery-paths, login): **6 archivos / 119 tests pasaron**.
- `npm run typecheck`: **pasó**.
- `npm run lint`: **falló con 19 errores y 25 warnings preexistentes** en archivos auxiliares y componentes ajenos a este cambio (por ejemplo `create-accounts-flow.js`, `query_simple.js`, `admin-socios-nav.tsx`). No se corrigieron porque están fuera del alcance.

## 6. Limitaciones y pendientes

1. **Prueba manual de clic después de 5 minutos:** la cuenta nueva se confirmó a los **1 min 21 s** de creada (`16:40:23Z` → `16:41:44Z`), no después de 5 minutos. El mecanismo ya no usa PKCE y el callback con `token_hash` está cubierto por tests, pero el caso >5 min no se observó en vivo en esta última prueba. Conviene repetirlo con una cuenta nueva esperando más de 5 minutos.
2. **Recuperación de contraseña:** la plantilla `recovery.html` está cargada y el callback tiene tests, pero no se hizo todavía una prueba manual completa desde `/recuperar-contrasena` hasta `/restablecer-contrasena`.
3. **Confirmación previa al login:** el rechazo de login para una cuenta sin confirmar está cubierto por código y tests; en la última prueba manual el usuario no intentó login entre el registro y la confirmación (solo antes de crear la cuenta, donde el error fue de credenciales inexistentes).
4. **Correo real:** actualmente todo sigue yendo a Mailpit local. Para Gmail u otra casilla real se requiere configuración de Supabase alojado/SMTP real y dominio público, no solo cambios locales.

## 7. Qué se necesita para correo real (resumen)

1. Usar un proyecto Supabase alojado (o self-hosted) con las migraciones aplicadas.
2. Configurar SMTP propio en Supabase Auth (Resend, Brevo, SendGrid u otro), con dominio verificado y DNS SPF/DKIM.
3. Configurar `Site URL` y `Redirect URLs` con el dominio público `https://...`, y `NEXT_PUBLIC_SITE_URL` en la app con ese mismo origen.
4. Copiar `supabase/templates/confirmation.html` y `recovery.html` en Authentication → Email Templates del proyecto alojado.
5. Desplegar la app con sus variables públicas y de servidor; la recuperación administrativa ya usa Resend directamente desde la app.

## 8. Archivos y servicios tocados en esta tarea

- Modificados: `supabase/config.jsonc`, `README.md`.
- Nuevos: `supabase/templates/confirmation.html`, `supabase/templates/recovery.html`.
- Servicio local reiniciado: stack Supabase local proyecto `cda` únicamente.
- Sin commits ni push.
