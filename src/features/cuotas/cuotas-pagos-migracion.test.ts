import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const MIGRATIONS_DIR = path.resolve(process.cwd(), "supabase", "migrations");
const MIGRATION = "20261225100000_cuotas_pagos.sql";
const MEMBRESIA_MIGRATION = "20261225090000_estado_membresia.sql";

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

const PUBLIC_RPCS = [
  "actualizar_cuotas_vencidas",
  "anular_pago",
  "aplicar_pago_a_cuotas",
  "configurar_importe_cuota",
  "consultar_saldos_socio",
  "generar_cuotas_mensuales",
  "registrar_pago",
] as const;

const TABLES = [
  "cuotas",
  "cuotas_configuracion",
  "cuotas_pagos_eventos",
  "pago_aplicaciones",
  "pagos",
] as const;

describe("migración I: orden, alcance y estructuras", () => {
  it("se aplica después de la migración H y antes de las migraciones posteriores", () => {
    const migrations = readdirSync(MIGRATIONS_DIR)
      .filter((name) => name.endsWith(".sql"))
      .sort();
    const membresiaIndex = migrations.indexOf(MEMBRESIA_MIGRATION);
    const cuotasPagosIndex = migrations.indexOf(MIGRATION);

    expect(membresiaIndex).toBeGreaterThan(-1);
    expect(cuotasPagosIndex).toBeGreaterThan(membresiaIndex);
    expect(
      migrations.indexOf("20261225110000_cuenta_personal_solicitud.sql"),
    ).toBeGreaterThan(cuotasPagosIndex);
  });

  it("crea el enum, las cinco tablas y ningún objeto ajeno al módulo", () => {
    const tablasCreadas = [...sql.matchAll(/create table public\.([a-z_]+)/g)]
      .map((match) => match[1])
      .sort();

    expect(tablasCreadas).toEqual(TABLES);
    expect(sql).toContain(
      "create type public.estado_cuota as enum ('pendiente', 'parcial', 'pagada', 'vencida');",
    );
    expect(sql).not.toMatch(/\bcreate type public\.(?!estado_cuota\b)/);
    expect(sql).not.toMatch(/\bdrop table\b/);
    expect(sql).not.toMatch(/\bdrop type\b/);
    expect(sql).not.toMatch(/\bcascade\b/);
    expect(sql).not.toMatch(/\bdelete from\b/);
    expect(sql).not.toMatch(/\btruncate\b/);
    expect(sql).not.toMatch(/\bupdate public\.socios\b/);
  });

  it("incluye restricciones e índices de integridad de cuotas y pagos", () => {
    expect(sql).toContain("constraint cuotas_configuracion_singleton_check check (id = 1)");
    expect(sql).toContain("constraint cuotas_socio_periodo_unique unique (socio_id, periodo)");
    expect(sql).toContain("constraint cuotas_periodo_formato_check check (");
    expect(sql).toMatch(/periodo ~ '\^\(20\[0-9\]\{2\}\)-\(0\[1-9\]\|1\[0-2\]\)\$'/);
    expect(sql).toContain("extract(day from fecha_vencimiento) = 10");
    expect(sql).toContain("extract(day from fecha_gracia_hasta) = 15");
    expect(sql).toContain(
      "constraint pagos_fecha_pago_check check (fecha_pago >= date '2000-01-01')",
    );
    expect(sql).toContain("constraint pagos_anulacion_coherente_check check (");
    expect(sql).toContain("constraint pago_aplicaciones_reversion_coherente_check check (");
    expect(sql).toContain(
      "create unique index pago_aplicaciones_activa_uidx on public.pago_aplicaciones (pago_id, cuota_id) where revertida_en is null",
    );
    expect(sql).toContain(
      "create index cuotas_socio_estado_idx on public.cuotas (socio_id, estado)",
    );
    expect(sql).toContain(
      "create index pagos_socio_activos_idx on public.pagos (socio_id) where anulado_en is null",
    );
    expect(sql).toContain("create index cuotas_pagos_eventos_pago_creado_idx");
  });

  it("registra los siete tipos de evento de auditoría y protege el historial", () => {
    for (const tipo of [
      "configuracion_importe_actualizada",
      "cuota_generada",
      "cuota_vencida",
      "pago_registrado",
      "pago_aplicado",
      "pago_anulado",
      "aplicacion_revertida",
    ]) {
      expect(sql).toContain(`'${tipo}'`);
    }

    for (const trigger of [
      "proteger_cuotas_pagos_eventos",
      "proteger_configuracion_cuotas",
      "proteger_cuota_inmutable",
      "proteger_pago_inmutable",
      "proteger_aplicacion_pago_inmutable",
    ]) {
      expect(sql).toContain(`create trigger ${trigger}`);
    }

    expect(sql).toContain(
      "create trigger proteger_cuotas_pagos_eventos before update or delete on public.cuotas_pagos_eventos",
    );
  });
});

