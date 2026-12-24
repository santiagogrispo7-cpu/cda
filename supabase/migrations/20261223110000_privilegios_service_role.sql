-- Migración E: corrige los privilegios de service_role cuando la migración D
-- ya fue aplicada con el REVOKE incompleto sobre public.socios y sin revocar
-- la secuencia de public.socios_eventos. Es idempotente y no modifica datos,
-- funciones, políticas, roles ni grants de authenticated.

revoke all on table public.socios
  from service_role;

revoke all on table public.socios_eventos
  from service_role;

revoke all on sequence public.socios_eventos_id_seq
  from service_role;
