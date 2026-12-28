import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ROLES_PERSONAL } from "@/lib/auth/roles";

const MIGRATIONS_DIR = path.resolve(process.cwd(), "supabase", "migrations");
const ROLES_MIGRATION = "20261223100000_roles_permisos_rls.sql";
const ROLES_FIX_MIGRATION = "20261223110000_privilegios_service_role.sql";
const ENDURECIMIENTO_MIGRATION = "20261223120000_endurecimiento_auth_solicitudes.sql";
const RECUPERACION_ADMIN_MIGRATION = "20261224090000_recuperacion_admin.sql";
const MEMBRESIA_MIGRATION = "20261225090000_estado_membresia.sql";
const CUOTAS_PAGOS_MIGRATION = "20261225100000_cuotas_pagos.sql";
const RESERVA_MIGRATION = "20261223090100_reserva_temporal_dni.sql";

function readMigration(name: string): string {
  return readFileSync(path.join(MIGRATIONS_DIR, name), "utf8");
}

function normalize(sql: string): string {
  return sql.replace(/--.*$/gm, "").replace(/\s+/g, " ").trim().toLowerCase();
}

function extractFunction(sql: string, name: string) {
  const start = sql.indexOf(`create or replace function ${name}(`);
  if (start === -1) {
    throw new Error(`No se encontró la función ${name}`);
  }

  const bodyOpen = sql.indexOf("as $$", start);
  const bodyClose = sql.indexOf("$$;", bodyOpen);
  if (bodyOpen === -1 || bodyClose === -1) {
    throw new Error(`No se pudo extraer el cuerpo de ${name}`);
  }

  return {
    header: sql.slice(start, bodyOpen),
    body: sql.slice(bodyOpen + "as $$".length, bodyClose).trim(),
  };
}

function extractPolicy(sql: string, name: string): string {
  const start = sql.indexOf(`create policy "${name}"`);
  if (start === -1) {
    throw new Error(`No se encontró la política ${name}`);
  }

  const end = sql.indexOf(";", start);
  return sql.slice(start, end + 1);
}

const rolesSql = normalize(readMigration(ROLES_MIGRATION));
const rolesFixSql = normalize(readMigration(ROLES_FIX_MIGRATION));
const reservaSql = normalize(readMigration(RESERVA_MIGRATION));

const HELPERS = [
  "rol_personal_actual",
  "es_admin_general",
  "es_admin_socios",
  "es_admin_contenido",
  "tiene_acceso_completo",
  "puede_gestionar_socios",
  "puede_gestionar_contenido",
  "es_admin",
] as const;

const ADMIN_RPCS = ["aprobar_solicitud", "rechazar_solicitud", "reabrir_solicitud_admin"] as const;

