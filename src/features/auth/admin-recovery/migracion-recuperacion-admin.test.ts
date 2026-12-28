import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const MIGRATIONS_DIR = path.resolve(process.cwd(), "supabase", "migrations");
const MIGRATION = "20261224090000_recuperacion_admin.sql";
const ANTERIOR = "20261223120000_endurecimiento_auth_solicitudes.sql";
const POSTERIOR = "20261225090000_estado_membresia.sql";
const POSTERIOR_CUOTAS_PAGOS = "20261225100000_cuotas_pagos.sql";

function normalize(sql: string): string {
  return sql.replace(/--.*$/gm, "").replace(/\s+/g, " ").trim().toLowerCase();
}

const rawSql = readFileSync(path.join(MIGRATIONS_DIR, MIGRATION), "utf8");
const sql = normalize(rawSql);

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

const RPCS = [
  {
    name: "public.admin_recuperacion_email_es_admin",
    signature: "public.admin_recuperacion_email_es_admin(text)",
    headerParams: "public.admin_recuperacion_email_es_admin( p_email text )",
    returns: "boolean",
  },
  {
    name: "public.admin_recuperacion_solicitar",
    signature: "public.admin_recuperacion_solicitar(text, text)",
    headerParams: "public.admin_recuperacion_solicitar( p_email text, p_token_hash text )",
    returns: "jsonb",
  },
  {
    name: "public.admin_recuperacion_consultar",
    signature: "public.admin_recuperacion_consultar(text)",
    headerParams: "public.admin_recuperacion_consultar( p_token_hash text )",
    returns: "jsonb",
  },
  {
    name: "public.admin_recuperacion_consumir",
    signature: "public.admin_recuperacion_consumir(text)",
    headerParams: "public.admin_recuperacion_consumir( p_token_hash text )",
    returns: "jsonb",
  },
  {
    name: "public.admin_recuperacion_fallar",
    signature: "public.admin_recuperacion_fallar(uuid, text)",
    headerParams: "public.admin_recuperacion_fallar( p_proceso_id uuid, p_motivo text default null )",
    returns: "jsonb",
  },
  {
    name: "public.admin_recuperacion_completar",
    signature: "public.admin_recuperacion_completar(uuid)",
    headerParams: "public.admin_recuperacion_completar( p_proceso_id uuid )",
    returns: "jsonb",
  },
  {
    name: "public.admin_recuperacion_cancelar",
    signature: "public.admin_recuperacion_cancelar(uuid, text)",
    headerParams: "public.admin_recuperacion_cancelar( p_proceso_id uuid, p_motivo text default null )",
    returns: "jsonb",
  },
  {
    name: "public.admin_recuperacion_revocar_sesiones",
    signature: "public.admin_recuperacion_revocar_sesiones(uuid)",
    headerParams: "public.admin_recuperacion_revocar_sesiones( p_user_id uuid )",
    returns: "integer",
  },
] as const;

describe("migración G: orden y alcance", () => {
  it("se aplica después de la migración F y antes de las migraciones H e I", () => {
    const migrations = readdirSync(MIGRATIONS_DIR)
      .filter((name) => name.endsWith(".sql"))
      .sort();

    expect(migrations.indexOf(MIGRATION)).toBeGreaterThan(migrations.indexOf(ANTERIOR));
    expect(migrations.indexOf(MIGRATION)).toBeLessThan(migrations.indexOf(POSTERIOR));
    expect(migrations.indexOf(POSTERIOR)).toBeLessThan(migrations.indexOf(POSTERIOR_CUOTAS_PAGOS));
    // Migration J (estados_cuotas_simplificadas) is after cuotas_pagos.sql
    expect(migrations.indexOf(POSTERIOR_CUOTAS_PAGOS)).toBe(migrations.length - 2);
  });

  it("no ejecuta DDL destructivo ni modifica usuarios o datos existentes", () => {
    expect(sql).not.toMatch(/\bdrop table\b/);
    expect(sql).not.toMatch(/\bdrop schema\b/);
    expect(sql).not.toMatch(/\bdrop function\b/);
    expect(sql).not.toMatch(/\btruncate\b/);
    expect(sql).not.toMatch(/\bdelete from public\./);
    expect(sql).not.toMatch(/\bupdate public\./);
    expect(sql).not.toMatch(/\bupdate auth\.users\b/);
    expect(sql).not.toMatch(/\balter table auth\./);
    expect(sql).not.toMatch(/\bcreate policy\b/);
    expect(sql).not.toMatch(/\bdisable row level security\b/);
  });
});

