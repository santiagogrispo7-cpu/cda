# Contenido institucional — Etapa 1

## Alcance implementado

Esta etapa incorpora la gestión de contenido institucional sin archivos, imágenes ni videos:

- Modelo persistente de publicaciones con cinco tipos: `noticia`, `evento`, `fiesta`, `novedad`
  y `publicidad` (`fiesta` es independiente de `evento`).
- Estados `borrador` y `publicado`, con vigencia opcional (`publicado_hasta`) para publicaciones
  publicadas.
- Historial de auditoría inmutable para altas, ediciones, publicaciones y despublicaciones.
- RLS y RPC autorizadas exclusivamente para `admin_general` y `admin_contenido`.
- Panel administrativo funcional en `/admin/contenido` con listado, filtros por sección/estado,
  alta, edición, guardado como borrador, publicación y despublicación con confirmación.
- Portada pública `/inicio` accesible sin iniciar sesión, con contenido real publicado y vigente.
- Redirección de inicio de sesión de `admin_contenido` hacia `/admin/contenido`.

Quedan diferidos para etapas futuras: carga y biblioteca de archivos/imágenes/videos, estado de
archivado y cualquier cambio en cuotas, pagos, membresías, beneficios o sponsors.

## Base de datos

Migración nueva, ordenada y reversible:

- `supabase/migrations/20261229120000_contenido_publicaciones.sql`
- `supabase/rollbacks/20261229120000_contenido_publicaciones.rollback.sql`

La migración no modifica migraciones históricas ni datos existentes. Fue aplicada únicamente en
PostgreSQL local para validación; no se ejecutó `supabase db push` ni se tocó Supabase remoto.

### Tipos y tablas

- Enums `public.tipo_contenido`, `public.estado_contenido` y `public.accion_contenido`.
- `public.contenido_publicaciones`: datos de la publicación (tipo, título, resumen, cuerpo,
  estado, `publicado_en`, `publicado_hasta`, `fecha_evento`, `hora_evento`, `lugar`,
  `enlace_externo`), autoría y timestamps de creación/actualización. Restricciones de longitud,
  formato de enlace (`http`/`https` solo para publicidad), campos permitidos por tipo y coherencia
  del estado de publicación.
- `public.contenido_eventos`: historial append-only con `publicacion_id`, `accion`,
  `actor_user_id`, `detalle` mínimo en JSON y `creado_en`. Un trigger impide `UPDATE`/`DELETE`
  (`42501`, «El historial de contenido es inmutable»).

### Índices

- `contenido_publicaciones_tipo_estado_publicado_idx (tipo, estado, publicado_en desc)`
- `contenido_publicaciones_publicacion_vigencia_idx (estado, publicado_en, publicado_hasta)`
- `contenido_publicaciones_tipo_fecha_evento_idx (tipo, fecha_evento, publicado_en desc)`
- `contenido_publicaciones_creado_por_idx (creado_por)`
- `contenido_publicaciones_actualizado_por_idx (actualizado_por)`
- `contenido_eventos_publicacion_idx (publicacion_id, creado_en, id)`
- `contenido_eventos_actor_idx (actor_user_id)`

### Vista pública

`public.contenido_publico` (`security_invoker = true`) expone solo columnas públicas:
`id`, `tipo`, `titulo`, `resumen`, `cuerpo`, `publicado_en`, `fecha_evento`, `hora_evento`
(texto `HH24:MI`), `lugar` y `enlace_externo`. Filtra `estado = 'publicado'`, `publicado_en <= now()`
y vigencia (`publicado_hasta is null or publicado_hasta > now()`). Nunca expone datos de
auditoría, autoría ni columnas administrativas.

### Triggers y funciones

- `private.preparar_contenido_publicacion()` (BEFORE INSERT/UPDATE): normaliza textos, limpia
  campos improcedentes según el tipo, fija actor y timestamps desde la sesión y aplica reglas de
  `publicado_en`/`publicado_hasta`.
- `private.auditar_contenido_publicacion()` (AFTER INSERT/UPDATE, `SECURITY DEFINER`): registra
  `creado`, `editado` (solo si cambian campos auditables), `publicado` y `despublicado`, con
  detalle mínimo (`tipo`, `campos`, `publicado_hasta` cuando corresponde).
- `private.proteger_contenido_eventos()` (BEFORE UPDATE/DELETE): bloquea toda modificación o
  borrado del historial.
- `private.exigir_gestion_contenido()`: valida sesión verificada, rol habilitado, sesión no de
  recuperación y ausencia de bloqueo administrativo.

### RPC de gestión

Todas son `SECURITY DEFINER` con `search_path = ''`, ejecutan la validación central y devuelven
la publicación en formato administrativo:

- `public.crear_contenido(p_datos jsonb)`: crea siempre en `borrador`, rechaza `estado` y
  `publicado_hasta`.
- `public.actualizar_contenido(p_id uuid, p_datos jsonb)`: actualiza contenido; acepta
  `publicado_hasta` solo si la publicación está publicada.
- `public.publicar_contenido(p_id uuid, p_publicado_hasta timestamptz default null)`: publica
  con finalización opcional posterior al momento actual.
- `public.despublicar_contenido(p_id uuid)`: vuelve la publicación a `borrador`.

Los errores usan códigos controlados (`42501`, `22023`, `P0002`, `P0001`) y mensajes en español
que la capa de servicio traduce sin exponer detalles internos.

### RLS y privilegios

- RLS habilitado en `contenido_publicaciones` y `contenido_eventos`; se revocan todos los
  privilegios inicialmente.
