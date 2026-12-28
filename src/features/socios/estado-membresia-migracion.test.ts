import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const MIGRATIONS_DIR = path.resolve(process.cwd(), "supabase", "migrations");
const MIGRATION = "20261225090000_estado_membresia.sql";
const RECUPERACION_ADMIN_MIGRATION = "20261224090000_recuperacion_admin.sql";
const CUOTAS_PAGOS_MIGRATION = "20261225100000_cuotas_pagos.sql";

function readMigration(name: string): string {
  return readFileSync(path.join(MIGRATIONS_DIR, name), "utf8");
}

function normalize(sql: string): string {
  return sql.replace(/--.*$/gm, "").replace(/\s+/g, " ").trim().toLowerCase();
}

const rawSql = readMigration(MIGRATION);
const sql = normalize(rawSql);

function extractFunction(name: string) {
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

function extractPolicy(name: string): string {
  const start = sql.indexOf(`create policy "${name}"`);
  if (start === -1) {
    throw new Error(`No se encontró la política ${name}`);
  }

  const end = sql.indexOf(";", start);
  return sql.slice(start, end + 1);
}

describe("migración H: orden, alcance e integridad de datos", () => {
  it("se aplica después de G y antes de la migración I de cuotas y pagos", () => {
    const migrations = readdirSync(MIGRATIONS_DIR)
      .filter((name) => name.endsWith(".sql"))
      .sort();
    const recuperacionIndex = migrations.indexOf(RECUPERACION_ADMIN_MIGRATION);
    const membresiaIndex = migrations.indexOf(MIGRATION);
    const cuotasPagosIndex = migrations.indexOf(CUOTAS_PAGOS_MIGRATION);

    expect(recuperacionIndex).toBeGreaterThan(-1);
    expect(membresiaIndex).toBeGreaterThan(recuperacionIndex);
    expect(cuotasPagosIndex).toBeGreaterThan(membresiaIndex);
    // Migration J (estados_cuotas_simplificadas) is after cuotas_pagos.sql
    expect(cuotasPagosIndex).toBe(migrations.length - 2);
  });

  it("solo crea el enum, las columnas, la auditoría y las dos RPC de membresía", () => {
    const functionNames = [...sql.matchAll(/create or replace function public\.([a-z_]+)\(/g)]
      .map((match) => match[1])
      .sort();

    expect(functionNames).toEqual(["aprobar_solicitud", "cambiar_estado_membresia"]);
    expect(sql).not.toMatch(/\bcreate function\b/);
    expect(sql).not.toMatch(/\bdrop function\b/);
    expect(sql).not.toMatch(/\bcreate type public\.(?!estado_membresia\b)/);
    expect(sql).not.toMatch(/\bcreate table\b(?! public\.socios_membresia_eventos\b)/);
  });

  it("no usa CASCADE ni elimina datos, estructuras o cuentas existentes", () => {
    expect(sql).not.toMatch(/\bcascade\b/);
    expect(sql).not.toMatch(/\bdelete from\b/);
    expect(sql).not.toMatch(/\btruncate\b/);
    expect(sql).not.toMatch(/\bdrop table\b/);
    expect(sql).not.toMatch(/\bdrop type\b/);
    expect(sql).not.toMatch(/\bdrop column\b/);
    expect(sql).not.toMatch(/\bcreate trigger\b/);
    expect(sql).not.toMatch(/\bupdate auth\.users\b/);
    expect(sql).not.toMatch(/\binsert into auth\.users\b/);
  });

  it("crea el enum y las columnas nullable con la auditoría de actualización", () => {
    expect(sql).toContain(
      "create type public.estado_membresia as enum ('activa', 'inactiva', 'baja');",
    );
    expect(sql).toContain(
      "alter table public.socios add column membresia_estado public.estado_membresia, add column membresia_actualizada_en timestamptz, add column membresia_actualizada_por uuid references auth.users (id) on delete set null;",
    );
    expect(sql).toContain(
      "create index socios_membresia_estado_idx on public.socios (membresia_estado);",
    );
  });

  it("exige membresía solo para solicitudes aprobadas y coherencia de actualización", () => {
    expect(sql).toContain(
      "add constraint socios_membresia_solo_aprobada check ( membresia_estado is null or estado = 'aprobada' ),",
    );
    expect(sql).toContain(
      "add constraint socios_membresia_aprobada_completa check ( (estado = 'aprobada') = (membresia_estado is not null) ),",
    );
    expect(sql).toContain(
      "add constraint socios_membresia_actualizacion_coherente check ( ( membresia_estado is null and membresia_actualizada_en is null and membresia_actualizada_por is null ) or ( membresia_estado is not null and membresia_actualizada_en is not null ) );",
    );
  });

  it("inicializa como activa solo a las solicitudes aprobadas y registra cada evento", () => {
    const start = sql.indexOf("with aprobados as (");
    const end = sql.indexOf("alter table public.socios add constraint");
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const backfill = sql.slice(start, end);

    expect(backfill).toContain("from public.socios s where s.estado = 'aprobada'");
    expect(backfill).toContain(
      "coalesce(s.revisado_en, s.updated_at, s.created_at) as fecha_cambio",
    );
    expect(backfill).toContain(
      "update public.socios s set membresia_estado = 'activa', membresia_actualizada_en = a.fecha_cambio, membresia_actualizada_por = a.revisado_por from aprobados a where s.id = a.id returning s.id, s.membresia_actualizada_en, s.membresia_actualizada_por",
    );
    expect(backfill).toContain(
      "insert into public.socios_membresia_eventos ( socio_id, estado_anterior, estado_nuevo, actor_user_id, actor_tipo, motivo, creado_en ) select id, null, 'activa'::public.estado_membresia, membresia_actualizada_por, case when membresia_actualizada_por is null then 'sistema' else 'admin' end, 'inicialización de membresía para solicitudes aprobadas existentes', membresia_actualizada_en from actualizados;",
    );
    expect(backfill).not.toMatch(/'pendiente'|'rechazada'|'expirada'/);
  });
});

describe("migración H: auditoría, RLS y privilegios", () => {
  it("define la tabla de eventos con actor, cambio y motivo validados", () => {
    const start = sql.indexOf("create table public.socios_membresia_eventos (");
    const end = sql.indexOf("create index socios_membresia_eventos_socio_creado_idx");
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const table = sql.slice(start, end);

    expect(table).toContain("id bigint generated always as identity primary key");
    expect(table).toContain(
      "socio_id uuid not null references public.socios (id) on delete restrict",
    );
    expect(table).toContain("estado_anterior public.estado_membresia,");
    expect(table).toContain("estado_nuevo public.estado_membresia not null,");
    expect(table).toContain("actor_user_id uuid,");
    expect(table).toContain("actor_tipo text not null,");
    expect(table).toContain("motivo text,");
    expect(table).toContain("creado_en timestamptz not null default clock_timestamp(),");
    expect(table).toContain(
      "constraint socios_membresia_eventos_actor_tipo_check check ( actor_tipo in ('admin', 'sistema') ),",
    );
    expect(table).toContain(
      "constraint socios_membresia_eventos_actor_check check ( (actor_tipo = 'admin' and actor_user_id is not null) or (actor_tipo = 'sistema' and actor_user_id is null) ),",
    );
    expect(table).toContain(
      "constraint socios_membresia_eventos_cambio_check check ( estado_anterior is distinct from estado_nuevo ),",
    );
    expect(table).toContain(
      "constraint socios_membresia_eventos_motivo_largo_check check ( motivo is null or char_length(motivo) <= 300 )",
    );
    expect(sql).toContain(
      "create index socios_membresia_eventos_socio_creado_idx on public.socios_membresia_eventos (socio_id, creado_en, id);",
    );
  });

  it("habilita RLS de solo lectura para el dueño o quien gestiona socios en sesión normal", () => {
    expect(sql).toContain(
      "alter table public.socios_membresia_eventos enable row level security;",
    );
    expect(sql).toContain(
      'drop policy if exists "socios_membresia_eventos_select_propio_o_gestion" on public.socios_membresia_eventos;',
    );

    const policy = extractPolicy("socios_membresia_eventos_select_propio_o_gestion");
    expect(policy).toContain("on public.socios_membresia_eventos for select to authenticated");
    expect(policy).toContain("(select auth.uid()) is not null");
    expect(policy).toContain("and not public.sesion_es_recuperacion()");
    expect(policy).toContain("(select public.puede_gestionar_socios())");
    expect(policy).toContain("from public.socios s");
    expect(policy).toContain("s.id = socios_membresia_eventos.socio_id");
    expect(policy).toContain("s.user_id = (select auth.uid())");
    expect(sql.match(/\bcreate policy\b/g)).toHaveLength(1);
  });

  it("revoca escritura y privilegios de service_role, y deja solo SELECT a authenticated", () => {
    expect(sql).toContain(
      "revoke all on table public.socios_membresia_eventos from public, anon, authenticated, service_role;",
    );
    expect(sql).toContain(
      "grant select on table public.socios_membresia_eventos to authenticated;",
    );
    expect(sql).toContain(
      "revoke all on sequence public.socios_membresia_eventos_id_seq from public, anon, authenticated, service_role;",
    );
    expect(sql).toContain(
      "revoke all on table public.socios from public, anon, authenticated, service_role;",
    );
    expect(sql).toContain("grant select on table public.socios to authenticated;");

    const tableGrants = [...sql.matchAll(/grant ([a-z]+) on table ([a-z_.]+) to ([a-z]+);/g)];
    expect(tableGrants).toHaveLength(2);
    expect(tableGrants.every((match) => match[1] === "select")).toBe(true);
    expect(tableGrants.every((match) => match[3] === "authenticated")).toBe(true);
    expect(tableGrants.map((match) => match[2]).sort()).toEqual([
      "public.socios",
      "public.socios_membresia_eventos",
    ]);
    expect(sql).not.toMatch(/grant (insert|update|delete|all|truncate|references|trigger)\b/);
    expect(sql).not.toMatch(/\bgrant\b[^;]*\bto (anon|public|service_role)\b/);
    expect(sql).not.toMatch(/alter default privileges/);
  });
});

describe("migración H: RPC cambiar_estado_membresia", () => {
  const { header, body } = extractFunction("public.cambiar_estado_membresia");

  it("es SECURITY DEFINER con búsqueda segura y autorización de gestión", () => {
    expect(header).toContain(
      "p_socio_id uuid, p_estado public.estado_membresia, p_motivo text default null",
    );
    expect(header).toContain("returns public.estado_membresia");
    expect(header).toContain("language plpgsql");
    expect(header).toContain("security definer");
    expect(header).toContain("set search_path = ''");
    expect(body).toContain(
      "if auth.uid() is null or public.sesion_es_recuperacion() or public.puede_gestionar_socios() is not true then raise exception 'no autorizado' using errcode = '42501'; end if;",
    );
  });

  it("valida estado y motivo antes de bloquear la fila", () => {
    expect(body).toContain(
      "if p_estado is null then raise exception 'estado de membresía inválido' using errcode = '22023'; end if;",
    );
    expect(body).toContain("v_motivo := nullif(btrim(coalesce(p_motivo, '')), '');");
    expect(body).toContain(
      "if v_motivo is not null and char_length(v_motivo) > 300 then raise exception 'el motivo es demasiado largo' using errcode = '22001'; end if;",
    );
    expect(body).toContain(
      "if p_estado in ('inactiva', 'baja') and v_motivo is null then raise exception 'el motivo es obligatorio para inactivar o dar de baja una membresía' using errcode = 'p0001'; end if;",
    );
    expect(body.indexOf("p_estado is null")).toBeLessThan(body.indexOf("for update;"));
    expect(body.indexOf("p_estado in ('inactiva', 'baja')")).toBeLessThan(
      body.indexOf("for update;"),
    );
  });

  it("bloquea al socio y exige solicitud aprobada con membresía y transición distinta", () => {
    expect(body).toContain(
      "select s.estado, s.membresia_estado into v_estado_solicitud, v_estado_actual from public.socios s where s.id = p_socio_id for update;",
    );
    expect(body).toContain(
      "if not found then raise exception 'socio no encontrado' using errcode = 'p0002'; end if;",
    );
    expect(body).toContain(
      "if v_estado_solicitud <> 'aprobada' or v_estado_actual is null then raise exception 'la solicitud no está aprobada o no tiene membresía asignada' using errcode = 'p0001'; end if;",
    );
    expect(body).toContain(
      "if v_estado_actual = p_estado then raise exception 'la membresía ya se encuentra en ese estado' using errcode = 'p0001'; end if;",
    );
    expect(body).not.toMatch(/if v_estado_actual = 'activa'|if v_estado_actual = 'inactiva'|if v_estado_actual = 'baja'/);
  });

  it("actualiza la membresía y registra la auditoría atómicamente con el actor autenticado", () => {
    expect(body).toContain("v_ahora := clock_timestamp();");
    expect(body).toContain(
      "update public.socios set membresia_estado = p_estado, membresia_actualizada_en = v_ahora, membresia_actualizada_por = auth.uid() where id = p_socio_id and estado = 'aprobada' and membresia_estado = v_estado_actual;",
    );
    expect(body).toContain(
      "if not found then raise exception 'el estado de membresía cambió durante la operación' using errcode = 'p0001'; end if;",
    );
    expect(body).toContain(
      "insert into public.socios_membresia_eventos ( socio_id, estado_anterior, estado_nuevo, actor_user_id, actor_tipo, motivo, creado_en ) values ( p_socio_id, v_estado_actual, p_estado, auth.uid(), 'admin', v_motivo, v_ahora );",
    );
    expect(body).toContain("return p_estado;");
    expect(body).not.toMatch(/\b(commit|rollback)\b/);
    expect(body).not.toContain("exception when");

    expect(body.indexOf("for update;")).toBeLessThan(
      body.indexOf("v_ahora := clock_timestamp();"),
    );
    expect(body.indexOf("v_ahora := clock_timestamp();")).toBeLessThan(
      body.indexOf("update public.socios set membresia_estado = p_estado"),
    );
    expect(body.indexOf("update public.socios set membresia_estado = p_estado")).toBeLessThan(
      body.indexOf("insert into public.socios_membresia_eventos"),
    );
    expect(body.indexOf("insert into public.socios_membresia_eventos")).toBeLessThan(
      body.indexOf("return p_estado;"),
    );
  });
});

describe("migración H: aprobación de solicitud con activación atómica", () => {
  const { header, body } = extractFunction("public.aprobar_solicitud");

  it("conserva firma, retorno, búsqueda segura y autorización de la migración F", () => {
    expect(header).toContain("public.aprobar_solicitud(p_socio_id uuid)");
    expect(header).toContain("returns public.estado_solicitud");
    expect(header).toContain("language plpgsql");
    expect(header).toContain("security definer");
    expect(header).toContain("set search_path = ''");
    expect(body).toContain(
      "if auth.uid() is null or public.sesion_es_recuperacion() or public.puede_gestionar_socios() is not true then raise exception 'no autorizado' using errcode = '42501'; end if;",
    );
    expect(body).toContain(
      "select s.user_id, s.estado, s.expira_en into v_user_id, v_estado, v_expira_en from public.socios s where s.id = p_socio_id for update;",
    );
    expect(body).toContain(
      "if v_user_id = auth.uid() then raise exception 'no podés aprobar tu propia solicitud' using errcode = '42501'; end if;",
    );
    expect(body).toContain(
      "if v_estado <> 'pendiente' then raise exception 'solicitud no encontrada o ya revisada' using errcode = 'p0002'; end if;",
    );
  });

  it("expira solicitudes vencidas sin asignar membresía ni registrar eventos de membresía", () => {
    const start = body.indexOf("if v_expira_en is null or v_expira_en <= v_ahora then");
    const end = body.indexOf("return 'expirada'::public.estado_solicitud;", start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const ramaExpirada = body.slice(start, end + 1);

    expect(ramaExpirada).toContain(
      "update public.socios set estado = 'expirada' where id = p_socio_id and estado = 'pendiente' and (expira_en is null or expira_en <= v_ahora) and user_id is distinct from auth.uid();",
    );
    expect(ramaExpirada).toContain(
      "'expirada', 'pendiente', 'expirada', null, 'sistema', 'reserva vencida', v_ahora",
    );
    expect(ramaExpirada).not.toContain("membresia");
  });

  it("activa la membresía en el mismo UPDATE que aprueba y registra ambos eventos", () => {
    expect(body).toContain(
      "if not exists ( select 1 from auth.users u where u.id = v_user_id and u.email_confirmed_at is not null ) then raise exception 'el correo electrónico del socio todavía no está confirmado' using errcode = 'p0001'; end if;",
    );
    expect(body).toContain(
      "update public.socios set estado = 'aprobada', expira_en = null, motivo_rechazo = null, revisado_por = auth.uid(), revisado_en = v_ahora, membresia_estado = 'activa', membresia_actualizada_en = v_ahora, membresia_actualizada_por = auth.uid() where id = p_socio_id and estado = 'pendiente' and expira_en > v_ahora and user_id is distinct from auth.uid();",
    );
    expect(body).toContain(
      "insert into public.socios_eventos ( socio_id, tipo_evento, estado_anterior, estado_nuevo, actor_user_id, actor_tipo, motivo, creado_en ) values ( p_socio_id, 'aprobada', 'pendiente', 'aprobada', auth.uid(), 'admin', null, v_ahora );",
    );
    expect(body).toContain(
      "insert into public.socios_membresia_eventos ( socio_id, estado_anterior, estado_nuevo, actor_user_id, actor_tipo, motivo, creado_en ) values ( p_socio_id, null, 'activa', auth.uid(), 'admin', 'activación automática al aprobar la solicitud', v_ahora );",
    );
    expect(body).toContain("return 'aprobada'::public.estado_solicitud;");
    expect(body).not.toMatch(/\b(commit|rollback)\b/);
    expect(body).not.toContain("exception when");

    const updateAprobacion = body.indexOf("update public.socios set estado = 'aprobada'");
    const eventoSolicitud = body.indexOf("insert into public.socios_eventos", updateAprobacion);
    const eventoMembresia = body.indexOf(
      "insert into public.socios_membresia_eventos",
      updateAprobacion,
    );
    const retornoAprobada = body.indexOf("return 'aprobada'::public.estado_solicitud;");

    expect(body.indexOf("for update;")).toBeLessThan(body.indexOf("v_ahora := clock_timestamp();"));
    expect(body.indexOf("v_ahora := clock_timestamp();")).toBeLessThan(updateAprobacion);
    expect(updateAprobacion).toBeLessThan(eventoSolicitud);
    expect(eventoSolicitud).toBeLessThan(eventoMembresia);
    expect(eventoMembresia).toBeLessThan(retornoAprobada);
  });

  it("restringe EXECUTE de ambas RPC solo a authenticated", () => {
    const functions = [
      "public.aprobar_solicitud(uuid)",
      "public.cambiar_estado_membresia(uuid, public.estado_membresia, text)",
    ];

    for (const signature of functions) {
      expect(sql).toContain(
        `revoke all on function ${signature} from public, anon, authenticated, service_role;`,
      );
      expect(sql).toContain(`grant execute on function ${signature} to authenticated;`);
    }

    const executeGrants = [...sql.matchAll(/grant execute on function ([^;]+) to ([a-z]+);/g)];
    expect(executeGrants).toHaveLength(2);
    expect(executeGrants.every((match) => match[2] === "authenticated")).toBe(true);
    expect(sql).not.toMatch(/grant execute on function [^;]+ to (anon|public|service_role)\b/);
    expect(sql.match(/\bsecurity definer\b/g)).toHaveLength(2);
  });
});