describe("migración G: tabla privada de procesos", () => {
  it("crea la tabla en el schema private vinculada a auth.users y solo guarda hash", () => {
    const start = sql.indexOf(
      "create table if not exists private.recuperacion_admin_procesos (",
    );
    const end = sql.indexOf(");", start);
    const tabla = sql.slice(start, end + 2);

    expect(sql).toContain("create schema if not exists private;");
    expect(tabla).toContain("id uuid primary key default gen_random_uuid()");
    expect(tabla).toContain(
      "user_id uuid not null references auth.users (id) on delete cascade",
    );
    expect(tabla).toContain("token_hash text not null");
    expect(tabla).toContain("estado text not null default 'pendiente'");
    expect(tabla).toContain("creada_en timestamptz not null default clock_timestamp()");
    expect(tabla).toContain("expira_en timestamptz not null");
    expect(tabla).toContain("token_consumido_en timestamptz");
    expect(tabla).toContain("completada_en timestamptz");
    expect(tabla).toContain("cancelada_en timestamptz");
    expect(tabla).toContain("fallida_en timestamptz");
    expect(tabla).toContain("actualizada_en timestamptz not null default clock_timestamp()");
    expect(tabla).toContain("motivo_fallo text");
    expect(tabla).toContain("motivo_cancelacion text");

    expect(tabla).not.toMatch(/\btoken\s+text\b/);
    expect(tabla).not.toContain("token_en_claro");
    expect(tabla).not.toMatch(/\bpassword\b/);
    expect(tabla).not.toMatch(/\bemail\b/);
  });

  it("define restricciones de hash, estado, expiración y longitud de motivos", () => {
    expect(sql).toContain(
      "constraint recuperacion_admin_procesos_token_hash_unique unique (token_hash)",
    );
    expect(sql).toContain(
      "constraint recuperacion_admin_procesos_token_hash_check check ( token_hash ~ '^[0-9a-f]{64}$' )",
    );
    expect(sql).toContain(
      "constraint recuperacion_admin_procesos_estado_check check ( estado in ('pendiente', 'procesando', 'completada', 'cancelada', 'fallida', 'expirada') )",
    );
    expect(sql).toContain(
      "constraint recuperacion_admin_procesos_expira_en_check check (expira_en > creada_en)",
    );
    expect(sql).toContain(
      "constraint recuperacion_admin_procesos_motivo_fallo_check check ( motivo_fallo is null or char_length(motivo_fallo) <= 300 )",
    );
    expect(sql).toContain(
      "constraint recuperacion_admin_procesos_motivo_cancelacion_check check ( motivo_cancelacion is null or char_length(motivo_cancelacion) <= 300 )",
    );
  });

  it("garantiza un solo proceso activo por admin y mantiene expirados/fallidos bloqueando", () => {
    expect(sql).toContain(
      "create unique index if not exists recuperacion_admin_procesos_activo_uidx on private.recuperacion_admin_procesos (user_id) where estado in ('pendiente', 'procesando', 'fallida', 'expirada');",
    );
    expect(sql).toContain(
      "create index if not exists recuperacion_admin_procesos_user_creada_idx on private.recuperacion_admin_procesos (user_id, creada_en desc);",
    );
  });

  it("habilita RLS sin políticas y revoca acceso directo a todos los roles de la API", () => {
    expect(sql).toContain(
      "alter table private.recuperacion_admin_procesos enable row level security;",
    );
    expect(sql).not.toMatch(/\bcreate policy\b/);
    expect(sql).toContain(
      "revoke all on schema private from public, anon, authenticated, service_role;",
    );
    expect(sql).toContain(
      "revoke all on table private.recuperacion_admin_procesos from public, anon, authenticated, service_role;",
    );
    expect(sql).not.toMatch(/\bgrant\b[^;]*\bon (table|schema|all tables in schema)\b/);
  });
});

