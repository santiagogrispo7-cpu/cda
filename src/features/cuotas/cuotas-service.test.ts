import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/server";
import { MENSAJE_PERIODO_INVALIDO } from "@/lib/validation/periodos";
import { MENSAJE_IMPORTE_CERO, MENSAJE_IMPORTE_MAXIMO } from "@/lib/validation/montos";
import {
  MENSAJE_ERROR_GENERAL_CUOTAS,
  actualizarCuotasVencidas,
  configurarImporteCuota,
  consultarSaldosSocio,
  generarCuotasMensuales,
} from "./cuotas-service";

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

const createClientMock = vi.mocked(createClient);
const ADMIN_ID = "10000000-0000-4000-8000-000000000001";
const SOCIO_ID = "11111111-1111-4111-8111-111111111111";
const CUOTA_ID = "22222222-2222-4222-8222-222222222222";
const PAGO_ID = "33333333-3333-4333-8333-333333333333";

type RpcRespuesta = { data: unknown; error: unknown };

type MockOptions = {
  role?: string | null;
  claims?: unknown;
  claimsError?: unknown;
  bloqueoData?: unknown;
  bloqueoError?: unknown;
  bloqueoRejects?: boolean;
  businessRpc?: (
    name: string,
    args?: Record<string, unknown>,
  ) => RpcRespuesta | Promise<RpcRespuesta>;
};

function mockSupabase(options: MockOptions = {}) {
  const role = options.role === undefined ? "admin_general" : options.role;
  const getClaims = vi.fn().mockResolvedValue(
    options.claimsError
      ? { data: null, error: options.claimsError }
      : {
          data: {
            claims:
              options.claims !== undefined
                ? options.claims
                : {
                    sub: ADMIN_ID,
                    amr: [{ method: "password" }],
                    app_metadata: role === null ? {} : { role },
                  },
          },
          error: null,
        },
  );

  const rpc = vi.fn().mockImplementation(async (name: string, args?: Record<string, unknown>) => {
    if (name === "acceso_administrativo_bloqueado") {
      if (options.bloqueoRejects) throw new Error("fallo con token secreto");
      if (options.bloqueoError !== undefined) {
        return { data: null, error: options.bloqueoError };
      }
      return {
        data: options.bloqueoData === undefined ? false : options.bloqueoData,
        error: null,
      };
    }

    if (options.businessRpc) return options.businessRpc(name, args);
    return { data: null, error: { message: "RPC no configurada" } };
  });

  createClientMock.mockResolvedValue({ auth: { getClaims }, rpc } as never);
  return { rpc, getClaims };
}

const CONFIGURACION = {
  importe_mensual: "5200.50",
  actualizado_en: "2026-12-25T15:00:00+00:00",
};

const GENERACION = {
  periodo: "2027-01",
  importe_mensual: "5200.50",
  fecha_vencimiento: "2027-01-10",
  fecha_gracia_hasta: "2027-01-15",
  socios_activos: 4,
  generadas: 3,
  existentes: 4,
};

const SALDOS = {
  socio_id: SOCIO_ID,
  fecha_referencia: "2026-12-25",
  resumen: {
    total_cuotas: "5200.00",
    total_pagado: "2000.00",
    saldo_pendiente: "3200.00",
    cuotas_impagas: 1,
  },
  cuotas: [
    {
      id: CUOTA_ID,
      periodo: "2026-12",
      importe: "5200.00",
      pagado: "2000.00",
      saldo: "3200.00",
      fecha_vencimiento: "2026-12-10",
      fecha_gracia_hasta: "2026-12-15",
      estado: "parcial",
    },
  ],
  pagos: [
    {
      id: PAGO_ID,
      importe: "2000.00",
      fecha_pago: "2026-12-20",
      observaciones: "Pago en sede",
      registrado_por: ADMIN_ID,
      creado_en: "2026-12-20T15:00:00+00:00",
      estado: "activo",
      anulado_en: null,
      anulado_por: null,
      motivo_anulacion: null,
      importe_aplicado: "2000.00",
      saldo_disponible: "0.00",
    },
  ],
  aplicaciones: [
    {
      id: 1,
      pago_id: PAGO_ID,
      cuota_id: CUOTA_ID,
      importe: "2000.00",
      aplicado_por: ADMIN_ID,
      creado_en: "2026-12-20T15:00:00+00:00",
      revertida_en: null,
      revertida_por: null,
      motivo_reversion: null,
    },
  ],
};

const VENCIDAS = {
  fecha_referencia: "2026-12-25",
  actualizadas: 2,
};