describe("migración D: orden y alcance", () => {
  it("se ordena después de las migraciones previas, con G después de F, H después de G e I al final", () => {
    const migrations = readdirSync(MIGRATIONS_DIR)
      .filter((name) => name.endsWith(".sql"))
      .sort();
    const rolesIndex = migrations.indexOf(ROLES_MIGRATION);
    const fixIndex = migrations.indexOf(ROLES_FIX_MIGRATION);
    const endurecimientoIndex = migrations.indexOf(ENDURECIMIENTO_MIGRATION);
    const recuperacionAdminIndex = migrations.indexOf(RECUPERACION_ADMIN_MIGRATION);
    const membresiaIndex = migrations.indexOf(MEMBRESIA_MIGRATION);
    const cuotasPagosIndex = migrations.indexOf(CUOTAS_PAGOS_MIGRATION);
    const reservaIndex = migrations.indexOf(RESERVA_MIGRATION);

    expect(rolesIndex).toBeGreaterThan(reservaIndex);
    expect(fixIndex).toBeGreaterThan(rolesIndex);
    expect(endurecimientoIndex).toBeGreaterThan(fixIndex);
    expect(recuperacionAdminIndex).toBeGreaterThan(endurecimientoIndex);
    expect(membresiaIndex).toBeGreaterThan(recuperacionAdminIndex);
    expect(cuotasPagosIndex).toBeGreaterThan(membresiaIndex);
    // Migration J (estados_cuotas_simplificadas) is after cuotas_pagos.sql
    expect(cuotasPagosIndex).toBe(migrations.length - 2);
  });

  it("solo crea o reemplaza los helpers y las tres RPC administrativas", () => {
    const functionNames = [...rolesSql.matchAll(/create or replace function public\.([a-z_]+)\(/g)]
      .map((match) => match[1])
      .sort();

    expect(functionNames).toEqual([...HELPERS, ...ADMIN_RPCS].sort());
    expect(rolesSql).not.toMatch(/\bcreate table\b/);
    expect(rolesSql).not.toMatch(/\bcreate trigger\b/);
    expect(rolesSql).not.toMatch(/\bdrop trigger\b/);
    expect(rolesSql).not.toMatch(/\bcreate type\b/);
    expect(rolesSql).not.toMatch(/\bdrop function\b/);
  });

  it("solo habilita RLS en las tablas existentes, sin alterar su estructura", () => {
    const alterTableStatements = [...rolesSql.matchAll(/alter table [^;]+;/g)].map(
      (match) => match[0],
    );

    expect(alterTableStatements).toEqual([
      "alter table public.socios enable row level security;",
      "alter table public.socios_eventos enable row level security;",
    ]);
  });
});

describe("migración D: helpers de roles y permisos", () => {
  it("solo reconoce los tres roles de personal definidos en TypeScript", () => {
    const body = extractFunction(rolesSql, "public.rol_personal_actual").body;
    const match = body.match(/where v\.rol in \(([^)]+)\)/);

    expect(match).not.toBeNull();
    const sqlRoles = (match?.[1] ?? "")
      .split(",")
      .map((rol) => rol.trim().replaceAll("'", ""))
      .sort();

    expect(sqlRoles).toEqual([...ROLES_PERSONAL].sort());
    expect(sqlRoles).not.toContain("admin");
    expect(sqlRoles).not.toContain("contadora");
    expect(sqlRoles).not.toContain("secretaria");
    expect(sqlRoles).not.toContain("socio");
  });

  it("define helpers SQL puros, estables y sin SECURITY DEFINER ni acceso a tablas", () => {
    for (const name of HELPERS) {
      const { header, body } = extractFunction(rolesSql, `public.${name}`);

      expect(header).toContain("language sql");
      expect(header).toContain("stable");
      expect(header).toContain("security invoker");
      expect(header).toContain("set search_path = ''");
      expect(header).not.toContain("security definer");
      expect(body).not.toMatch(/\bfrom\s+public\./);
      expect(body).not.toMatch(/'admin'|'contadora'|'secretaria'|'socio'/);
    }
  });

  it("deriva cada permiso de la matriz de roles acordada", () => {
    expect(extractFunction(rolesSql, "public.es_admin_general").body).toContain(
      "public.rol_personal_actual() = 'admin_general'",
    );
    expect(extractFunction(rolesSql, "public.es_admin_socios").body).toContain(
      "public.rol_personal_actual() = 'admin_socios'",
    );
    expect(extractFunction(rolesSql, "public.es_admin_contenido").body).toContain(
      "public.rol_personal_actual() = 'admin_contenido'",
    );
    expect(extractFunction(rolesSql, "public.tiene_acceso_completo").body).toBe(
      "select public.es_admin_general();",
    );
    expect(extractFunction(rolesSql, "public.puede_gestionar_socios").body).toContain(
      "public.rol_personal_actual() in ('admin_general', 'admin_socios')",
    );
    expect(extractFunction(rolesSql, "public.puede_gestionar_contenido").body).toContain(
      "public.rol_personal_actual() in ('admin_general', 'admin_contenido')",
    );
    expect(extractFunction(rolesSql, "public.es_admin").body).toBe(
      "select public.tiene_acceso_completo();",
    );
  });

  it("revoca EXECUTE de public/anon/service_role y lo otorga solo a authenticated", () => {
    for (const name of HELPERS) {
      expect(rolesSql).toContain(
        `revoke all on function public.${name}() from public, anon, authenticated, service_role;`,
      );
      expect(rolesSql).toContain(`grant execute on function public.${name}() to authenticated;`);
    }

    expect(rolesSql).not.toMatch(/grant execute on function [^;]+ to (anon|public|service_role)\b/);
  });
});

describe("migración D: transición de roles legados", () => {
  it("mapea explícitamente admin, contadora y secretaria en app_metadata", () => {
    expect(rolesSql).toContain(
      "when 'admin' then 'admin_general' when 'contadora' then 'admin_socios' when 'secretaria' then 'admin_socios'",
    );
    expect(rolesSql).toContain(
      "where raw_app_meta_data ->> 'role' in ('admin', 'contadora', 'secretaria');",
    );
    expect(rolesSql).toContain("update auth.users");
    expect(rolesSql).toContain("raw_app_meta_data = jsonb_set(");
  });

  it("no usa ni modifica public.socios.rol como autoridad", () => {
    const sqlWithoutFunctionBodies = rolesSql.replace(/\$\$[\s\S]*?\$\$/g, "$$ $$");

    expect(sqlWithoutFunctionBodies).not.toContain("update public.socios");
    expect(rolesSql).not.toMatch(/socios\.rol\b/);
    expect(rolesSql).not.toContain("rol_usuario");
  });
});