- `anon`: solo `SELECT` por columnas públicas sobre `contenido_publicaciones` y `SELECT` sobre
  la vista `contenido_publico`, limitado por la política de publicaciones publicadas y vigentes.
- `authenticated`: `SELECT` público más `SELECT`/`INSERT`/`UPDATE` en publicaciones y `SELECT`
  en el historial solo si el rol puede gestionar contenido, la sesión no es de recuperación y
  el acceso administrativo no está bloqueado. No hay `DELETE` para usuarios normales.
- `service_role` no recibe privilegios sobre estas tablas; no se usa en navegador.
- `EXECUTE` de las RPC solo está otorgado a `authenticated`, y la autorización se repite dentro
  de cada función.

## Aplicación

### Autenticación y autorización

- `src/lib/auth/require-admin.ts` incorpora `requerirGestionContenido()`, centralizado sobre
  `obtenerAccesoAdministrativo` y `puedeGestionarContenido`.
- `admin_contenido` inicia sesión y es redirigido a `/admin/contenido`; `admin_general` conserva
  su acceso. `admin_socios` mantiene el flujo hacia `/admin/solicitudes`.
- `/admin/contenido` valida el acceso en el servidor y redirige a `/admin/login` cuando
  corresponde; una sesión de recuperación o un administrador bloqueado quedan denegados.

### Tipos, validación y servicios

- `src/types/contenido.ts`: tipos de dominio, enums Zod, etiquetas y schemas de filas
  administrativas y públicas.
- `src/features/contenido/contenido-schema.ts`: validación compartida cliente/servidor con Zod
  (tipo, longitudes, fechas de calendario, hora `HH:MM`, enlaces `http`/`https`, campos por
  tipo, fecha de finalización y payloads de RPC).
- `src/features/contenido/contenido-service.ts`: capa de servicio; valida, autoriza, invoca las
  RPC y traduce errores controlados.
- `src/features/contenido/contenido-actions.ts`: server actions con revalidación de
  `/admin/contenido` e `/inicio`.
- `src/features/contenido/admin-contenido.ts`: consultas administrativas, filtros por sección y
  estado, historial y formateo del detalle de auditoría.

### Panel `/admin/contenido`

- Reemplaza la maqueta anterior por un panel funcional con el lenguaje visual existente.
- Secciones Noticias, Eventos, Fiestas, Publicidades y Novedades; `Multimedia` se muestra como
  próxima etapa, sin enlace.
- Listado con filtros de sección y estado, estados de carga/error/vacío, formulario de alta y
  edición con campos específicos por tipo, editor de texto plano seguro (sin HTML ni archivos),
  guardado como borrador, publicación y despublicación con confirmación explícita.
- Historial de cambios visible por publicación con acción, actor, fecha y detalle mínimo.

### Portada `/inicio`

- `/inicio` ya no exige sesión: las personas anónimas ven la portada institucional, el contenido
  real publicado y vigente, los sponsors existentes y accesos a `/login` y `/crear-cuenta`.
- El shell público (`PersonalShell`, header, loading y error) adapta su navegación al modo
  anónimo sin mostrar «Mi cuenta» ni cerrar sesión. Las rutas privadas (`/portal`, `/solicitud`,
  `/solicitud-pendiente`) siguen protegidas por el proxy y los guards de servidor.
- `src/features/inicio/contenido-publico.ts` lee únicamente la vista `contenido_publico`,
  valida las filas con Zod y agrupa noticias, eventos, fiestas, novedades y publicidades. Los
  eventos y fiestas se ordenan por fecha/hora ascendente; el resto, por fecha descendente.
- Sin contenido real se muestran estados vacíos honestos; si la lectura falla, se muestra un
  aviso seguro sin exponer detalles internos.
- Los cuerpos se muestran como texto plano escapado dentro de «Leer más»; los enlaces de
  publicidad solo se habilitan si son `http`/`https` y se abren con
  `rel="noopener noreferrer"`.

## Pruebas

- Unitarias/componentes (Vitest + Testing Library):
  - `src/features/contenido/contenido-schema.test.ts`
  - `src/features/contenido/contenido-service.test.ts`
  - `src/features/contenido/contenido-actions.test.ts`
  - `src/features/contenido/admin-contenido.test.ts`
  - `src/features/contenido/admin-contenido-panel.test.tsx`
  - `src/lib/auth/require-admin.test.ts`
  - `src/app/admin/contenido/page.test.tsx`
  - `src/features/inicio/contenido-publico.test.ts`
  - `src/features/inicio/secciones-institucionales.test.tsx`
  - `src/app/inicio/page.test.tsx`
  - `src/components/layout/personal-shell.test.tsx`
  - `src/components/layout/personal-states.test.tsx`
  - `src/lib/supabase/proxy.test.ts`
- PostgreSQL local real (roles, RLS, RPC, triggers, vista y auditoría):
  `supabase/tests/contenido_publicaciones_local_test.sql`.

## Verificación local y pendientes

- Aplicar la migración solo en local con el flujo acordado y ejecutar el test SQL local contra
  una base clonada; el rollback está disponible para deshacer el esquema nuevo.
- Comandos de control del proyecto: `npm run test`, `npm run typecheck`, `npm run lint`,
  `npm run format:check` y `npm run build`.
- Pendiente para etapas futuras: multimedia (imágenes/videos), biblioteca de archivos, estado de
  archivado, programación avanzada de vigencia y cualquier integración con otras áreas.