describe("cuotas-service: validación de entrada", () => {
  beforeEach(() => {
    createClientMock.mockReset();
  });

  it("rechaza un importe inválido sin consultar Supabase", async () => {
    const result = await configurarImporteCuota({ importe: "10.123" });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.fieldErrors?.importe).toBeDefined();
      expect(result.error).toBe(result.fieldErrors?.importe);
    }
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("rechaza un importe nulo con mensaje en español", async () => {
    const result = await configurarImporteCuota({ importe: null });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/importe/i);
      expect(result.error).not.toMatch(/invalid input/i);
      expect(result.fieldErrors?.importe).toBeDefined();
    }
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("rechaza un período inválido sin consultar Supabase", async () => {
    const result = await generarCuotasMensuales({ periodo: "2027-13" });

    expect(result).toEqual({
      ok: false,
      error: MENSAJE_PERIODO_INVALIDO,
      fieldErrors: { periodo: MENSAJE_PERIODO_INVALIDO },
    });
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("rechaza un socio inválido sin consultar Supabase", async () => {
    const result = await consultarSaldosSocio({ socioId: "no-es-uuid" });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/identificador/i);
      expect(result.fieldErrors?.socioId).toBeDefined();
    }
    expect(createClientMock).not.toHaveBeenCalled();
  });
});

