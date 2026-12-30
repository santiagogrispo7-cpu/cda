import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const MIGRATIONS_DIR = path.resolve(process.cwd(), "supabase", "migrations");
const MIGRATION = "20261228120000_sesion_recuperacion_autorizada.sql";
const ANTERIOR = "20261227120000_estados_cuotas_simplificadas.sql";

function normalize(sql: string): string {
  return sql.replace(/--.*$/gm, "").replace(/\s+/g, " ").trim().toLowerCase();
}

const rawSql = readFileSync(path.join(MIGRATIONS_DIR, MIGRATION), "utf8");
const sql = normalize(rawSql);

function extractFunction(name: string) {
  const starts = [`create or replace function ${name}(`, `create function ${name}(`];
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

function extractTable(name: string) {
  const start = sql.indexOf(`create table if not exists ${name} (`);
  if (start === -1) {
    throw new Error(`No se encontró la tabla ${name}`);
  }
  const end = sql.indexOf(");", start);
  if (end === -1) {
    throw new Error(`No se pudo extraer la tabla ${name}`);
  }
  return sql.slice(start, end + 2);
}

const CAST_SESSION_ID_FAIL_CLOSED =
  "begin v_session_id := v_session_id_texto::uuid; exception when others then return false; end;";

describe("migración L: orden y alcance", () => {
  it("se aplica después de las migraciones existentes", () => {
    const migrations = readdirSync(MIGRATIONS_DIR)
      .filter((name) => name.endsWith(".sql"))
      .sort();

    const indiceMigracion = migrations.indexOf(MIGRATION);
    expect(indiceMigracion).toBeGreaterThan(migrations.indexOf(ANTERIOR));
    expect(migrations.slice(indiceMigracion + 1).every((name) => name > MIGRATION)).toBe(true);
  });

  it("no elimina datos ni modifica tablas, políticas o funciones existentes de forma destructiva", () => {
    expect(sql).not.toMatch(/\bdrop table\b/);
    expect(sql).not.toMatch(/\bdrop schema\b/);
    expect(sql).not.toMatch(/\bdrop function\b/);
    expect(sql).not.toMatch(/\btruncate\b/);
    expect(sql).not.toMatch(/\bdelete from private\.sesiones_recuperacion\b/);
    expect(sql).not.toMatch(/\bdelete from public\./);
    expect(sql).not.toMatch(/\bupdate public\./);
    expect(sql).not.toMatch(/\bupdate auth\./);
    expect(sql).not.toMatch(/\balter table auth\./);
    expect(sql).not.toMatch(/\bcreate policy\b/);
    expect(sql).not.toMatch(/\bdisable row level security\b/);
    expect(sql).not.toMatch(/\binsert into auth\./);
  });
});

describe("migración L: registro privado de sesiones de recuperación", () => {
  it("crea la tabla en private vinculada a la sesión y usuario exactos de Auth con revocación retenida", () => {
    const tabla = extractTable("private.sesiones_recuperacion");

    expect(sql).toContain("create schema if not exists private;");
    expect(tabla).toContain(
      "session_id uuid primary key references auth.sessions (id) on delete cascade",
    );
    expect(tabla).toContain("user_id uuid not null references auth.users (id) on delete cascade");
    expect(tabla).toContain("creada_en timestamptz not null default clock_timestamp()");
    expect(tabla).toContain("expira_en timestamptz not null");
    expect(tabla).toContain("revocada_en timestamptz,");
    expect(tabla).toContain(
      "constraint sesiones_recuperacion_expira_en_check check (expira_en > creada_en)",
    );
    expect(tabla).not.toMatch(/\bpassword\b/);
    expect(tabla).not.toMatch(/\bemail\b/);
  });

  it("indexa la búsqueda por usuario y expiración", () => {
    expect(sql).toContain(
      "create index if not exists sesiones_recuperacion_user_expira_idx on private.sesiones_recuperacion (user_id, expira_en);",
    );
  });

  it("habilita RLS sin políticas y revoca todo privilegio directo a los roles de la API", () => {
    expect(sql).toContain("alter table private.sesiones_recuperacion enable row level security;");
    expect(sql).not.toMatch(/\bcreate policy\b/);
    expect(sql).toContain(
      "revoke all on schema private from public, anon, authenticated, service_role;",
    );
    expect(sql).toContain(
      "revoke all on table private.sesiones_recuperacion from public, anon, authenticated, service_role;",
    );
    expect(sql).not.toMatch(/\bgrant\b[^;]*\bon (table|schema|all tables in schema)\b/);
  });
});

describe("migración L: predicados de lectura para la app", () => {
  it("define sesion_recuperacion_autorizada reconociendo solo autorizaciones vigentes y no revocadas", () => {
    const fn = extractFunction("public.sesion_recuperacion_autorizada");

    expect(fn.header).toContain("returns boolean");
    expect(fn.header).toContain("language plpgsql");
    expect(fn.header).toContain("stable");
    expect(fn.header).toContain("security definer");
    expect(fn.header).toContain("set search_path = ''");

    expect(fn.body).toContain("v_amr := auth.jwt() -> 'amr';");
    expect(fn.body).toContain("if v_amr is null then return false; end if;");
    expect(fn.body).toContain("if v_tipo is distinct from 'array' then return false; end if;");
    expect(fn.body).toContain("if jsonb_array_length(v_amr) = 0 then return false; end if;");
    expect(fn.body).toContain("v_tiene_recovery := true;");
    expect(fn.body).toContain("if v_tiene_recovery then return true; end if;");
    expect(fn.body).toContain("v_user_id := auth.uid();");
    expect(fn.body).toContain("v_session_id_texto := auth.jwt() ->> 'session_id';");
    expect(fn.body).toContain("if v_user_id is null then return false; end if;");
    expect(fn.body).toContain("if v_session_id_texto is null then return false; end if;");
    expect(fn.body).toContain(CAST_SESSION_ID_FAIL_CLOSED);
    expect(fn.body).toContain(
      "return exists ( select 1 from private.sesiones_recuperacion r where r.session_id = v_session_id and r.user_id = v_user_id and r.revocada_en is null and r.expira_en > clock_timestamp() );",
    );

    const queryStart = fn.body.indexOf("return exists (");
    expect(queryStart).toBeGreaterThan(-1);
    expect(fn.body.slice(queryStart)).not.toContain("exception");
  });

  it("restringe la ejecución de sesion_recuperacion_autorizada solo a authenticated", () => {
    expect(sql).toContain(
      "revoke all on function public.sesion_recuperacion_autorizada() from public, anon, authenticated, service_role;",
    );
    expect(sql).toContain(
      "grant execute on function public.sesion_recuperacion_autorizada() to authenticated;",
    );
    expect(sql).not.toMatch(
      /grant execute on function public\.sesion_recuperacion_autorizada\(\) to (anon|service_role|public)/,
    );
  });

  it("define sesion_recuperacion_registrada reconociendo cualquier fila exacta aunque esté vencida o revocada", () => {
    const fn = extractFunction("public.sesion_recuperacion_registrada");

    expect(fn.header).toContain("returns boolean");
    expect(fn.header).toContain("language plpgsql");
    expect(fn.header).toContain("stable");
    expect(fn.header).toContain("security definer");
    expect(fn.header).toContain("set search_path = ''");

    expect(fn.body).toContain("v_user_id := auth.uid();");
    expect(fn.body).toContain("v_session_id_texto := auth.jwt() ->> 'session_id';");
    expect(fn.body).toContain("if v_user_id is null then return false; end if;");
    expect(fn.body).toContain("if v_session_id_texto is null then return false; end if;");
    expect(fn.body).toContain(CAST_SESSION_ID_FAIL_CLOSED);
    expect(fn.body).toContain(
      "return exists ( select 1 from private.sesiones_recuperacion r where r.session_id = v_session_id and r.user_id = v_user_id );",
    );
    expect(fn.body).not.toContain("r.revocada_en");
    expect(fn.body).not.toContain("r.expira_en");

    const queryStart = fn.body.indexOf("return exists (");
    expect(queryStart).toBeGreaterThan(-1);
    expect(fn.body.slice(queryStart)).not.toContain("exception");
  });

  it("restringe la ejecución de sesion_recuperacion_registrada solo a authenticated", () => {
    expect(sql).toContain(
      "revoke all on function public.sesion_recuperacion_registrada() from public, anon, authenticated, service_role;",
    );
    expect(sql).toContain(
      "grant execute on function public.sesion_recuperacion_registrada() to authenticated;",
    );
    expect(sql).not.toMatch(
      /grant execute on function public\.sesion_recuperacion_registrada\(\) to (anon|service_role|public)/,
    );
  });
});

describe("migración L: RLS y RPC existentes reconocen la autorización", () => {
  it("redefine sesion_es_recuperacion restringiendo cualquier sesión registrada aunque haya vencido o se haya revocado", () => {
    const fn = extractFunction("public.sesion_es_recuperacion");

    expect(fn.header).toContain("returns boolean");
    expect(fn.header).toContain("language plpgsql");
    expect(fn.header).toContain("stable");
    expect(fn.header).toContain("security definer");
    expect(fn.header).toContain("set search_path = ''");

    expect(fn.body).toContain("v_amr := auth.jwt() -> 'amr';");
    expect(fn.body).toContain("if v_amr is null then return true; end if;");
    expect(fn.body).toContain("if v_tipo is distinct from 'array' then return true; end if;");
    expect(fn.body).toContain("if jsonb_array_length(v_amr) = 0 then return true; end if;");
    expect(fn.body).toContain("if v_metodo is null or v_metodo = '' then return true; end if;");
    expect(fn.body).toContain("v_tiene_recovery := true;");
    expect(fn.body).toContain("if v_tiene_recovery then return true; end if;");
    expect(fn.body).toContain("v_user_id := auth.uid();");
    expect(fn.body).toContain("v_session_id_texto := auth.jwt() ->> 'session_id';");
    expect(fn.body).toContain(CAST_SESSION_ID_FAIL_CLOSED);
    expect(fn.body).toContain(
      "return exists ( select 1 from private.sesiones_recuperacion r where r.session_id = v_session_id and r.user_id = v_user_id );",
    );
    expect(fn.body).not.toContain("r.revocada_en");
    expect(fn.body).not.toContain("r.expira_en");
    expect(fn.body).toContain("exception when others then return true; end;");
  });

  it("mantiene la firma pública y ejecución solo para authenticated", () => {
    expect(sql).toContain(
      "revoke all on function public.sesion_es_recuperacion() from public, anon, authenticated, service_role;",
    );
    expect(sql).toContain(
      "grant execute on function public.sesion_es_recuperacion() to authenticated;",
    );
    expect(sql).not.toMatch(
      /grant execute on function public\.sesion_es_recuperacion\(\) to (anon|service_role|public)/,
    );
  });
});

describe("migración L: RPC de escritura exclusivas de service_role", () => {
  it("define recuperacion_registrar_sesion validando usuario, sesión y vigencia corta sin borrar filas", () => {
    const fn = extractFunction("public.recuperacion_registrar_sesion");

    expect(fn.header).toContain(
      "public.recuperacion_registrar_sesion( p_user_id uuid, p_session_id uuid ) returns timestamptz",
    );
    expect(fn.header).toContain("language plpgsql");
    expect(fn.header).toContain("security definer");
    expect(fn.header).toContain("set search_path = ''");

    expect(fn.body).toContain("if p_user_id is null or p_session_id is null then");
    expect(fn.body).toContain("using errcode = '22023'");
    expect(fn.body).toContain("from auth.sessions s");
    expect(fn.body).toContain("where s.id = p_session_id");
    expect(fn.body).toContain("and s.user_id = p_user_id");
    expect(fn.body).toContain("using errcode = 'p0002'");
    expect(fn.body).toContain("v_expira_en := v_ahora + interval '15 minutes';");
    expect(fn.body).not.toContain("delete from private.sesiones_recuperacion r");
    expect(fn.body).not.toContain("where r.expira_en <= v_ahora;");
    expect(fn.body).toContain("insert into private.sesiones_recuperacion (");
    expect(fn.body).toContain("revocada_en");
    expect(fn.body).toContain("null ) on conflict (session_id) do update");
    expect(fn.body).toContain("user_id = excluded.user_id");
    expect(fn.body).toContain("creada_en = excluded.creada_en");
    expect(fn.body).toContain("expira_en = excluded.expira_en");
    expect(fn.body).toContain("revocada_en = excluded.revocada_en;");
    expect(fn.body).toContain("return v_expira_en;");
  });

  it("restringe recuperacion_registrar_sesion solo a service_role", () => {
    expect(sql).toContain(
      "revoke all on function public.recuperacion_registrar_sesion(uuid, uuid) from public, anon, authenticated, service_role;",
    );
    expect(sql).toContain(
      "grant execute on function public.recuperacion_registrar_sesion(uuid, uuid) to service_role;",
    );
    expect(sql).not.toMatch(
      /grant execute on function public\.recuperacion_registrar_sesion\(uuid, uuid\) to (anon|authenticated|public)/,
    );
  });

  it("define recuperacion_invalidar_sesion marcando como revocada solo la sesión exacta", () => {
    const fn = extractFunction("public.recuperacion_invalidar_sesion");

    expect(fn.header).toContain(
      "public.recuperacion_invalidar_sesion( p_user_id uuid, p_session_id uuid ) returns boolean",
    );
    expect(fn.header).toContain("language plpgsql");
    expect(fn.header).toContain("security definer");
    expect(fn.header).toContain("set search_path = ''");

    expect(fn.body).toContain(
      "if p_user_id is null or p_session_id is null then return false; end if;",
    );
    expect(fn.body).toContain("update private.sesiones_recuperacion r");
    expect(fn.body).toContain("set revocada_en = coalesce(r.revocada_en, clock_timestamp())");
    expect(fn.body).toContain("where r.user_id = p_user_id");
    expect(fn.body).toContain("and r.session_id = p_session_id;");
    expect(fn.body).toContain("return found;");
    expect(fn.body).not.toContain("delete from private.sesiones_recuperacion");
  });

  it("restringe recuperacion_invalidar_sesion solo a service_role", () => {
    expect(sql).toContain(
      "revoke all on function public.recuperacion_invalidar_sesion(uuid, uuid) from public, anon, authenticated, service_role;",
    );
    expect(sql).toContain(
      "grant execute on function public.recuperacion_invalidar_sesion(uuid, uuid) to service_role;",
    );
    expect(sql).not.toMatch(
      /grant execute on function public\.recuperacion_invalidar_sesion\(uuid, uuid\) to (anon|authenticated|public)/,
    );
  });
});

describe("migración L: invalidación automática al cambiar la contraseña", () => {
  it("define el trigger en auth.users para revocar autorizaciones ante cambios efectivos de contraseña", () => {
    const fn = extractFunction("private.invalidar_recuperacion_al_cambiar_password");

    expect(fn.header).toContain("returns trigger");
    expect(fn.header).toContain("language plpgsql");
    expect(fn.header).toContain("security definer");
    expect(fn.header).toContain("set search_path = ''");
    expect(fn.body).toContain(
      "if new.encrypted_password is distinct from old.encrypted_password then",
    );
    expect(fn.body).toContain("update private.sesiones_recuperacion r");
    expect(fn.body).toContain("set revocada_en = coalesce(r.revocada_en, clock_timestamp())");
    expect(fn.body).toContain("where r.user_id = new.id;");
    expect(fn.body).toContain("return new;");
    expect(fn.body).not.toContain("delete from private.sesiones_recuperacion");

    expect(sql).toContain(
      "revoke all on function private.invalidar_recuperacion_al_cambiar_password() from public, anon, authenticated, service_role;",
    );
    expect(sql).toContain(
      "drop trigger if exists invalidar_recuperacion_al_cambiar_password on auth.users;",
    );
    expect(sql).toContain(
      "create trigger invalidar_recuperacion_al_cambiar_password after update of encrypted_password on auth.users for each row execute function private.invalidar_recuperacion_al_cambiar_password();",
    );
  });
});
