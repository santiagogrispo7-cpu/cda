import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const MIGRATIONS_DIR = path.resolve(process.cwd(), "supabase", "migrations");
const ENDURECIMIENTO_MIGRATION = "20261223120000_endurecimiento_auth_solicitudes.sql";
const RECUPERACION_ADMIN_MIGRATION = "20261224090000_recuperacion_admin.sql";
const MEMBRESIA_MIGRATION = "20261225090000_estado_membresia.sql";
const CUOTAS_PAGOS_MIGRATION = "20261225100000_cuotas_pagos.sql";
const PRIVILEGIOS_MIGRATION = "20261223110000_privilegios_service_role.sql";
const RESERVA_MIGRATION = "20261223090100_reserva_temporal_dni.sql";

function readMigration(name: string): string {
  return readFileSync(path.join(MIGRATIONS_DIR, name), "utf8");
}

function normalize(sql: string): string {
  return sql.replace(/--.*$/gm, "").replace(/\s+/g, " ").trim().toLowerCase();
}

const rawSql = readMigration(ENDURECIMIENTO_MIGRATION);
const sql = normalize(rawSql);
const reservaSql = normalize(readMigration(RESERVA_MIGRATION));

function extractFunction(name: string) {
  const starts = [
    `create or replace function ${name}(`,
    `create function ${name}(`,
  ];
  const start = starts
    .map((candidate) => sql.indexOf(candidate))
    .filter((index) => index !== -1)
    .sort((a, b) => a - b)[0];

  if (start === undefined) {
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

function extractPolicy(name: string): string {
  const start = sql.indexOf(`create policy "${name}"`);
  if (start === -1) {
    throw new Error(`No se encontró la política ${name}`);
  }

  const end = sql.indexOf(";", start);
  return sql.slice(start, end + 1);
}

const FUNCIONES_PROTEGIDAS = [
  "public.sesion_es_recuperacion()",
  "public.rol_personal_actual()",
  "public.materializar_reservas_vencidas()",
  "public.recuperar_solicitud_expirada()",
  "public.aprobar_solicitud(uuid)",
  "public.rechazar_solicitud(uuid, text)",
] as const;

describe("migración F: orden, alcance e idempotencia", () => {
  it("se aplica después de E y antes de las migraciones G, H e I", () => {
    const migrations = readdirSync(MIGRATIONS_DIR)
      .filter((name) => name.endsWith(".sql"))
      .sort();
    const privilegiosIndex = migrations.indexOf(PRIVILEGIOS_MIGRATION);
    const endurecimientoIndex = migrations.indexOf(ENDURECIMIENTO_MIGRATION);
    const recuperacionAdminIndex = migrations.indexOf(RECUPERACION_ADMIN_MIGRATION);
    const membresiaIndex = migrations.indexOf(MEMBRESIA_MIGRATION);
    const cuotasPagosIndex = migrations.indexOf(CUOTAS_PAGOS_MIGRATION);

    expect(privilegiosIndex).toBeGreaterThan(-1);
    expect(endurecimientoIndex).toBeGreaterThan(privilegiosIndex);
    expect(recuperacionAdminIndex).toBeGreaterThan(endurecimientoIndex);
    expect(membresiaIndex).toBeGreaterThan(recuperacionAdminIndex);
    expect(cuotasPagosIndex).toBeGreaterThan(membresiaIndex);
    // Migration J (estados_cuotas_simplificadas) is after cuotas_pagos.sql
    expect(cuotasPagosIndex).toBe(migrations.length - 2);
  });

  it("no usa CASCADE ni elimina datos o estructuras existentes", () => {
    expect(sql).not.toMatch(/\bcascade\b/);
    expect(sql).not.toMatch(/\bdelete from\b/);
    expect(sql).not.toMatch(/\btruncate\b/);
    expect(sql).not.toMatch(/\bdrop table\b/);
    expect(sql).not.toMatch(/\bcreate table\b/);
    expect(sql).not.toMatch(/\balter table\b/);
    expect(sql).not.toMatch(/\b(create|drop|alter) (unique )?index\b/);
    expect(sql).not.toContain("update public.socios set dni");
  });

  it("es idempotente, elimina dni_disponible sin recrearlo y cambia el retorno de aprobar/rechazar con DROP explícito", () => {
    expect(sql).toContain("drop function if exists public.dni_disponible(text);");
    expect(sql.match(/public\.dni_disponible/g)).toHaveLength(1);
    expect(sql).not.toMatch(/create (or replace )?function public\.dni_disponible/);

    expect(sql).toContain("drop function if exists public.aprobar_solicitud(uuid);");
    expect(sql).toContain("drop function if exists public.rechazar_solicitud(uuid, text);");
    expect(sql.indexOf("drop function if exists public.aprobar_solicitud(uuid);")).toBeLessThan(
      sql.indexOf("create function public.aprobar_solicitud("),
    );
    expect(
      sql.indexOf("drop function if exists public.rechazar_solicitud(uuid, text);"),
    ).toBeLessThan(sql.indexOf("create function public.rechazar_solicitud("));
    expect(sql).not.toContain("create or replace function public.aprobar_solicitud");
    expect(sql).not.toContain("create or replace function public.rechazar_solicitud");

    expect(sql).toContain(
      'drop policy if exists "socios_select_propio_o_gestion" on public.socios;',
    );
    expect(sql).toContain(
      'drop policy if exists "socios_eventos_select_propio_o_gestion" on public.socios_eventos;',
    );

    for (const helper of [
      "public.sesion_es_recuperacion",
      "public.rol_personal_actual",
      "public.materializar_reservas_vencidas",
      "public.recuperar_solicitud_expirada",
    ]) {
      expect(sql).toContain(`create or replace function ${helper}(`);
    }
  });
});

describe("migración F: detección de recuperación y permisos", () => {
  it("detecta AMR de recuperación de forma estricta y fail-closed", () => {
    const { header, body } = extractFunction("public.sesion_es_recuperacion");

    expect(header).toContain("returns boolean");
    expect(header).toContain("language plpgsql");
    expect(header).toContain("stable");
    expect(header).toContain("security invoker");
    expect(header).toContain("set search_path = ''");
    expect(header).not.toContain("security definer");

    expect(body).toContain("v_amr := auth.jwt() -> 'amr';");
    expect(body).toContain("if v_amr is null then return true;");
    expect(body).toContain("v_tipo := jsonb_typeof(v_amr);");
    expect(body).toContain("if v_tipo is distinct from 'array' then return true;");
    expect(body).toContain("if jsonb_array_length(v_amr) = 0 then return true;");
    expect(body).toContain("for v_entrada in select value from jsonb_array_elements(v_amr) loop");
    expect(body).toContain("if v_tipo = 'string' then");
    expect(body).toContain("elsif v_tipo = 'object' then");
    expect(body).toContain(
      "if jsonb_typeof(v_entrada -> 'method') is distinct from 'string' then return true;",
    );
    expect(body).toContain("v_metodo := lower(btrim(v_entrada #>> '{}'));");
    expect(body).toContain("v_metodo := lower(btrim(v_entrada ->> 'method'));");
    expect(body).toContain("else return true;");
    expect(body).toContain("if v_metodo is null or v_metodo = '' then return true;");
    expect(body).toContain("if v_metodo = 'recovery' then return true;");
    expect(body).toContain("return false;");
  });

  it("anula el rol de personal durante una sesión de recuperación", () => {
    const { header, body } = extractFunction("public.rol_personal_actual");

    expect(header).toContain("returns text");
    expect(header).toContain("language sql");
    expect(header).toContain("stable");
    expect(header).toContain("security invoker");
    expect(header).toContain("set search_path = ''");
    expect(header).not.toContain("security definer");
    expect(body).toContain("when public.sesion_es_recuperacion() then null");
    expect(body).toContain("auth.jwt() -> 'app_metadata' ->> 'role'");
    expect(body).toContain("'admin_general', 'admin_socios', 'admin_contenido'");
    expect(body).not.toMatch(/'admin'|'contadora'|'secretaria'|'socio'/);
  });

  it("bloquea las políticas RLS de socios y eventos durante sesiones de recuperación", () => {
    const sociosPolicy = extractPolicy("socios_select_propio_o_gestion");
    const eventosPolicy = extractPolicy("socios_eventos_select_propio_o_gestion");

    expect(sociosPolicy).toContain(
      'create policy "socios_select_propio_o_gestion" on public.socios for select to authenticated using (',
    );
    expect(sociosPolicy).toContain("(select auth.uid()) is not null");
    expect(sociosPolicy).toContain("and not public.sesion_es_recuperacion()");
    expect(sociosPolicy).toContain("user_id = (select auth.uid())");
    expect(sociosPolicy).toContain("(select public.puede_gestionar_socios())");

    expect(eventosPolicy).toContain(
      'create policy "socios_eventos_select_propio_o_gestion" on public.socios_eventos for select to authenticated using (',
    );
    expect(eventosPolicy).toContain("(select auth.uid()) is not null");
    expect(eventosPolicy).toContain("and not public.sesion_es_recuperacion()");
    expect(eventosPolicy).toContain("(select public.puede_gestionar_socios())");
    expect(eventosPolicy).toContain("from public.socios s");
    expect(eventosPolicy).toContain("s.id = socios_eventos.socio_id");
    expect(eventosPolicy).toContain("s.user_id = (select auth.uid())");
  });

  it("restringe EXECUTE de todas las funciones nuevas o recreadas solo a authenticated", () => {
    for (const signature of FUNCIONES_PROTEGIDAS) {
      expect(sql).toContain(
        `revoke all on function ${signature} from public, anon, authenticated, service_role;`,
      );
      expect(sql).toContain(`grant execute on function ${signature} to authenticated;`);
    }

    const grants = [...sql.matchAll(/grant ([a-z]+) on function ([^;]+) to ([a-z, ]+);/g)];
    expect(grants).toHaveLength(FUNCIONES_PROTEGIDAS.length);
    expect(grants.every((match) => match[1] === "execute")).toBe(true);
    expect(grants.every((match) => match[3] === "authenticated")).toBe(true);
    expect(sql).not.toMatch(/grant execute on function [^;]+ to (anon|public|service_role)\b/);
    expect(sql.match(/\bsecurity definer\b/g)).toHaveLength(4);
  });
});

describe("migración F: materialización perezosa y recuperación", () => {
  it("expone la materialización solo a usuarios autenticados sin sesión de recuperación", () => {
    const { header, body } = extractFunction("public.materializar_reservas_vencidas");

    expect(header).toContain("returns void");
    expect(header).toContain("language plpgsql");
    expect(header).toContain("security definer");
    expect(header).toContain("set search_path = ''");
    expect(body).toContain(
      "if auth.uid() is null or public.sesion_es_recuperacion() then raise exception 'no autorizado' using errcode = '42501'; end if;",
    );
    expect(body).toContain("perform private.expirar_reservas_vencidas();");
  });

  it("conserva la recuperación de solicitudes expiradas y bloquea sesiones de recuperación", () => {
    const { header, body } = extractFunction("public.recuperar_solicitud_expirada");

    expect(header).toContain("returns void");
    expect(header).toContain("language plpgsql");
    expect(header).toContain("security definer");
    expect(header).toContain("set search_path = ''");
    expect(body).toContain(
      "if auth.uid() is null or public.sesion_es_recuperacion() then raise exception 'no autorizado' using errcode = '42501'; end if;",
    );
    expect(body).toContain("perform private.expirar_reservas_vencidas();");
    expect(body).toContain(
      "from public.socios s where s.user_id = auth.uid() for update;",
    );
    expect(body).toContain(
      "if v_socio.estado <> 'expirada' then raise exception 'solicitud no encontrada o no recuperable'",
    );
    expect(body).toContain("u.email_confirmed_at is not null");
    expect(body).toContain(
      "update public.socios set estado = 'pendiente', expira_en = v_ahora + interval '14 days' where id = v_socio.id and user_id = auth.uid() and estado = 'expirada';",
    );
    expect(body).toContain(
      "when unique_violation then raise exception 'el dni ya no está disponible para recuperar la solicitud'",
    );
    expect(body).toContain(
      "'reabierta_usuario', 'expirada', 'pendiente', auth.uid(), 'usuario', null, v_ahora",
    );
  });
});

describe("migración F: RPC de aprobación y rechazo", () => {
  it.each([
    ["public.aprobar_solicitud", "aprobar"],
    ["public.rechazar_solicitud", "rechazar"],
  ])("%s devuelve public.estado_solicitud y aplica las guardas de autorización", (name, accion) => {
    const { header, body } = extractFunction(name);

    expect(header).toContain("returns public.estado_solicitud");
    expect(header).toContain("language plpgsql");
    expect(header).toContain("security definer");
    expect(header).toContain("set search_path = ''");
    expect(body).toContain(
      "if auth.uid() is null or public.sesion_es_recuperacion() or public.puede_gestionar_socios() is not true then raise exception 'no autorizado' using errcode = '42501'; end if;",
    );
    expect(body).toContain(
      `if v_user_id = auth.uid() then raise exception 'no podés ${accion === "aprobar" ? "aprobar" : "rechazar"} tu propia solicitud' using errcode = '42501'; end if;`,
    );
    expect(body).toContain(
      "select s.user_id, s.estado, s.expira_en into v_user_id, v_estado, v_expira_en from public.socios s where s.id = p_socio_id for update;",
    );
    expect(body.indexOf("for update;")).toBeLessThan(
      body.indexOf("v_ahora := clock_timestamp();"),
    );
    expect(body).toContain(
      "if v_estado <> 'pendiente' then raise exception 'solicitud no encontrada o ya revisada' using errcode = 'p0002'; end if;",
    );
  });

  it.each(["public.aprobar_solicitud", "public.rechazar_solicitud"])(
    "%s expira atómicamente una solicitud pendiente vencida y devuelve expirada",
    (name) => {
      const { body } = extractFunction(name);
      const expiradaStart = body.indexOf(
        "if v_expira_en is null or v_expira_en <= v_ahora then",
      );
      const expiradaReturn = body.indexOf(
        "return 'expirada'::public.estado_solicitud;",
        expiradaStart,
      );
      const ramaExpirada = body.slice(expiradaStart, expiradaReturn + 1);

      expect(expiradaStart).toBeGreaterThan(-1);
      expect(expiradaReturn).toBeGreaterThan(expiradaStart);
      expect(ramaExpirada).toContain(
        "update public.socios set estado = 'expirada' where id = p_socio_id and estado = 'pendiente' and (expira_en is null or expira_en <= v_ahora) and user_id is distinct from auth.uid();",
      );
      expect(ramaExpirada).toContain(
        "'expirada', 'pendiente', 'expirada', null, 'sistema', 'reserva vencida', v_ahora",
      );
      expect(ramaExpirada).not.toContain("expira_en = null");
    },
  );

  it("aprueba conservando la verificación de correo y el historial", () => {
    const { body } = extractFunction("public.aprobar_solicitud");

    expect(body).toContain(
      "if not exists ( select 1 from auth.users u where u.id = v_user_id and u.email_confirmed_at is not null ) then raise exception 'el correo electrónico del socio todavía no está confirmado' using errcode = 'p0001'; end if;",
    );
    expect(body).toContain(
      "update public.socios set estado = 'aprobada', expira_en = null, motivo_rechazo = null, revisado_por = auth.uid(), revisado_en = v_ahora where id = p_socio_id and estado = 'pendiente' and expira_en > v_ahora and user_id is distinct from auth.uid();",
    );
    expect(body).toContain(
      "'aprobada', 'pendiente', 'aprobada', auth.uid(), 'admin', null, v_ahora",
    );
    expect(body).toContain("return 'aprobada'::public.estado_solicitud;");
  });

  it("rechaza conservando el motivo normalizado, su longitud máxima y el historial", () => {
    const { body } = extractFunction("public.rechazar_solicitud");

    expect(body).toContain(
      "v_motivo := nullif(btrim(coalesce(p_motivo, '')), '');",
    );
    expect(body).toContain(
      "if v_motivo is not null and char_length(v_motivo) > 300 then raise exception 'el motivo es demasiado largo' using errcode = '22001'; end if;",
    );
    expect(body).toContain(
      "update public.socios set estado = 'rechazada', expira_en = null, motivo_rechazo = v_motivo, revisado_por = auth.uid(), revisado_en = v_ahora where id = p_socio_id and estado = 'pendiente' and expira_en > v_ahora and user_id is distinct from auth.uid();",
    );
    expect(body).toContain(
      "'rechazada', 'pendiente', 'rechazada', auth.uid(), 'admin', v_motivo, v_ahora",
    );
    expect(body).toContain("return 'rechazada'::public.estado_solicitud;");
  });

  it("conserva la compatibilidad con las restricciones de la migración B", () => {
    expect(reservaSql).toContain(
      "add constraint socios_expira_en_por_estado check ( (estado in ('pendiente', 'expirada') and expira_en is not null) or (estado in ('aprobada', 'rechazada') and expira_en is null) );",
    );
    expect(reservaSql).toMatch(/tipo_evento in \([^)]*'expirada'[^)]*\)/);
    expect(reservaSql).toContain("actor_tipo in ('usuario', 'admin', 'sistema')");
    expect(reservaSql).toContain(
      "create unique index socios_dni_activo_uidx on public.socios (dni) where estado in ('pendiente', 'aprobada');",
    );
  });
});