describe("migración E: corrección de privilegios de service_role", () => {
  it("revoca socios, historial y secuencia de forma idempotente sin recrear objetos", () => {
    expect(rolesFixSql).toBe(
      "revoke all on table public.socios from service_role; revoke all on table public.socios_eventos from service_role; revoke all on sequence public.socios_eventos_id_seq from service_role;",
    );
    expect(rolesFixSql).not.toMatch(/\b(update|insert|delete|create|alter|drop|grant)\b/);
  });
});

describe("migración D: RLS y grants", () => {
  it("revoca socios, historial y secuencia y deja solo SELECT a authenticated", () => {
    expect(rolesSql).toContain(
      "revoke all on table public.socios from public, anon, authenticated, service_role;",
    );
    expect(rolesSql).toContain("grant select on table public.socios to authenticated;");
    expect(rolesSql).toContain(
      "revoke all on table public.socios_eventos from public, anon, authenticated, service_role;",
    );
    expect(rolesSql).toContain("grant select on table public.socios_eventos to authenticated;");
    expect(rolesSql).toContain(
      "revoke all on sequence public.socios_eventos_id_seq from public, anon, authenticated, service_role;",
    );

    const tableGrants = [...rolesSql.matchAll(/grant ([a-z]+) on table ([a-z_.]+) to ([a-z]+);/g)];
    expect(tableGrants.map((match) => [match[1], match[2], match[3]])).toEqual([
      ["select", "public.socios", "authenticated"],
      ["select", "public.socios_eventos", "authenticated"],
    ]);
    expect(rolesSql).not.toMatch(/grant (insert|update|delete|all|truncate|references|trigger)\b/);
    expect(rolesSql).not.toMatch(/\bgrant\b[^;]*\bservice_role\b/);
    expect(rolesSql).not.toMatch(/alter default privileges/);
  });

  it("no otorga ningún privilegio a service_role y le revoca socios, historial y secuencia", () => {
    for (const sql of [rolesSql, rolesFixSql]) {
      expect(sql).not.toMatch(/\bgrant\b[^;]*\bservice_role\b/);
    }

    expect(rolesSql).toContain(
      "revoke all on table public.socios from public, anon, authenticated, service_role;",
    );
    expect(rolesSql).toContain(
      "revoke all on table public.socios_eventos from public, anon, authenticated, service_role;",
    );
    expect(rolesSql).toContain(
      "revoke all on sequence public.socios_eventos_id_seq from public, anon, authenticated, service_role;",
    );

    expect(rolesFixSql).toContain("revoke all on table public.socios from service_role;");
    expect(rolesFixSql).toContain("revoke all on table public.socios_eventos from service_role;");
    expect(rolesFixSql).toContain(
      "revoke all on sequence public.socios_eventos_id_seq from service_role;",
    );
  });

  it("reemplaza las políticas viejas basadas en es_admin()", () => {
    expect(rolesSql).toContain(
      'drop policy if exists "socios_select_propio_o_admin" on public.socios;',
    );
    expect(rolesSql).toContain(
      'drop policy if exists "socios_eventos_select_propio_o_admin" on public.socios_eventos;',
    );

    const createdPolicies = [
      ...rolesSql.matchAll(/create policy "([^"]+)" on public\.([a-z_]+) for ([a-z]+)/g),
    ];
    expect(createdPolicies.map((match) => [match[1], match[2], match[3]])).toEqual([
      ["socios_select_propio_o_gestion", "socios", "select"],
      ["socios_eventos_select_propio_o_gestion", "socios_eventos", "select"],
    ]);
  });

  it("permite a cada socio consultar solo su propia fila y sus eventos", () => {
    const sociosPolicy = extractPolicy(rolesSql, "socios_select_propio_o_gestion");
    const eventosPolicy = extractPolicy(rolesSql, "socios_eventos_select_propio_o_gestion");

    expect(sociosPolicy).toContain("on public.socios for select to authenticated");
    expect(sociosPolicy).toContain("(select auth.uid()) is not null");
    expect(sociosPolicy).toContain("user_id = (select auth.uid())");
    expect(sociosPolicy).toContain("(select public.puede_gestionar_socios())");
    expect(sociosPolicy).not.toContain("es_admin");
    expect(sociosPolicy).not.toContain("socios_eventos");

    expect(eventosPolicy).toContain("on public.socios_eventos for select to authenticated");
    expect(eventosPolicy).toContain("(select public.puede_gestionar_socios())");
    expect(eventosPolicy).toContain("from public.socios s");
    expect(eventosPolicy).toContain("s.id = socios_eventos.socio_id");
    expect(eventosPolicy).toContain("s.user_id = (select auth.uid())");
    expect(eventosPolicy).not.toContain("es_admin");
  });

  it("no usa es_admin() en las nuevas políticas y no introduce recursión", () => {
    expect(extractPolicy(rolesSql, "socios_select_propio_o_gestion")).not.toContain(
      "socios_eventos",
    );
    expect(extractFunction(rolesSql, "public.puede_gestionar_socios").body).not.toMatch(
      /\bfrom\s+public\./,
    );
  });
});

