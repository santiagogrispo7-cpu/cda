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

La aplicación queda disponible en http://localhost:3000. La raíz redirige a `/login`:

- `/login` — inicio de sesión para socios (la autenticación real todavía no está conectada al formulario) y enlace al registro.
- `/crear-cuenta` — registro público de socios en dos pasos: identificación personal (DNI, nombre, apellido, fecha de nacimiento, teléfono) y creación de cuenta (correo, contraseña, confirmación y términos). La solicitud queda con estado `pendiente` y rol `socio`.
- `/auth/callback` — confirma el correo con Supabase Auth y redirige según el estado de la solicitud.
- `/solicitud-pendiente` — estado de la solicitud para usuarios autenticados que todavía no fueron aprobados (o fueron rechazados). La interfaz todavía no muestra un mensaje específico para el estado `expirada`; se incorporará en la etapa de UI.
- `/inicio` — portal de socios; requiere sesión real y solicitud `aprobada`.
- `/admin/solicitudes` — listado de solicitudes pendientes para administradores (`app_metadata.role = 'admin'`), con acciones de aprobar y rechazar.
- `/admin/login` — acceso separado para el personal: Administrador, Contadora y Secretaría, solo con correo y contraseña y recuperación (formulario aún visual).
- `/recuperar-contrasena` — solicitud de recuperación y confirmación visual (acepta `?acceso=admin` para volver al login administrativo).
- `/restablecer-contrasena` — establecimiento de una contraseña nueva (acepta `?acceso=admin`).

### Registro de socios: configuración manual en Supabase

Orden de migraciones (aplicar en este orden; no fusionar la A con la B):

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
   Verificar con `select jobid, jobname, schedule, command, active, username from cron.job;`. Sin `pg_cron`, la expiración perezosa del trigger de alta sigue liberando reservas vencidas.

Luego de aplicar las migraciones:

1. **Authentication → Providers → Email**: habilitar Email y activar **Confirm email**.
2. **Authentication → URL Configuration**: configurar Site URL (`http://localhost:3000` en desarrollo) y agregar en Redirect URLs `http://localhost:3000/auth/callback`. En producción, reemplazar por el dominio real. Opcionalmente, definir `NEXT_PUBLIC_SITE_URL` con la URL pública.
3. **Designar administradores**: el rol se guarda en `app_metadata` (no modificable por el usuario). Desde el SQL Editor:
   ```sql
   update auth.users
   set raw_app_meta_data =
     coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'::jsonb
   where email = 'correo-del-admin@club.org';
   ```
   Sin `role = 'admin'`, un usuario no puede listar solicitudes ajenas ni ejecutar `aprobar_solicitud` / `rechazar_solicitud`.
4. **Formulario de login**: `/login` y `/admin/login` todavía no llaman a `signInWithPassword`; el administrador puede aprobar solicitudes desde `/admin/solicitudes` una vez conectado el login (o mediante las RPC `aprobar_solicitud` / `rechazar_solicitud` con una sesión con rol `admin`).

Estados y reglas de vigencia:

- `pendiente`: reserva el DNI. Sin correo confirmado vence a las 48 horas; confirmado, vence a los 14 días desde la confirmación.
- `aprobada`: socio aprobado; el DNI queda reservado de forma permanente.
- `rechazada`: el DNI se libera de inmediato; la fila se conserva como historial.
- `expirada`: la reserva venció y el DNI se libera; la fila se conserva como historial. La confirmación tardía del correo no reactiva la solicitud; el usuario puede recuperarla con `recuperar_solicitud_expirada()` si el DNI sigue libre y el correo está confirmado.
- La reapertura de solicitudes `rechazada` o `expirada` solo la realiza un administrador mediante `reabrir_solicitud_admin(p_socio_id, p_motivo)`, con motivo obligatorio, sin poder reabrir su propia solicitud y sin poder reabrir solicitudes cuya cuenta de usuario haya sido eliminada (`user_id` nulo).
- Cada transición registra un evento atómico en `public.socios_eventos` (`creada`, `correo_confirmado`, `expirada`, `aprobada`, `rechazada`, `reabierta_usuario`, `reabierta_admin`).

Notas de seguridad del flujo SQL:

- El alta en `public.socios` solo la crea el trigger sobre `auth.users` cuando el registro incluye los metadatos personales completos (como hace `/crear-cuenta`); los usuarios creados por el personal sin esos metadatos no generan solicitud y la metadata parcial falla cerrada. El usuario nunca elige `rol`, `estado` ni `expira_en`.
- No hay permisos ni políticas de `UPDATE`/`DELETE` para usuarios: no pueden cambiar DNI, rol, `user_id` ni estado.
- La disponibilidad de DNI se consulta con `dni_disponible(text)` (solo devuelve boolean) y considera ocupados los DNI de socios `aprobada` o reservas `pendiente` vigentes. Las solicitudes simultáneas quedan frenadas por el índice único parcial `socios_dni_activo_uidx` y el trigger falla cerrado.
- `private.expirar_reservas_vencidas()` vive en el schema `private`, que no se expone por PostgREST, y tiene `EXECUTE` revocado para `public`, `anon`, `authenticated` y `service_role`; la invocan los triggers `security definer` propiedad de `postgres` y el job de `pg_cron`.
- Todas las funciones `security definer` usan `set search_path = ''` y referencias calificadas por schema.
- Las decisiones de vencimiento usan `clock_timestamp()` después de adquirir `FOR UPDATE`; `aprobar_solicitud` rechaza una solicitud vencida aunque la transacción haya comenzado antes.
- `public.socios_eventos` tiene RLS de solo lectura (propia o administrador para `authenticated`), sin permisos de escritura para roles de la API.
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
