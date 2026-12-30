import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const MIGRATIONS_DIR = path.resolve(process.cwd(), "supabase", "migrations");
const MIGRATION = "20261225110000_cuenta_personal_solicitud.sql";
const CUOTAS_PAGOS_MIGRATION = "20261225100000_cuotas_pagos.sql";

function normalize(sql: string): string {
  return sql.replace(/--.*$/gm, "").replace(/\s+/g, " ").trim().toLowerCase();
}

const sql = normalize(readFileSync(path.join(MIGRATIONS_DIR, MIGRATION), "utf8"));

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
    header: sql.slice(start, bodyOpen).trim(),
    body: sql.slice(bodyOpen + "as $$".length, bodyClose).trim(),
  };
}

describe("migración K: cuenta personal y solicitud de membresía", () => {
  it("se ordena después de cuotas y pagos", () => {
    const migrations = readdirSync(MIGRATIONS_DIR)
      .filter((name) => name.endsWith(".sql"))
      .sort();

    expect(migrations.indexOf(MIGRATION)).toBeGreaterThan(
      migrations.indexOf(CUOTAS_PAGOS_MIGRATION),
    );
  });

  it("no elimina ni modifica datos, tablas, roles ni otras funciones existentes", () => {
    expect(sql).not.toMatch(/\bcascade\b/);
    expect(sql).not.toMatch(/\bdelete from\b/);
    expect(sql).not.toMatch(/\btruncate\b/);
    expect(sql).not.toMatch(/\bdrop table\b/);
    expect(sql).not.toMatch(/\bdrop column\b/);
    expect(sql).not.toMatch(/\bcreate table\b/);
    expect(sql).not.toMatch(/\balter table\b/);
    expect(sql).not.toMatch(/\bcreate policy\b/);
    expect(sql).not.toMatch(/\bupdate public\.socios\b/);
    expect(sql).not.toMatch(/\bupdate auth\.users\b/);
    expect(sql).not.toMatch(/\binsert into auth\.users\b/);
    expect(sql).not.toMatch(/\bcreate type\b/);
    expect(sql).not.toMatch(/\bcreate role\b/);
    expect(sql).not.toContain("dni_disponible");
  });

  it("reemplaza handle_new_user por un no-op seguro y conserva sus permisos revocados", () => {
    const fn = extractFunction("public.handle_new_user");

    expect(fn.header).toContain("returns trigger");
    expect(fn.header).toContain("security definer");
    expect(fn.header).toContain("set search_path = ''");
    expect(fn.body).toBe("begin return new; end;");
    expect(fn.body).not.toContain("insert into");
    expect(sql).toContain(
      "revoke all on function public.handle_new_user() from public, anon, authenticated, service_role;",
    );
  });

  it("define solicitar_asociacion como security definer con search_path seguro y permisos mínimos", () => {
    const fn = extractFunction("public.solicitar_asociacion");

    expect(fn.header).toContain("returns uuid");
    expect(fn.header).toContain("language plpgsql");
    expect(fn.header).toContain("security definer");
    expect(fn.header).toContain("set search_path = ''");
    expect(fn.header).toContain("p_dni text");
    expect(fn.header).toContain("p_nombre text");
    expect(fn.header).toContain("p_apellido text");
    expect(fn.header).toContain("p_fecha_nacimiento date");
    expect(fn.header).toContain("p_telefono text");
    expect(fn.header).not.toContain("p_rol");
    expect(fn.header).not.toContain("p_estado");
    expect(fn.header).not.toContain("p_membresia");

    expect(sql).toContain(
      "revoke all on function public.solicitar_asociacion(text, text, text, date, text) from public, anon, authenticated, service_role;",
    );
    expect(sql).toContain(
      "grant execute on function public.solicitar_asociacion(text, text, text, date, text) to authenticated;",
    );
  });

  it("exige sesión normal autenticada, correo confirmado y cuenta existente en auth.users", () => {
    const fn = extractFunction("public.solicitar_asociacion");

    expect(fn.body).toContain("v_user_id uuid := auth.uid();");
    expect(fn.body).toContain("if v_user_id is null or public.sesion_es_recuperacion() then");
    expect(fn.body).toContain("from auth.users u where u.id = v_user_id;");
    expect(fn.body).toContain("if v_confirmado_en is null then");
    expect(fn.body).toContain("confirmar tu correo electrónico");
    expect(fn.body).toContain("perform private.expirar_reservas_vencidas();");
  });

  it("impide duplicados por cuenta y por DNI activo con mensajes seguros diferenciados", () => {
    const fn = extractFunction("public.solicitar_asociacion");

    expect(fn.body).toContain("where s.user_id = v_user_id");
    expect(fn.body).toContain("ya tenés una solicitud de socio registrada");
    expect(fn.body).toContain("where s.dni = v_dni and s.estado in ('pendiente', 'aprobada')");
    expect(fn.body).toContain("el dni ya está registrado en una solicitud o socio activo");
    expect(fn.body).toContain("get stacked diagnostics v_constraint = constraint_name;");
    expect(fn.body).toContain("v_constraint = 'socios_user_id_key'");
    expect(fn.body).toContain("v_constraint = 'socios_dni_activo_uidx'");
  });

  it("fija valores sensibles en el servidor y registra los eventos en la misma transacción", () => {
    const fn = extractFunction("public.solicitar_asociacion");

    expect(fn.body).toContain("insert into public.socios (");
    expect(fn.body).toContain("v_user_id, v_dni, v_nombre, v_apellido, p_fecha_nacimiento, v_telefono, v_email, 'socio', 'pendiente', v_confirmado_en, v_ahora + interval '14 days'");
    expect(fn.body).toContain("insert into public.socios_eventos (");
    expect(fn.body).toContain("'creada'");
    expect(fn.body).toContain("'correo_confirmado'");
    expect(fn.body).toContain("return v_socio_id;");
  });
});