describe("migración I: funciones, autorización y privilegios", () => {
  it("expone exactamente las siete RPC administrativas como security definer con search_path vacío", () => {
    const rpcNames = [...sql.matchAll(/create or replace function public\.([a-z_]+)\(/g)]
      .map((match) => match[1])
      .sort();

    expect(rpcNames).toEqual(PUBLIC_RPCS);

    for (const rpc of PUBLIC_RPCS) {
      const { header, body } = extractFunction(`public.${rpc}`);
      expect(header).toContain("security definer");
      expect(header).toContain("set search_path = ''");
      expect(body).toContain("perform private.exigir_gestion_cuotas_pagos();");
    }
  });

  it("define las firmas esperadas por los servicios", () => {
    expect(extractFunction("public.configurar_importe_cuota").header).toContain(
      "(p_importe numeric)",
    );
    expect(extractFunction("public.generar_cuotas_mensuales").header).toContain("(p_periodo text)");
    expect(extractFunction("public.consultar_saldos_socio").header).toContain("(p_socio_id uuid)");
    expect(extractFunction("public.actualizar_cuotas_vencidas").header).toContain(
      "public.actualizar_cuotas_vencidas()",
    );
    const registrarHeader = extractFunction("public.registrar_pago").header;
    expect(registrarHeader).toContain("p_socio_id uuid");
    expect(registrarHeader).toContain("p_importe numeric");
    expect(registrarHeader).toContain("p_fecha_pago date");
    expect(registrarHeader).toContain("p_observaciones text default null");
    expect(registrarHeader).toContain("p_aplicaciones jsonb default '[]'::jsonb");
    expect(extractFunction("public.aplicar_pago_a_cuotas").header).toContain(
      "p_pago_id uuid, p_aplicaciones jsonb",
    );
    expect(extractFunction("public.anular_pago").header).toContain("p_pago_id uuid, p_motivo text");
  });

  it("centraliza la autorización y respeta recuperación y bloqueo administrativo", () => {
    const { body } = extractFunction("private.exigir_gestion_cuotas_pagos");

    expect(body).toContain("auth.uid() is null");
    expect(body).toContain("public.sesion_es_recuperacion()");
    expect(body).toContain("public.acceso_administrativo_bloqueado()");
    expect(body).toContain("public.puede_gestionar_socios() is not true");
    expect(body).toContain("raise exception 'no autorizado'");
  });

  it("habilita RLS y solo políticas de lectura para gestión autorizada", () => {
    for (const table of TABLES) {
      expect(sql).toContain(`alter table public.${table} enable row level security;`);
      const policy = extractPolicy(`${table}_select_gestion`);

      expect(policy).toContain(`on public.${table} for select to authenticated using (`);
      expect(policy).toContain("(select auth.uid()) is not null");
      expect(policy).toContain("not public.sesion_es_recuperacion()");
      expect(policy).toContain("not public.acceso_administrativo_bloqueado()");
      expect(policy).toContain("(select public.puede_gestionar_socios())");
    }

    expect(sql).not.toMatch(/create policy [^;]+ for (insert|update|delete|all)\b/);
  });

  it("revoca privilegios de escritura y solo otorga lectura y ejecución a authenticated", () => {
    for (const table of TABLES) {
      expect(sql).toContain(
        `revoke all on table public.${table} from public, anon, authenticated, service_role;`,
      );
      expect(sql).toContain(`grant select on table public.${table} to authenticated;`);
    }

    expect(sql).toContain(
      "revoke all on sequence public.pago_aplicaciones_id_seq from public, anon, authenticated, service_role;",
    );
    expect(sql).toContain(
      "revoke all on sequence public.cuotas_pagos_eventos_id_seq from public, anon, authenticated, service_role;",
    );
    expect(sql).not.toMatch(/grant (insert|update|delete|all)\b/);
    expect(sql).not.toMatch(/grant (select|execute)[^;]+ to (public|anon|service_role)\b/);

    for (const rpc of PUBLIC_RPCS) {
      expect(sql).toMatch(
        new RegExp(`grant execute on function public\\.${rpc}\\([^;]*\\) to authenticated;`),
      );
    }

    expect(sql).toContain(
      "revoke all on function private.exigir_gestion_cuotas_pagos() from public, anon, authenticated, service_role;",
    );
  });
});

describe("migración I: reglas de negocio, fechas y concurrencia", () => {
  it("usa la zona horaria del club y valida fechas de pago", () => {
    expect(sql).toContain("(now() at time zone 'america/argentina/buenos_aires')::date");

    const { body: registrar } = extractFunction("public.registrar_pago");
    expect(registrar).toContain("p_fecha_pago > v_fecha_hoy");
    expect(registrar).toContain("p_fecha_pago < date '2000-01-01'");
    expect(registrar).toContain("el socio no tiene una membresía aprobada");
  });

  it("congela el importe de cada cuota y genera solo para socios activos", () => {
    const { body } = extractFunction("public.generar_cuotas_mensuales");

    expect(body).toContain("from public.socios s where s.membresia_estado = 'activa'");
    expect(body).toContain("on conflict (socio_id, periodo) do nothing");
    expect(body).toContain("'cuota_generada'");
    expect(body).toContain("v_estado_inicial := private.calcular_estado_cuota");
  });

  it("aplica bloqueos de concurrencia por configuración, período y socio", () => {
    expect(sql).toContain("pg_advisory_xact_lock(hashtextextended('cuotas_configuracion', 0))");
    expect(sql).toContain(
      "pg_advisory_xact_lock(hashtextextended('cuotas_periodo:' || v_periodo, 0))",
    );
    expect(sql).toContain("hashtextextended('socio_cuotas:' || p_socio_id::text, 0)");
    expect(sql).toContain("hashtextextended('socio_cuotas:' || v_socio_id::text, 0)");
    expect(sql).toContain("order by c.id");
    expect(sql).toContain("for update");
  });

  it("anula pagos revirtiendo aplicaciones sin borrar el historial", () => {
    const { body } = extractFunction("public.anular_pago");

    expect(body).toContain("update public.pagos set anulado_en = v_ahora");
    expect(body).toContain("revertida_en = v_ahora");
    expect(body).toContain("'pago_anulado'");
    expect(body).toContain("'aplicacion_revertida'");
    expect(body).toContain("la aplicación cambió durante la anulación del pago");
  });

  it("incluye los mensajes controlados que traducen los servicios", () => {
    for (const fragmento of [
      "El importe debe ser mayor a cero",
      "El importe debe tener como máximo dos decimales",
      "El importe supera el máximo permitido",
      "El período debe tener formato YYYY-MM",
      "Configurá el importe mensual antes de generar cuotas",
      "Socio no encontrado",
      "La fecha de pago no puede ser futura",
      "Las aplicaciones superan el saldo disponible del pago",
      "El importe aplicado supera el saldo de la cuota",
      "La cuota ya tiene una aplicación activa de este pago",
      "La cuota no pertenece al socio del pago",
      "La cuota está repetida en las aplicaciones del pago",
      "El pago está anulado y no puede aplicarse",
      "El pago ya está anulado",
      "El motivo de anulación es obligatorio",
      "El motivo de anulación es demasiado largo",
    ]) {
      expect(sql).toContain(fragmento.toLowerCase());
    }
  });
});
