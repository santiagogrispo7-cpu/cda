-- Migración C: programa la expiración periódica de reservas si pg_cron ya
-- está habilitado en el proyecto Supabase.
--
-- No crea ni habilita la extensión. Habilitar pg_cron es una configuración
-- externa (Dashboard > Database > Extensions). Si no está habilitado o el rol
-- de la migración no tiene permisos sobre cron, esta migración emite un aviso
-- claro y no falla; la expiración perezosa del trigger de alta sigue
-- funcionando. En ese caso, después de habilitar pg_cron, ejecutar manualmente
-- como role propietario de private.expirar_reservas_vencidas() (normalmente
-- postgres):
--
--   select cron.schedule(
--     'expirar-reservas-socios',
--     '*/5 * * * *',
--     'select private.expirar_reservas_vencidas();'
--   );
--
-- El job se ejecuta con el usuario que lo programa, por lo que ese rol debe
-- conservar USAGE sobre el schema private y EXECUTE sobre la función.
-- Si ya existe un job con el nombre 'expirar-reservas-socios', se desprograma
-- antes de volver a programarlo para evitar duplicados.

do $$
declare
  v_job_id bigint;
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin
      for v_job_id in execute
        'select jobid from cron.job where jobname = $1'
        using 'expirar-reservas-socios'
      loop
        execute 'select cron.unschedule($1)' using v_job_id;
      end loop;

      execute 'select cron.schedule($1, $2, $3)'
        using
          'expirar-reservas-socios',
          '*/5 * * * *',
          'select private.expirar_reservas_vencidas();';

      raise notice 'Job pg_cron expirar-reservas-socios programado cada 5 minutos.';
    exception
      when insufficient_privilege then
        raise notice 'pg_cron está habilitado pero el rol actual no tiene permisos para programar jobs; programar manualmente como postgres u otro rol con acceso a cron y a private.expirar_reservas_vencidas().';
    end;
  else
    raise notice 'pg_cron no está habilitado; programar el job manualmente después de habilitarlo.';
  end if;
end;
$$;