describe("cuotas-service: autorización", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    createClientMock.mockReset();
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it.each([
    ["configurarImporteCuota", () => configurarImporteCuota({ importe: "5200" })],
    ["generarCuotasMensuales", () => generarCuotasMensuales({ periodo: "2027-01" })],
    ["consultarSaldosSocio", () => consultarSaldosSocio({ socioId: SOCIO_ID })],
    ["actualizarCuotasVencidas", () => actualizarCuotasVencidas()],
  ])("deniega %s a admin_contenido sin ejecutar la RPC de negocio", async (_nombre, ejecutar) => {
    const { rpc } = mockSupabase({ role: "admin_contenido" });

    const result = await ejecutar();

    expect(result).toEqual({ ok: false, error: "No autorizado." });
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each(["socio", "admin", "contadora", "secretaria", "desconocido", null])(
    "deniega el rol %j",
    async (role) => {
      const { rpc } = mockSupabase({ role });

      const result = await generarCuotasMensuales({ periodo: "2027-01" });

      expect(result).toEqual({ ok: false, error: "No autorizado." });
      expect(rpc).not.toHaveBeenCalled();
    },
  );

  it("deniega cuando getClaims devuelve un error", async () => {
    const { rpc } = mockSupabase({ claimsError: { message: "sesión inválida" } });

    const result = await consultarSaldosSocio({ socioId: SOCIO_ID });

    expect(result).toEqual({ ok: false, error: "No autorizado." });
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    [
      "una sesión de recuperación",
      {
        claims: {
          sub: ADMIN_ID,
          amr: [{ method: "recovery" }],
          app_metadata: { role: "admin_general" },
        },
      },
    ],
    [
      "una AMR inválida",
      { claims: { sub: ADMIN_ID, amr: [], app_metadata: { role: "admin_general" } } },
    ],
    ["una sesión ausente", { claims: null }],
  ])("deniega %s sin llamar a RPC", async (_caso, options) => {
    const { rpc } = mockSupabase(options);

    const result = await configurarImporteCuota({ importe: "5200" });

    expect(result).toEqual({ ok: false, error: "No autorizado." });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("deniega cuando el acceso administrativo está bloqueado", async () => {
    const { rpc } = mockSupabase({ bloqueoData: true });

    const result = await consultarSaldosSocio({ socioId: SOCIO_ID });

    expect(result).toEqual({ ok: false, error: "No autorizado." });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("acceso_administrativo_bloqueado");
  });

  it.each([
    ["un error de la RPC de bloqueo", { bloqueoError: { message: "token secreto", status: 500 } }],
    ["una respuesta no booleana", { bloqueoData: null }],
    ["una excepción de la RPC de bloqueo", { bloqueoRejects: true }],
  ])("deniega ante %s sin ejecutar la RPC de negocio", async (_caso, options) => {
    const { rpc } = mockSupabase(options);

    const result = await actualizarCuotasVencidas();

    expect(result).toEqual({ ok: false, error: "No autorizado." });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("acceso_administrativo_bloqueado");
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token secreto");
  });
});

describe("cuotas-service: operaciones exitosas", () => {
  beforeEach(() => {
    createClientMock.mockReset();
  });

  it.each(["admin_general", "admin_socios"])(
    "configura el importe envuelto a centavos con rol %s",
    async (role) => {
      const { rpc } = mockSupabase({
        role,
        businessRpc: (name, args) =>
          name === "configurar_importe_cuota" && args?.p_importe === 5200.5
            ? { data: CONFIGURACION, error: null }
            : { data: null, error: { message: "argumentos inesperados" } },
      });

      const result = await configurarImporteCuota({ importe: " 5200,50 " });

      expect(result).toEqual({ ok: true, data: CONFIGURACION });
      expect(rpc).toHaveBeenNthCalledWith(1, "acceso_administrativo_bloqueado");
      expect(rpc).toHaveBeenNthCalledWith(2, "configurar_importe_cuota", {
        p_importe: 5200.5,
      });
    },
  );

  it("genera cuotas con el período normalizado", async () => {
    const { rpc } = mockSupabase({
      businessRpc: (name, args) =>
        name === "generar_cuotas_mensuales" && args?.p_periodo === "2027-01"
          ? { data: GENERACION, error: null }
          : { data: null, error: { message: "argumentos inesperados" } },
    });

    const result = await generarCuotasMensuales({ periodo: " 2027-01 " });

    expect(result).toEqual({ ok: true, data: GENERACION });
    expect(rpc).toHaveBeenNthCalledWith(1, "acceso_administrativo_bloqueado");
    expect(rpc).toHaveBeenNthCalledWith(2, "generar_cuotas_mensuales", {
      p_periodo: "2027-01",
    });
  });

  it("consulta los saldos del socio", async () => {
    const { rpc } = mockSupabase({
      businessRpc: (name, args) =>
        name === "consultar_saldos_socio" && args?.p_socio_id === SOCIO_ID
          ? { data: SALDOS, error: null }
          : { data: null, error: { message: "argumentos inesperados" } },
    });

    const result = await consultarSaldosSocio({ socioId: SOCIO_ID });

    expect(result).toEqual({ ok: true, data: SALDOS });
    expect(rpc).toHaveBeenNthCalledWith(1, "acceso_administrativo_bloqueado");
    expect(rpc).toHaveBeenNthCalledWith(2, "consultar_saldos_socio", {
      p_socio_id: SOCIO_ID,
    });
  });

  it("actualiza las cuotas vencidas", async () => {
    const { rpc } = mockSupabase({
      businessRpc: (name) =>
        name === "actualizar_cuotas_vencidas"
          ? { data: VENCIDAS, error: null }
          : { data: null, error: { message: "RPC inesperada" } },
    });

    const result = await actualizarCuotasVencidas();

    expect(result).toEqual({ ok: true, data: VENCIDAS });
    expect(rpc).toHaveBeenNthCalledWith(1, "acceso_administrativo_bloqueado");
    expect(rpc).toHaveBeenNthCalledWith(2, "actualizar_cuotas_vencidas");
  });
});

describe("cuotas-service: errores de RPC", () => {
  it.each([
    ["No autorizado", { error: "No autorizado." }],
    [
      "El importe debe ser mayor a cero",
      { error: MENSAJE_IMPORTE_CERO, fieldErrors: { importe: MENSAJE_IMPORTE_CERO } },
    ],
    [
      "El importe supera el máximo permitido",
      { error: MENSAJE_IMPORTE_MAXIMO, fieldErrors: { importe: MENSAJE_IMPORTE_MAXIMO } },
    ],
    ["deadlock detected", { error: MENSAJE_ERROR_GENERAL_CUOTAS }],
    ["", { error: MENSAJE_ERROR_GENERAL_CUOTAS }],
  ])("traduce el error %j al configurar", async (mensaje, esperado) => {
    mockSupabase({
      businessRpc: () => ({ data: null, error: { message: mensaje } }),
    });

    const result = await configurarImporteCuota({ importe: "5200" });

    expect(result).toEqual({ ok: false, ...esperado });
  });

  it("traduce errores propios de generación de cuotas", async () => {
    mockSupabase({
      businessRpc: () => ({
        data: null,
        error: { message: "Configurá el importe mensual antes de generar cuotas" },
      }),
    });

    const configuracion = await generarCuotasMensuales({ periodo: "2027-01" });
    expect(configuracion).toEqual({
      ok: false,
      error: "Configurá el importe mensual antes de generar cuotas.",
    });

    mockSupabase({
      businessRpc: () => ({
        data: null,
        error: { message: "El período debe tener formato YYYY-MM" },
      }),
    });

    const periodo = await generarCuotasMensuales({ periodo: "2027-01" });
    expect(periodo).toEqual({
      ok: false,
      error: MENSAJE_PERIODO_INVALIDO,
      fieldErrors: { periodo: MENSAJE_PERIODO_INVALIDO },
    });
  });

  it("traduce socio inexistente al consultar saldos", async () => {
    mockSupabase({
      businessRpc: () => ({ data: null, error: { message: "Socio no encontrado" } }),
    });

    const result = await consultarSaldosSocio({ socioId: SOCIO_ID });

    expect(result).toEqual({
      ok: false,
      error: "El socio no existe.",
      fieldErrors: { socioId: "El socio no existe." },
    });
  });

  it("reemplaza errores sin mensaje o desconocidos por el mensaje general", async () => {
    mockSupabase({
      businessRpc: () => ({ data: null, error: "fallo desconocido" }),
    });

    const sinMensaje = await actualizarCuotasVencidas();
    expect(sinMensaje).toEqual({ ok: false, error: MENSAJE_ERROR_GENERAL_CUOTAS });

    mockSupabase({
      businessRpc: () => ({ data: null, error: { message: "syntax error at or near" } }),
    });

    const desconocido = await actualizarCuotasVencidas();
    expect(desconocido).toEqual({ ok: false, error: MENSAJE_ERROR_GENERAL_CUOTAS });
  });
});

describe("cuotas-service: respuestas inesperadas y excepciones", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    createClientMock.mockReset();
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it.each([
    ["nula", null],
    ["con importe distinto", { ...CONFIGURACION, importe_mensual: "9999.00" }],
    ["con importe sin dos decimales", { ...CONFIGURACION, importe_mensual: "5200" }],
    ["sin fecha de actualización", { importe_mensual: "5200.50" }],
  ])("rechaza una configuración %s", async (_caso, rpcData) => {
    mockSupabase({ businessRpc: () => ({ data: rpcData, error: null }) });

    const result = await configurarImporteCuota({ importe: "5200,50" });

    expect(result).toEqual({ ok: false, error: MENSAJE_ERROR_GENERAL_CUOTAS });
    expect(consoleErrorSpy).toHaveBeenCalled();
  });

  it("rechaza una generación de otro período o malformada", async () => {
    mockSupabase({
      businessRpc: () => ({ data: { ...GENERACION, periodo: "2027-02" }, error: null }),
    });
    expect(await generarCuotasMensuales({ periodo: "2027-01" })).toEqual({
      ok: false,
      error: MENSAJE_ERROR_GENERAL_CUOTAS,
    });

    mockSupabase({
      businessRpc: () => ({ data: { ...GENERACION, generadas: "3" }, error: null }),
    });
    expect(await generarCuotasMensuales({ periodo: "2027-01" })).toEqual({
      ok: false,
      error: MENSAJE_ERROR_GENERAL_CUOTAS,
    });
    expect(consoleErrorSpy).toHaveBeenCalled();
  });

  it("rechaza saldos de otro socio o con importes inválidos", async () => {
    mockSupabase({
      businessRpc: () => ({
        data: { ...SALDOS, socio_id: "99999999-9999-4999-8999-999999999999" },
        error: null,
      }),
    });
    expect(await consultarSaldosSocio({ socioId: SOCIO_ID })).toEqual({
      ok: false,
      error: MENSAJE_ERROR_GENERAL_CUOTAS,
    });

    mockSupabase({
      businessRpc: () => ({
        data: {
          ...SALDOS,
          resumen: { ...SALDOS.resumen, total_cuotas: "5200" },
        },
        error: null,
      }),
    });
    expect(await consultarSaldosSocio({ socioId: SOCIO_ID })).toEqual({
      ok: false,
      error: MENSAJE_ERROR_GENERAL_CUOTAS,
    });
    expect(consoleErrorSpy).toHaveBeenCalled();
  });

  it("rechaza una actualización de vencidas malformada", async () => {
    mockSupabase({
      businessRpc: () => ({
        data: { fecha_referencia: "2026-12-25", actualizadas: -1 },
        error: null,
      }),
    });

    expect(await actualizarCuotasVencidas()).toEqual({
      ok: false,
      error: MENSAJE_ERROR_GENERAL_CUOTAS,
    });
    expect(consoleErrorSpy).toHaveBeenCalled();
  });

  it("captura excepciones de RPC sin filtrar datos sensibles", async () => {
    mockSupabase({
      businessRpc: () => {
        throw new Error(`fallo con ${SOCIO_ID} token secreto`);
      },
    });

    const result = await consultarSaldosSocio({ socioId: SOCIO_ID });

    expect(result).toEqual({ ok: false, error: MENSAJE_ERROR_GENERAL_CUOTAS });
    expect(consoleErrorSpy).toHaveBeenCalled();
    const logs = JSON.stringify(consoleErrorSpy.mock.calls);
    expect(logs).not.toContain("token secreto");
    expect(logs).not.toContain(SOCIO_ID);
  });
});
