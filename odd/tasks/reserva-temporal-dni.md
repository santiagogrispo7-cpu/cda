# Reserva temporal de DNI para solicitudes de socios

Branch: `feature/initial-scaffold` (sin commits nuevos en esta etapa).
Delivery: cambios locales únicamente; sin ejecutar migraciones, SQL, Supabase, Docker ni commits/push.
Runner: `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`, `npm run build`.

## Specs

- S1. Migración A: agregar el valor `expirada` al enum `public.estado_solicitud` en una migración separada, sin usarlo en la misma transacción.
- S2. Migración B: esquema, columnas `expira_en` y `confirmado_en`, constraints de `expira_en` por estado, índice único parcial `socios_dni_activo_uidx`, índice de vencimiento, backfill sin pérdida de datos, tabla `public.socios_eventos`, funciones, triggers, permisos y RLS.
- S3. Reserva de DNI por 48 horas sin confirmar el correo; reserva de 14 días desde la confirmación.
- S4. Estado `expirada`; una solicitud rechazada no puede reabrirse por el usuario; las solicitudes aprobadas, rechazadas y expiradas se conservan como historial; no se implementa eliminación automática de registros de socios ni limpieza de cuentas Auth no confirmadas.
- S5. Recuperación de solicitudes expiradas por su propio usuario y reapertura de rechazadas o expiradas exclusivamente por administradores, sin modificar DNI, rol ni user_id.
- S6. Control de vencimientos con `clock_timestamp()` después de adquirir bloqueos `FOR UPDATE`; evitar aprobar después del vencimiento.
- S7. Trigger de confirmación solo en la transición `NULL → confirmado`, idempotente, sin eventos duplicados; si el correo se confirma después del vencimiento, la solicitud sigue expirada.
- S8. `user_id` nullable con `ON DELETE SET NULL` para preservar el historial; trazabilidad atómica de cada transición en `public.socios_eventos`.
- S9. Migración C para `pg_cron` únicamente de forma segura y compatible con Supabase CLI; si `pg_cron` no está habilitado, dejarlo documentado sin fallar.
- S10. Actualizaciones TypeScript necesarias: estado `expirada`, estructuras de eventos y mapeo de error de solicitud vencida. No modificar interfaces visuales salvo necesidad de compilación.
- S11. Tests unitarios y de integración ejecutables localmente sin conectarse a Supabase, y documentación actualizada.
- S12. No ejecutar migraciones ni SQL, no conectarse a Supabase, no usar Docker, no hacer commits/push, no modificar `.env`, revisar la migración actual antes de reemplazar y no duplicar objetos/triggers existentes.

## Tasks

- T1 (S1): Migración A enum `expirada` — inline — hecho: `supabase/migrations/20261223090000_estado_expirada_enum.sql`.
- T2 (S2, S3, S4, S5, S6, S7, S8): Migración B completa — inline — hecho: `supabase/migrations/20261223090100_reserva_temporal_dni.sql`.
- T3 (S9): Migración C condicional de `pg_cron` — inline — hecho: `supabase/migrations/20261223090200_pg_cron_expiracion.sql`.
- T4 (S10): TypeScript para estados/estructuras/errores — inline — hecho: `src/types/socios.ts`, `src/lib/auth/socio-actual.ts`, `src/app/auth/callback/route.ts`, `src/features/usuarios/solicitudes-actions.ts`, `src/features/auth/registro-actions.ts`.
- T5 (S11, S12): Tests locales y README — inline — hecho: 74 tests en 13 archivos; README actualizado.

## Log

- L1 (2026-12-22, pedido original): Implementar ETAPA 1 en archivos locales: Migración A (enum expirada), Migración B (esquema, columnas, constraints, índices, backfill, tabla de eventos, funciones, triggers, permisos y RLS), Migración C (pg_cron solo si es segura y compatible con Supabase CLI; si no, documentar), actualizaciones TypeScript para nuevos estados y estructuras, y tests unitarios/integración locales sin Supabase. Reglas: no ejecutar migraciones ni SQL, no conectarse a Supabase, no modificar datos reales, no usar Docker, no commits/push, no modificar `.env`, no eliminar/reemplazar archivos sin verificar dependencias, no modificar interfaces visuales salvo necesidad de compilación. Validaciones locales: typecheck, lint, format:check, test, build. Entregar archivos, resumen de migraciones, funciones/triggers, pruebas y resultados, riesgos/decisiones pendientes y confirmación expresa de no ejecución.
- L2 (2026-12-22, implementación): Se crearon las tres migraciones y tipos/tests locales. Migración B incluye bloqueo de `socios`, backfill de `confirmado_en`/`expira_en`, expiración inicial, historial base en `socios_eventos`, constraint de vigencia, índice único parcial, `user_id` nullable con `ON DELETE SET NULL`, funciones `private.expirar_reservas_vencidas`, `dni_disponible`, `handle_new_user`, `handle_email_confirmed`, `aprobar_solicitud`, `rechazar_solicitud`, `recuperar_solicitud_expirada`, `reabrir_solicitud_admin`, `set_updated_at`, trigger de confirmación y permisos/RLS. Migración C solo programa pg_cron si la extensión existe. Validaciones observadas: `npm run typecheck` OK; `npm run lint` OK; `npm run format:check` OK; `npm test` 13 archivos / 70 tests OK; `npm run build` OK. No se ejecutó SQL, no se conectó a Supabase, no se usó Docker, no se hicieron commits ni push. Limitación: la verificación real de PostgreSQL/RLS/triggers/cron requiere aplicar las migraciones en un proyecto Supabase de prueba.
- L3 (2026-12-22, revisión final pedida): Revisar las cuatro migraciones y corregir: (1) `reabrir_solicitud_admin()` rechaza solicitudes con `user_id` nulo sin modificar estado ni DNI; (2) migración C desprograma jobs homónimos antes de reprogramar, verifica permisos y no oculta errores inesperados; (3) auditoría conjunta de orden, constraints, índices, permisos/RLS, funciones `security definer`, transiciones, backfill e historial. Corregidos ambos puntos en migración B y C; README y tests estáticos actualizados. Validaciones observadas: format:check, typecheck, lint, test (13 archivos / 74 tests) y build OK. Sigue sin verificarse contra PostgreSQL/Supabase real.
