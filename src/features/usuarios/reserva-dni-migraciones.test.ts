import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const MIGRATIONS_DIR = path.resolve(process.cwd(), "supabase", "migrations");
const BASE_MIGRATION = "20261222150000_registro_socios.sql";
const ENUM_MIGRATION = "20261223090000_estado_expirada_enum.sql";
const SCHEMA_MIGRATION = "20261223090100_reserva_temporal_dni.sql";
const CRON_MIGRATION = "20261223090200_pg_cron_expiracion.sql";

function readMigration(name: string): string {
  return readFileSync(path.join(MIGRATIONS_DIR, name), "utf8");
}

function stripComments(sql: string): string {
  return sql.replace(/--.*$/gm, "");
}

function normalize(sql: string): string {
  return stripComments(sql).replace(/\s+/g, " ").trim().toLowerCase();
}

const baseSql = normalize(readMigration(BASE_MIGRATION));
const enumSql = normalize(readMigration(ENUM_MIGRATION));
const schemaSql = normalize(readMigration(SCHEMA_MIGRATION));
const cronSql = normalize(readMigration(CRON_MIGRATION));

describe("orden de migraciones", () => {
  it("aplica la base, luego el enum, luego la reserva y finalmente pg_cron", () => {
    const migrations = readdirSync(MIGRATIONS_DIR)
      .filter((name) => name.endsWith(".sql"))
      .sort();
    const baseIndex = migrations.indexOf(BASE_MIGRATION);
    const enumIndex = migrations.indexOf(ENUM_MIGRATION);
    const schemaIndex = migrations.indexOf(SCHEMA_MIGRATION);
    const cronIndex = migrations.indexOf(CRON_MIGRATION);

    expect(baseIndex).toBeGreaterThanOrEqual(0);
    expect(enumIndex).toBeGreaterThan(baseIndex);
    expect(schemaIndex).toBeGreaterThan(enumIndex);
    expect(cronIndex).toBeGreaterThan(schemaIndex);
  });
});

describe("migración base: registro de socios", () => {
  it("define los objetos base que la migración B reemplaza o endurece", () => {
    expect(baseSql).toContain(
      "create type public.estado_solicitud as enum ('pendiente', 'aprobada', 'rechazada');",
    );
    expect(baseSql).toContain("create trigger socios_handle_new_user");
    expect(baseSql).toContain("create trigger socios_set_updated_at");
    expect(baseSql).toContain("alter table public.socios enable row level security;");
    expect(baseSql).toContain(
      'create policy "socios_select_propio_o_admin" on public.socios for select to authenticated',
    );
  });
});

describe("migración A: enum expirada", () => {
  it("agrega el valor expirada de forma idempotente y sin usarlo en la misma migración", () => {
    expect(enumSql).toMatch(
      /alter type public\.estado_solicitud add value if not exists 'expirada';/,
    );
    expect(enumSql.match(/'expirada'/g)).toHaveLength(1);
  });
});

