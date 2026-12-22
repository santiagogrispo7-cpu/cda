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

La aplicación queda disponible en http://localhost:3000. La raíz redirige a `/login`:

- `/login` — inicio de sesión para socios (la autenticación real todavía no está conectada al formulario) y enlace al registro.
- `/crear-cuenta` — registro público de socios en dos pasos: identificación personal (DNI, nombre, apellido, fecha de nacimiento, teléfono) y creación de cuenta (correo, contraseña, confirmación y términos). La solicitud queda con estado `pendiente` y rol `socio`.
- `/auth/callback` — confirma el correo con Supabase Auth y redirige según el estado de la solicitud.
- `/solicitud-pendiente` — estado de la solicitud para usuarios autenticados que todavía no fueron aprobados (o fueron rechazados).
- `/inicio` — portal de socios; requiere sesión real y solicitud `aprobada`.
- `/admin/solicitudes` — listado de solicitudes pendientes para administradores (`app_metadata.role = 'admin'`), con acciones de aprobar y rechazar.
- `/admin/login` — acceso separado para el personal: Administrador, Contadora y Secretaría, solo con correo y contraseña y recuperación (formulario aún visual).
- `/recuperar-contrasena` — solicitud de recuperación y confirmación visual (acepta `?acceso=admin` para volver al login administrativo).
- `/restablecer-contrasena` — establecimiento de una contraseña nueva (acepta `?acceso=admin`).

### Registro de socios: configuración manual en Supabase

1. **Aplicar la migración** `supabase/migrations/20261222150000_registro_socios.sql` en el SQL Editor del proyecto (o con Supabase CLI). Crea `public.socios`, restricciones `UNIQUE` de `dni` y `user_id`, checks de formato, trigger `socios_handle_new_user` sobre `auth.users`, funciones RPC y políticas RLS.
2. **Authentication → Providers → Email**: habilitar Email y activar **Confirm email**.
3. **Authentication → URL Configuration**: configurar Site URL (`http://localhost:3000` en desarrollo) y agregar en Redirect URLs `http://localhost:3000/auth/callback`. En producción, reemplazar por el dominio real. Opcionalmente, definir `NEXT_PUBLIC_SITE_URL` con la URL pública.
4. **Designar administradores**: el rol se guarda en `app_metadata` (no modificable por el usuario). Desde el SQL Editor:
   ```sql
   update auth.users
   set raw_app_meta_data =
     coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'::jsonb
   where email = 'correo-del-admin@club.org';
   ```
   Sin `role = 'admin'`, un usuario no puede listar solicitudes ajenas ni ejecutar `aprobar_solicitud` / `rechazar_solicitud`.
5. **Formulario de login**: `/login` y `/admin/login` todavía no llaman a `signInWithPassword`; el administrador puede aprobar solicitudes desde `/admin/solicitudes` una vez conectado el login (o mediante las RPC `aprobar_solicitud` / `rechazar_solicitud` con una sesión con rol `admin`).

Notas de seguridad del flujo SQL:

- El alta en `public.socios` solo la crea el trigger sobre `auth.users` cuando el registro incluye los metadatos personales (como hace `/crear-cuenta`); los usuarios creados por el personal sin esos metadatos no generan solicitud. El usuario nunca elige `rol` ni `estado`.
- No hay permisos ni políticas de `UPDATE`/`DELETE` para usuarios: no pueden cambiar DNI, rol ni estado.
- La disponibilidad de DNI se consulta con `dni_disponible(text)` (solo devuelve boolean); las solicitudes simultáneas quedan frenadas por la restricción `UNIQUE` y el trigger falla cerrado.
- La aprobación/rechazo corre con `security definer`, verifica `app_metadata.role = 'admin'` y solo actúa sobre solicitudes `pendiente`.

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