describe("migración D: RPC administrativas", () => {
  const legacyCheck =
    "if auth.uid() is null or not coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false) then";
  const newCheck = "if auth.uid() is null or public.puede_gestionar_socios() is not true then";

  it("conserva exactamente la lógica de negocio de las RPC, cambiando solo la autorización", () => {
    for (const name of ADMIN_RPCS) {
      const previous = extractFunction(reservaSql, `public.${name}`);
      const current = extractFunction(rolesSql, `public.${name}`);

      expect(previous.body).toContain(legacyCheck);
      expect(current.header).toContain("security definer");
      expect(current.header).toContain("set search_path = ''");
      expect(current.body).toBe(previous.body.replace(legacyCheck, newCheck));
      expect(current.body).not.toContain("app_metadata");
      expect(current.body).not.toContain("'admin', false");
    }

    expect(rolesSql.match(/\bsecurity definer\b/g)).toHaveLength(ADMIN_RPCS.length);
  });

  it("solo admin_general y admin_socios pueden ejecutar las RPC administrativas", () => {
    for (const name of ADMIN_RPCS) {
      const body = extractFunction(rolesSql, `public.${name}`).body;

      expect(body).toContain(
        "if auth.uid() is null or public.puede_gestionar_socios() is not true then raise exception 'no autorizado' using errcode = '42501'; end if;",
      );
      expect(body).not.toContain("puede_gestionar_contenido");
    }

    expect(extractFunction(rolesSql, "public.puede_gestionar_socios").body).not.toContain(
      "admin_contenido",
    );
  });

  it("mantiene la protección contra autoaprobación, autorechazo y autorreapertura", () => {
    expect(extractFunction(rolesSql, "public.aprobar_solicitud").body).toContain(
      "raise exception 'no podés aprobar tu propia solicitud' using errcode = '42501';",
    );
    expect(extractFunction(rolesSql, "public.rechazar_solicitud").body).toContain(
      "raise exception 'no podés rechazar tu propia solicitud' using errcode = '42501';",
    );
    expect(extractFunction(rolesSql, "public.reabrir_solicitud_admin").body).toContain(
      "raise exception 'no podés reabrir tu propia solicitud' using errcode = '42501';",
    );

    for (const name of ADMIN_RPCS) {
      expect(extractFunction(rolesSql, `public.${name}`).body).toContain(
        "and user_id is distinct from auth.uid();",
      );
    }
  });

  it("restringe EXECUTE de las RPC a authenticated", () => {
    expect(rolesSql).toContain(
      "revoke all on function public.aprobar_solicitud(uuid) from public, anon, authenticated, service_role;",
    );
    expect(rolesSql).toContain(
      "revoke all on function public.rechazar_solicitud(uuid, text) from public, anon, authenticated, service_role;",
    );
    expect(rolesSql).toContain(
      "revoke all on function public.reabrir_solicitud_admin(uuid, text) from public, anon, authenticated, service_role;",
    );
    expect(rolesSql).toContain(
      "grant execute on function public.aprobar_solicitud(uuid) to authenticated;",
    );
    expect(rolesSql).toContain(
      "grant execute on function public.rechazar_solicitud(uuid, text) to authenticated;",
    );
    expect(rolesSql).toContain(
      "grant execute on function public.reabrir_solicitud_admin(uuid, text) to authenticated;",
    );
  });
});

describe("migración D: regresión de registro, confirmación y recuperación", () => {
  it("no redefine funciones de registro, confirmación, vencimiento ni recuperación", () => {
    for (const name of [
      "public.handle_new_user",
      "public.handle_email_confirmed",
      "public.recuperar_solicitud_expirada",
      "public.dni_disponible",
      "public.set_updated_at",
      "private.expirar_reservas_vencidas",
    ]) {
      expect(rolesSql).not.toContain(`function ${name}`);
    }

    expect(reservaSql).toContain("create or replace function public.handle_new_user()");
    expect(reservaSql).toContain("create or replace function public.handle_email_confirmed()");
    expect(reservaSql).toContain(
      "create or replace function public.recuperar_solicitud_expirada()",
    );
  });
});