describe("migración B: reserva temporal de DNI", () => {
  it("no usa now() para decisiones de vigencia", () => {
    expect(schemaSql).not.toMatch(/\bnow\s*\(/);
    expect(schemaSql).toContain("clock_timestamp()");
    expect(schemaSql).toContain("statement_timestamp()");
  });

  it("reemplaza el UNIQUE global de DNI por el índice único parcial de activos", () => {
    expect(schemaSql).toContain(
      "create unique index socios_dni_activo_uidx on public.socios (dni) where estado in ('pendiente', 'aprobada');",
    );
    expect(schemaSql).toContain("alter table public.socios drop constraint socios_dni_key;");
    expect(schemaSql).toContain(
      "create index socios_pendiente_expira_idx on public.socios (expira_en) where estado = 'pendiente';",
    );
  });

  it("define expira_en obligatoria para pendiente/expirada y nula para aprobada/rechazada", () => {
    expect(schemaSql).toContain("constraint socios_expira_en_por_estado check");
    expect(schemaSql).toContain(
      "(estado in ('pendiente', 'expirada') and expira_en is not null) or (estado in ('aprobada', 'rechazada') and expira_en is null)",
    );
  });

  it("preserva historial con user_id nullable y FK ON DELETE SET NULL", () => {
    expect(schemaSql).toContain("alter column user_id drop not null;");
    expect(schemaSql).toContain(
      "foreign key (user_id) references auth.users (id) on delete set null;",
    );
    expect(schemaSql).toContain("alter table public.socios drop constraint socios_user_id_fkey;");
  });

  it("crea socios_eventos con permisos explícitos y RLS de solo lectura", () => {
    expect(schemaSql).toContain("create table if not exists public.socios_eventos");
    expect(schemaSql).toContain(
      "revoke all on table public.socios_eventos from public, anon, authenticated, service_role;",
    );
    expect(schemaSql).toContain("grant select on table public.socios_eventos to authenticated;");
    expect(schemaSql).toContain("alter table public.socios_eventos enable row level security;");
    expect(schemaSql).toContain(
      'create policy "socios_eventos_select_propio_o_admin" on public.socios_eventos for select to authenticated',
    );
  });

  it("registra todos los tipos de evento y actores permitidos", () => {
    for (const tipo of [
      "creada",
      "correo_confirmado",
      "expirada",
      "aprobada",
      "rechazada",
      "reabierta_usuario",
      "reabierta_admin",
    ]) {
      expect(schemaSql).toContain(`'${tipo}'`);
    }
    expect(schemaSql).toContain("actor_tipo in ('usuario', 'admin', 'sistema')");
  });

  it("protege la expiración en un schema privado y sin ejecución para roles de la API", () => {
    expect(schemaSql).toContain("create schema if not exists private;");
    expect(schemaSql).toContain(
      "revoke all on schema private from public, anon, authenticated, service_role;",
    );
    expect(schemaSql).toContain(
      "revoke all on function private.expirar_reservas_vencidas() from public, anon, authenticated, service_role;",
    );
  });

  it("define las funciones Security Definer con search_path vacío", () => {
    const expected = [
      "create or replace function private.expirar_reservas_vencidas() returns integer language plpgsql security definer set search_path = '' as $$",
      "create or replace function public.dni_disponible(p_dni text) returns boolean language sql stable security definer set search_path = '' as $$",
      "create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$",
      "create or replace function public.handle_email_confirmed() returns trigger language plpgsql security definer set search_path = '' as $$",
      "create or replace function public.aprobar_solicitud(p_socio_id uuid) returns void language plpgsql security definer set search_path = '' as $$",
      "create or replace function public.rechazar_solicitud(p_socio_id uuid, p_motivo text default null) returns void language plpgsql security definer set search_path = '' as $$",
      "create or replace function public.recuperar_solicitud_expirada() returns void language plpgsql security definer set search_path = '' as $$",
      "create or replace function public.reabrir_solicitud_admin(p_socio_id uuid, p_motivo text) returns void language plpgsql security definer set search_path = '' as $$",
    ];

    for (const signature of expected) {
      expect(schemaSql).toContain(signature);
    }
  });

  it("restringe la ejecución de las RPC y revoca permisos de servicio/anon según corresponda", () => {
    expect(schemaSql).toContain(
      "grant execute on function public.dni_disponible(text) to anon, authenticated;",
    );
    expect(schemaSql).toContain(
      "grant execute on function public.aprobar_solicitud(uuid) to authenticated;",
    );
    expect(schemaSql).toContain(
      "grant execute on function public.rechazar_solicitud(uuid, text) to authenticated;",
    );
    expect(schemaSql).toContain(
      "grant execute on function public.recuperar_solicitud_expirada() to authenticated;",
    );
    expect(schemaSql).toContain(
      "grant execute on function public.reabrir_solicitud_admin(uuid, text) to authenticated;",
    );
    expect(schemaSql).toContain(
      "revoke all on function public.handle_new_user() from public, anon, authenticated, service_role;",
    );
    expect(schemaSql).toContain(
      "revoke all on function public.handle_email_confirmed() from public, anon, authenticated, service_role;",
    );
  });

  it("dispara la confirmación solo en la transición NULL a confirmado y es idempotente", () => {
    expect(schemaSql).toContain(
      "create trigger socios_handle_email_confirmed after update of email_confirmed_at on auth.users for each row when (old.email_confirmed_at is null and new.email_confirmed_at is not null) execute function public.handle_email_confirmed();",
    );
    expect(schemaSql).toContain("if v_socio.confirmado_en is not null then");
    expect(schemaSql).not.toContain("create trigger socios_handle_new_user");
  });

  it("registra expirada antes que correo_confirmado cuando la confirmación llega vencida", () => {
    const functionStart = schemaSql.indexOf(
      "create or replace function public.handle_email_confirmed()",
    );
    const functionEnd = schemaSql.indexOf(
      "revoke all on function public.handle_email_confirmed()",
      functionStart,
    );
    const expiredUpdate = schemaSql.indexOf(
      "update public.socios set confirmado_en = new.email_confirmed_at, estado = 'expirada' where id = v_socio.id;",
      functionStart,
    );
    const expiredEvent = schemaSql.indexOf(
      "values ( v_socio.id, 'expirada', 'pendiente', 'expirada', null, 'sistema', 'confirmación posterior al vencimiento', v_ahora );",
      expiredUpdate,
    );
    const confirmedEvent = schemaSql.indexOf(
      "values ( v_socio.id, 'correo_confirmado', 'expirada', 'expirada', new.id, 'usuario', null, v_ahora );",
      expiredUpdate,
    );

    expect(functionStart).toBeGreaterThan(-1);
    expect(functionEnd).toBeGreaterThan(functionStart);
    expect(expiredUpdate).toBeGreaterThan(functionStart);
    expect(expiredEvent).toBeGreaterThan(expiredUpdate);
    expect(confirmedEvent).toBeGreaterThan(expiredEvent);
    expect(schemaSql.slice(expiredUpdate, functionEnd)).not.toContain(
      "'correo_confirmado', 'pendiente', 'pendiente'",
    );
  });

  it("impide aprobar una solicitud vencida después de obtener el bloqueo", () => {
    expect(schemaSql).toContain("if v_expira_en is null or v_expira_en <= v_ahora then");
    expect(schemaSql).toContain("and expira_en > v_ahora");
    expect(schemaSql).toContain("and user_id is distinct from auth.uid();");
  });

  it("impide reabrir solicitudes por el usuario y separa la reapertura administrativa", () => {
    expect(schemaSql).toContain("create or replace function public.recuperar_solicitud_expirada()");
    expect(schemaSql).toContain("if v_socio.estado <> 'expirada' then");
    expect(schemaSql).toContain("where s.user_id = auth.uid()");
    expect(schemaSql).toContain(
      "create or replace function public.reabrir_solicitud_admin(p_socio_id uuid, p_motivo text)",
    );
    expect(schemaSql).toContain("if v_estado not in ('rechazada', 'expirada') then");
    expect(schemaSql).toContain(
      "raise exception 'no podés reabrir tu propia solicitud' using errcode = '42501';",
    );
  });

  it("rechaza la reapertura administrativa de solicitudes sin cuenta de usuario asociada", () => {
    const adminReopenStart = schemaSql.indexOf(
      "create or replace function public.reabrir_solicitud_admin",
    );
    const nullUserGuard = schemaSql.indexOf("if v_user_id is null then", adminReopenStart);
    const pendingUpdate = schemaSql.indexOf("estado = 'pendiente',", adminReopenStart);

    expect(adminReopenStart).toBeGreaterThan(-1);
    expect(nullUserGuard).toBeGreaterThan(adminReopenStart);
    expect(pendingUpdate).toBeGreaterThan(nullUserGuard);
    expect(schemaSql).toContain(
      "raise exception 'la solicitud no tiene una cuenta de usuario asociada' using errcode = 'p0001';",
    );
  });

  it("libera reservas vencidas y captura conflictos de DNI en recuperación y reapertura", () => {
    expect(schemaSql).toContain("perform private.expirar_reservas_vencidas();");
    expect(schemaSql).toContain("when unique_violation then");
    expect(schemaSql).toContain("'el dni ya no está disponible para recuperar la solicitud'");
    expect(schemaSql).toContain("'el dni ya no está disponible para reabrir la solicitud'");
  });
});

describe("migración C: pg_cron condicional", () => {
  it("solo programa el job si pg_cron está habilitado y reemplaza cualquier job homónimo", () => {
    expect(cronSql).toContain(
      "if exists (select 1 from pg_extension where extname = 'pg_cron') then",
    );
    expect(cronSql).toContain(
      "for v_job_id in execute 'select jobid from cron.job where jobname = $1' using 'expirar-reservas-socios' loop",
    );
    expect(cronSql).toContain("execute 'select cron.unschedule($1)' using v_job_id;");
    expect(cronSql).toContain(
      "execute 'select cron.schedule($1, $2, $3)' using 'expirar-reservas-socios', '*/5 * * * *', 'select private.expirar_reservas_vencidas();';",
    );
  });

  it("avisa por falta de permisos o extensión ausente sin ocultar errores inesperados", () => {
    expect(cronSql).toContain("exception when insufficient_privilege then");
    expect(cronSql).toContain("pg_cron está habilitado pero el rol actual no tiene permisos");
    expect(cronSql).toContain("pg_cron no está habilitado");
    expect(cronSql).not.toContain("when others");
  });
});