describe("migración G: bloqueo administrativo centralizado", () => {
  it("define acceso_administrativo_bloqueado fail-closed con cutoff de sesiones completadas", () => {
    const { header, body } = extractFunction("public.acceso_administrativo_bloqueado");

    expect(header).toContain("returns boolean");
    expect(header).toContain("language plpgsql");
    expect(header).toContain("stable");
    expect(header).toContain("security definer");
    expect(header).toContain("set search_path = ''");

    expect(body).toContain("v_user_id uuid;");
    expect(body).toContain("v_user_id := auth.uid();");
    expect(body).toContain("if v_user_id is null then return true; end if;");
    expect(body).toContain("v_iat_texto := auth.jwt() ->> 'iat';");
    expect(body).toContain(
      "if v_iat_texto is null or v_iat_texto !~ '^[0-9]+(\\.[0-9]+)?$' then return true; end if;",
    );
    expect(body).toContain("v_iat := v_iat_texto::numeric;");
    expect(body).toContain("from private.recuperacion_admin_procesos p");
    expect(body).toContain("where p.user_id = v_user_id");
    expect(body).toContain(
      "and p.estado in ('pendiente', 'procesando', 'fallida', 'expirada')",
    );
    expect(body).toContain("if exists ( select 1");
    expect(body).toContain("select max(p.completada_en) into v_ultima_completada");
    expect(body).toContain("and p.estado = 'completada'");
    expect(body).toContain("and p.completada_en is not null;");
    expect(body).toContain(
      "if v_ultima_completada is not null and v_iat < extract(epoch from v_ultima_completada)::numeric then return true; end if;",
    );
    expect(body).toContain("return false;");
    expect(body).not.toMatch(/\b(insert|update|delete)\b/);
  });

  it("recrea rol_personal_actual para anular el rol durante recuperación o bloqueo", () => {
    const { header, body } = extractFunction("public.rol_personal_actual");

    expect(header).toContain("returns text");
    expect(header).toContain("language sql");
    expect(header).toContain("stable");
    expect(header).toContain("security invoker");
    expect(header).toContain("set search_path = ''");
    expect(header).not.toContain("security definer");
    expect(body).toContain(
      "when public.sesion_es_recuperacion() or public.acceso_administrativo_bloqueado() then null",
    );
    expect(body).toContain("select auth.jwt() -> 'app_metadata' ->> 'role' as rol");
    expect(body).toContain(
      "where v.rol in ('admin_general', 'admin_socios', 'admin_contenido')",
    );
  });

  it("restringe los helpers de autorización solo a authenticated", () => {
    for (const signature of [
      "public.acceso_administrativo_bloqueado()",
      "public.rol_personal_actual()",
    ]) {
      expect(sql).toContain(
        `revoke all on function ${signature} from public, anon, authenticated, service_role;`,
      );
      expect(sql).toContain(`grant execute on function ${signature} to authenticated;`);
    }
  });
});

describe("migración G: RPC internas exclusivas de service_role", () => {
  it("declara las siete RPC como SECURITY DEFINER con search_path vacío y permisos solo para service_role", () => {
    for (const rpc of RPCS) {
      const { header } = extractFunction(rpc.name);

      expect(header).toContain(`create or replace function ${rpc.headerParams}`);
      expect(header).toContain(`returns ${rpc.returns}`);
      expect(header).toContain("language plpgsql");
      expect(header).toContain("security definer");
      expect(header).toContain("set search_path = ''");

      expect(sql).toContain(
        `revoke all on function ${rpc.signature} from public, anon, authenticated, service_role;`,
      );
      expect(sql).toContain(`grant execute on function ${rpc.signature} to service_role;`);
    }

    expect(sql.match(/\bsecurity definer\b/g)).toHaveLength(10);
    expect(sql.match(/grant execute on function/g)).toHaveLength(10);
    expect(sql).not.toMatch(/grant execute on function [^;]+ to (anon|public)\b/);
    expect(sql).not.toMatch(
      /grant execute on function public\.admin_recuperacion_[^;]+ to authenticated\b/,
    );
  });

  it("solicitar valida hash, resuelve identidad desde auth.users y no cancela procesando vigente", () => {
    const { header, body } = extractFunction("public.admin_recuperacion_solicitar");

    expect(header).toContain(
      "function public.admin_recuperacion_solicitar( p_email text, p_token_hash text )",
    );
    expect(header).not.toContain("user_id");
    expect(body).toContain(
      "if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then raise exception 'token inválido' using errcode = '22023'; end if;",
    );
    expect(body).toContain("v_email := lower(btrim(coalesce(p_email, '')));");
    expect(body).toContain("select u.id into v_user_id from auth.users u");
    expect(body).toContain("where lower(btrim(coalesce(u.email, ''))) = v_email");
    expect(body).toContain("and u.email_confirmed_at is not null");
    expect(body).toContain(
      "and u.raw_app_meta_data ->> 'role' in ( 'admin_general', 'admin_socios', 'admin_contenido' )",
    );
    expect(body).toContain("if v_user_id is null then return jsonb_build_object('resultado', 'no_encontrado'); end if;");
    expect(body).toContain("perform pg_advisory_xact_lock( hashtextextended('recuperacion_admin:' || v_user_id::text, 0) );");
    expect(body).toContain("v_ahora := clock_timestamp();");
    expect(body).toContain(
      "if exists ( select 1 from private.recuperacion_admin_procesos p where p.user_id = v_user_id and p.estado = 'procesando' and p.expira_en > v_ahora ) then return jsonb_build_object('resultado', 'en_proceso'); end if;",
    );
    expect(body).toContain("update private.recuperacion_admin_procesos p");
    expect(body).toContain("set estado = 'cancelada', cancelada_en = v_ahora, motivo_cancelacion = 'reemplazada por una nueva solicitud de recuperación', actualizada_en = v_ahora");
    expect(body).toContain(
      "where p.user_id = v_user_id and ( p.estado in ('pendiente', 'fallida', 'expirada') or (p.estado = 'procesando' and p.expira_en <= v_ahora) );",
    );
    expect(body).toContain("v_expira_en := v_ahora + interval '20 minutes';");
    expect(body).toContain("insert into private.recuperacion_admin_procesos (");
    expect(body).toContain("'pendiente', v_ahora, v_expira_en, v_ahora");
    expect(body).toContain(
      "return jsonb_build_object( 'resultado', 'creado', 'proceso_id', v_proceso_id, 'expira_en', v_expira_en );",
    );
  });

  it("consultar bloquea la fila, expira pendientes vencidas y distingue usados de expirados", () => {
    const { header, body } = extractFunction("public.admin_recuperacion_consultar");

    expect(header).not.toContain("user_id");
    expect(body).toContain(
      "where p.token_hash = p_token_hash for update;",
    );
    expect(body).toContain("if not found then return jsonb_build_object('resultado', 'invalido'); end if;");
    expect(body).toContain(
      "if v_proceso.estado = 'pendiente' and v_proceso.expira_en <= v_ahora then",
    );
    expect(body).toContain("set estado = 'expirada', actualizada_en = v_ahora");
    expect(body).toContain("where id = v_proceso.id and estado = 'pendiente';");
    expect(body).toContain(
      "if v_proceso.estado = 'pendiente' then return jsonb_build_object( 'resultado', 'valido', 'expira_en', v_proceso.expira_en ); end if;",
    );
    expect(body).toContain(
      "if v_proceso.estado in ('procesando', 'completada') then return jsonb_build_object('resultado', 'usado'); end if;",
    );
    expect(body).toContain(
      "if v_proceso.estado in ('expirada', 'fallida', 'cancelada') then return jsonb_build_object('resultado', 'expirado'); end if;",
    );
    expect(body).not.toMatch(/\bdelete from\b/);
  });

  it("consumir bloquea la fila, revalida autorización en base y pasa atómicamente a procesando", () => {
    const { header, body } = extractFunction("public.admin_recuperacion_consumir");

    expect(header).not.toContain("user_id");
    expect(body).toContain("where p.token_hash = p_token_hash for update;");
    expect(body).toContain(
      "if v_proceso.estado = 'pendiente' and v_proceso.expira_en <= v_ahora then",
    );
    expect(body).toContain("return jsonb_build_object('resultado', 'expirado');");
    expect(body).toContain(
      "if v_proceso.estado <> 'pendiente' then return jsonb_build_object('resultado', 'usado'); end if;",
    );
    expect(body).toContain("from auth.users u where u.id = v_proceso.user_id");
    expect(body).toContain("and u.email_confirmed_at is not null");
    expect(body).toContain(
      "and u.raw_app_meta_data ->> 'role' in ( 'admin_general', 'admin_socios', 'admin_contenido' )",
    );
    expect(body).toContain(
      "if not v_autorizado then update private.recuperacion_admin_procesos set estado = 'fallida', fallida_en = v_ahora, motivo_fallo = 'la cuenta ya no tiene autorización administrativa', actualizada_en = v_ahora where id = v_proceso.id and estado = 'pendiente';",
    );
    expect(body).toContain("return jsonb_build_object('resultado', 'no_autorizado');");
    expect(body).toContain(
      "update private.recuperacion_admin_procesos set estado = 'procesando', token_consumido_en = v_ahora, actualizada_en = v_ahora where id = v_proceso.id and estado = 'pendiente';",
    );
    expect(body).toContain("if not found then return jsonb_build_object('resultado', 'usado'); end if;");
    expect(body).toContain(
      "return jsonb_build_object( 'resultado', 'consumido', 'proceso_id', v_proceso.id, 'user_id', v_proceso.user_id, 'expira_en', v_proceso.expira_en );",
    );
    expect(body).not.toContain("auth.uid()");
  });

  it("fallar solo permite pendiente/procesando y conserva el bloqueo en estado fallida", () => {
    const { header, body } = extractFunction("public.admin_recuperacion_fallar");

    expect(header).toContain(
      "function public.admin_recuperacion_fallar( p_proceso_id uuid, p_motivo text default null )",
    );
    expect(body).toContain("v_motivo := nullif(btrim(coalesce(p_motivo, '')), '');");
    expect(body).toContain(
      "if v_motivo is not null and char_length(v_motivo) > 300 then raise exception 'el motivo es demasiado largo' using errcode = '22001'; end if;",
    );
    expect(body).toContain("where p.id = p_proceso_id for update;");
    expect(body).toContain(
      "if v_proceso.estado not in ('pendiente', 'procesando') then return jsonb_build_object('resultado', 'estado_invalido'); end if;",
    );
    expect(body).toContain(
      "set estado = 'fallida', fallida_en = v_ahora, motivo_fallo = v_motivo, actualizada_en = v_ahora",
    );
    expect(body).toContain(
      "where id = v_proceso.id and estado in ('pendiente', 'procesando') returning fallida_en into v_fallida_en;",
    );
    expect(body).toContain(
      "return jsonb_build_object( 'resultado', 'fallida', 'fallida_en', v_fallida_en );",
    );
  });

  it("completar solo permite procesando y sella completada_en", () => {
    const { header, body } = extractFunction("public.admin_recuperacion_completar");

    expect(header).toContain(
      "function public.admin_recuperacion_completar( p_proceso_id uuid )",
    );
    expect(body).toContain("where p.id = p_proceso_id for update;");
    expect(body).toContain(
      "if v_proceso.estado <> 'procesando' then return jsonb_build_object('resultado', 'estado_invalido'); end if;",
    );
    expect(body).toContain(
      "set estado = 'completada', completada_en = v_ahora, actualizada_en = v_ahora",
    );
    expect(body).toContain(
      "where id = v_proceso.id and estado = 'procesando' returning completada_en into v_completada_en;",
    );
    expect(body).toContain(
      "return jsonb_build_object( 'resultado', 'completado', 'completada_en', v_completada_en );",
    );
  });

  it("cancelar solo libera estados no completados y registra motivo", () => {
    const { header, body } = extractFunction("public.admin_recuperacion_cancelar");

    expect(header).toContain(
      "function public.admin_recuperacion_cancelar( p_proceso_id uuid, p_motivo text default null )",
    );
    expect(body).toContain("v_motivo := nullif(btrim(coalesce(p_motivo, '')), '');");
    expect(body).toContain(
      "if v_motivo is not null and char_length(v_motivo) > 300 then raise exception 'el motivo es demasiado largo' using errcode = '22001'; end if;",
    );
    expect(body).toContain("where p.id = p_proceso_id for update;");
    expect(body).toContain(
      "if v_proceso.estado not in ('pendiente', 'fallida', 'expirada') then return jsonb_build_object('resultado', 'estado_invalido'); end if;",
    );
    expect(body).toContain(
      "set estado = 'cancelada', cancelada_en = v_ahora, motivo_cancelacion = v_motivo, actualizada_en = v_ahora",
    );
    expect(body).toContain(
      "where id = v_proceso.id and estado in ('pendiente', 'fallida', 'expirada') returning cancelada_en into v_cancelada_en;",
    );
    expect(body).toContain(
      "return jsonb_build_object( 'resultado', 'cancelada', 'cancelada_en', v_cancelada_en );",
    );
  });

  it("revocar sesiones elimina refresh tokens antes que sesiones y devuelve la cantidad eliminada", () => {
    const { body } = extractFunction("public.admin_recuperacion_revocar_sesiones");

    expect(body).toContain(
      "if p_user_id is null then raise exception 'usuario inválido' using errcode = '22023'; end if;",
    );
    expect(body).toContain(
      "select exists ( select 1 from private.recuperacion_admin_procesos p where p.user_id = p_user_id and p.estado = 'procesando' ) into v_proceso_procesando;",
    );
    expect(body).toContain("if not v_proceso_procesando then return 0; end if;");
    const refreshIndex = body.indexOf(
      "delete from auth.refresh_tokens rt where rt.user_id::text = p_user_id::text;",
    );
    const sessionsIndex = body.indexOf(
      "delete from auth.sessions s where s.user_id::text = p_user_id::text;",
    );
    expect(refreshIndex).toBeGreaterThan(-1);
    expect(sessionsIndex).toBeGreaterThan(refreshIndex);
    expect(body).toContain("get diagnostics v_sesiones = row_count;");
    expect(body).toContain("return v_sesiones;");
  });

  it("email_es_admin verifica si el correo pertenece a una cuenta administrativa", () => {
    const { header, body } = extractFunction(
      "public.admin_recuperacion_email_es_admin",
    );

    expect(header).toContain(
      "function public.admin_recuperacion_email_es_admin( p_email text )",
    );
    expect(header).toContain("returns boolean");
    expect(header).toContain("language plpgsql");
    expect(header).toContain("stable");
    expect(header).toContain("security definer");
    expect(header).toContain("set search_path = ''");
    expect(body).toContain("if p_email is null then return false; end if;");
    expect(body).toContain("v_email := lower(btrim(coalesce(p_email, '')));");
    expect(body).toContain("if v_email = '' or char_length(v_email) > 254 then return false; end if;");
    expect(body).toContain("from auth.users u");
    expect(body).toContain("where lower(btrim(coalesce(u.email, ''))) = v_email");
    expect(body).toContain("and u.email_confirmed_at is not null");
    expect(body).toContain(
      "and u.raw_app_meta_data ->> 'role' in ( 'admin_general', 'admin_socios', 'admin_contenido' )",
    );
    expect(body).not.toMatch(/\b(insert|update|delete)\b/);
  });

  it("email_es_admin y revocar_sesiones tienen EXECUTE solo para service_role", () => {
    for (const signature of [
      "public.admin_recuperacion_email_es_admin(text)",
      "public.admin_recuperacion_revocar_sesiones(uuid)",
    ]) {
      expect(sql).toContain(
        `revoke all on function ${signature} from public, anon, authenticated, service_role;`,
      );
      expect(sql).toContain(`grant execute on function ${signature} to service_role;`);
    }
  });

  it("bloqueo administrativo valida iat positivo, no futuro y falla cerrado ante error", () => {
    const { body } = extractFunction("public.acceso_administrativo_bloqueado");

    expect(body).toContain("v_iat_texto := auth.jwt() ->> 'iat';");
    expect(body).toContain(
      "if v_iat_texto is null or v_iat_texto !~ '^[0-9]+(\\.[0-9]+)?$' then return true; end if;",
    );
    expect(body).toContain("v_iat := v_iat_texto::numeric;");
    expect(body).toContain("v_ahora := extract(epoch from now());");
    expect(body).toContain(
      "if v_iat <= 0 or v_iat > v_ahora + 300 then return true; end if;",
    );
    expect(body).toContain("exception");
    expect(body).toContain("when others then return true;");
  });

  it("trigger proteger_password_administrativo exige proceso procesando para cambio de contraseña admin", () => {
    const start = sql.indexOf(
      "create or replace function private.proteger_password_administrativo()",
    );
    expect(start).toBeGreaterThan(-1);

    const bodyOpen = sql.indexOf("as $$", start);
    const bodyClose = sql.indexOf("$$;", bodyOpen);
    expect(bodyOpen).toBeGreaterThan(-1);
    expect(bodyClose).toBeGreaterThan(-1);

    const body = sql.slice(bodyOpen + "as $$".length, bodyClose).trim();

    expect(body).toContain("old.raw_app_meta_data ->> 'role'");
    expect(body).toContain("new.raw_app_meta_data ->> 'role'");
    expect(body).toContain("new.encrypted_password is not distinct from old.encrypted_password");
    expect(body).toContain("p.estado = 'procesando'");
    expect(body).toContain("p.token_consumido_en is not null");
    expect(body).toContain("raise exception 'cambio de contraseña administrativa no autorizado'");
    expect(body).toContain("using errcode = '42501'");

    expect(sql).toContain(
      "drop trigger if exists proteger_password_administrativo on auth.users;",
    );
    expect(sql).toContain(
      "create trigger proteger_password_administrativo",
    );
    expect(sql).toContain(
      "before update of encrypted_password on auth.users",
    );
    expect(sql).toContain(
      "for each row execute function private.proteger_password_administrativo();",
    );
  });

  it("trigger function revoca acceso directo a todos los roles de la API", () => {
    expect(sql).toContain(
      "revoke all on function private.proteger_password_administrativo() from public, anon, authenticated, service_role;",
    );
    expect(sql).not.toContain(
      "grant execute on function private.proteger_password_administrativo()",
    );
  });
});
