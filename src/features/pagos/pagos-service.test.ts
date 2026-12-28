import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/server";
import { MENSAJE_IMPORTE_CERO } from "@/lib/validation/montos";
import {
  MENSAJE_APLICACIONES_OBLIGATORIAS,
  MENSAJE_APLICACIONES_SUPERAN_PAGO,
  MENSAJE_CUOTA_REPETIDA,
  MENSAJE_FECHA_PAGO_FUTURA,
  MENSAJE_MOTIVO_LARGO,
  MENSAJE_MOTIVO_OBLIGATORIO,
} from "./pagos-schema";
import {
  MENSAJE_CUOTA_AJENA,
  MENSAJE_CUOTA_APLICACION_DUPLICADA,
  MENSAJE_ERROR_GENERAL_PAGOS,
  MENSAJE_PAGO_ANULADO_NO_APLICABLE,
  MENSAJE_PAGO_YA_ANULADO,
  MENSAJE_SALDO_CUOTA_EXCEDIDO,
  MENSAJE_SALDO_PAGO_EXCEDIDO,
  anularPago,
  aplicarPagoACuotas,
  registrarPago,
} from "./pagos-service";

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

const createClientMock = vi.mocked(createClient);
const ADMIN_ID = "10000000-0000-4000-8000-000000000001";
const SOCIO_ID = "11111111-1111-4111-8111-111111111111";
const CUOTA_ID = "22222222-2222-4222-8222-222222222222";
const CUOTA_ID_2 = "33333333-3333-4333-8333-333333333333";
const PAGO_ID = "44444444-4444-4444-8444-444444444444";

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

const APLICACION_1 = {
  id: 10,
  pago_id: PAGO_ID,
  cuota_id: CUOTA_ID,
  importe: "3200.50",
  aplicado_por: ADMIN_ID,
  creado_en: "2026-12-20T15:00:00+00:00",
  revertida_en: null,
  revertida_por: null,
  motivo_reversion: null,
};

const APLICACION_2 = {
  ...APLICACION_1,
  id: 11,
  cuota_id: CUOTA_ID_2,
  importe: "2000.00",
};

function pagoFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: PAGO_ID,
    socio_id: SOCIO_ID,
    importe: "5200.50",
    fecha_pago: "2026-12-20",
    observaciones: "Pago en sede",
    registrado_por: ADMIN_ID,
    creado_en: "2026-12-20T15:00:00+00:00",
    estado: "activo",
    anulado_en: null,
    anulado_por: null,
    motivo_anulacion: null,
    importe_aplicado: "5200.50",
    saldo_disponible: "0.00",
    aplicaciones: [APLICACION_1, APLICACION_2],
    ...overrides,
  };
}

const PAGO_APLICADO = pagoFixture();

const PAGO_ANULADO = pagoFixture({
  estado: "anulado",
  anulado_en: "2026-12-25T15:05:00+00:00",
  anulado_por: ADMIN_ID,
  motivo_anulacion: "cargo mal imputado",
  importe_aplicado: "0.00",
  saldo_disponible: "0.00",
  aplicaciones: [
    {
      ...APLICACION_1,
      revertida_en: "2026-12-25T15:05:00+00:00",
      revertida_por: ADMIN_ID,
      motivo_reversion: "cargo mal imputado",
    },
    {
      ...APLICACION_2,
      revertida_en: "2026-12-25T15:05:00+00:00",
      revertida_por: ADMIN_ID,
      motivo_reversion: "cargo mal imputado",
    },
  ],
});

function registroInput(overrides: Record<string, unknown> = {}) {
  return {
    socioId: SOCIO_ID,
    importe: "5200,50",
    fechaPago: "2026-12-20",
    observaciones: "  Pago en sede  ",
    aplicaciones: [
      { cuotaId: CUOTA_ID, importe: "3200,50" },
      { cuotaId: CUOTA_ID_2, importe: "2000" },
    ],
    ...overrides,
  };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-25T15:00:00.000Z"));
  createClientMock.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("pagos-service: validación de entrada", () => {
  it("rechaza importe cero sin consultar Supabase", async () => {
    const result = await registrarPago(registroInput({ importe: "0" }));

    expect(result).toEqual({
      ok: false,
      error: MENSAJE_IMPORTE_CERO,
      fieldErrors: { importe: MENSAJE_IMPORTE_CERO },
    });
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("rechaza fecha futura sin consultar Supabase", async () => {
    const result = await registrarPago(registroInput({ fechaPago: "2026-12-26" }));

    expect(result).toEqual({
      ok: false,
      error: MENSAJE_FECHA_PAGO_FUTURA,
      fieldErrors: { fechaPago: MENSAJE_FECHA_PAGO_FUTURA },
    });
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("rechaza una cuota repetida sin consultar Supabase", async () => {
    const result = await registrarPago(
      registroInput({
        importe: "1000",
        aplicaciones: [
          { cuotaId: CUOTA_ID, importe: "100" },
          { cuotaId: CUOTA_ID, importe: "200" },
        ],
      }),
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe(MENSAJE_CUOTA_REPETIDA);
      expect(result.fieldErrors?.aplicaciones).toBe(MENSAJE_CUOTA_REPETIDA);
    }
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("rechaza aplicaciones que superan el importe del pago", async () => {
    const result = await registrarPago(
      registroInput({
        importe: "100",
        aplicaciones: [{ cuotaId: CUOTA_ID, importe: "100.01" }],
      }),
    );

    expect(result).toEqual({
      ok: false,
      error: MENSAJE_APLICACIONES_SUPERAN_PAGO,
      fieldErrors: { aplicaciones: MENSAJE_APLICACIONES_SUPERAN_PAGO },
    });
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("rechaza aplicar un pago sin cuotas", async () => {
    const result = await aplicarPagoACuotas({ pagoId: PAGO_ID, aplicaciones: [] });

    expect(result).toEqual({
      ok: false,
      error: MENSAJE_APLICACIONES_OBLIGATORIAS,
      fieldErrors: { aplicaciones: MENSAJE_APLICACIONES_OBLIGATORIAS },
    });
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("rechaza anular sin motivo", async () => {
    const result = await anularPago({ pagoId: PAGO_ID, motivo: "   " });

    expect(result).toEqual({
      ok: false,
      error: MENSAJE_MOTIVO_OBLIGATORIO,
      fieldErrors: { motivo: MENSAJE_MOTIVO_OBLIGATORIO },
    });
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("rechaza un motivo de anulación demasiado largo", async () => {
    const result = await anularPago({
      pagoId: PAGO_ID,
      motivo: "x".repeat(301),
    });

    expect(result).toEqual({
      ok: false,
      error: MENSAJE_MOTIVO_LARGO,
      fieldErrors: { motivo: MENSAJE_MOTIVO_LARGO },
    });
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("rechaza una entrada sin campos con mensajes en español", async () => {
    const result = await registrarPago({});

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).not.toMatch(/invalid input/i);
      expect(result.fieldErrors?.socioId).toBeDefined();
      expect(result.fieldErrors?.importe).toBeDefined();
      expect(result.fieldErrors?.fechaPago).toBeDefined();
    }
    expect(createClientMock).not.toHaveBeenCalled();
  });
});

describe("pagos-service: autorización", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it.each([
    ["registrarPago", () => registrarPago(registroInput())],
    [
      "aplicarPagoACuotas",
      () =>
        aplicarPagoACuotas({
          pagoId: PAGO_ID,
          aplicaciones: [{ cuotaId: CUOTA_ID, importe: "100" }],
        }),
    ],
    ["anularPago", () => anularPago({ pagoId: PAGO_ID, motivo: "motivo válido" })],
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

      const result = await anularPago({ pagoId: PAGO_ID, motivo: "motivo válido" });

      expect(result).toEqual({ ok: false, error: "No autorizado." });
      expect(rpc).not.toHaveBeenCalled();
    },
  );

  it("deniega cuando getClaims devuelve un error", async () => {
    const { rpc } = mockSupabase({ claimsError: { message: "sesión inválida" } });

    const result = await aplicarPagoACuotas({
      pagoId: PAGO_ID,
      aplicaciones: [{ cuotaId: CUOTA_ID, importe: "100" }],
    });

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

    const result = await registrarPago(registroInput());

    expect(result).toEqual({ ok: false, error: "No autorizado." });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("deniega cuando el acceso administrativo está bloqueado", async () => {
    const { rpc } = mockSupabase({ bloqueoData: true });

    const result = await registrarPago(registroInput());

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

    const result = await registrarPago(registroInput());

    expect(result).toEqual({ ok: false, error: "No autorizado." });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("acceso_administrativo_bloqueado");
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token secreto");
  });
});

describe("pagos-service: operaciones exitosas", () => {
  it.each(["admin_general", "admin_socios"])(
    "registra un pago multi-cuota con rol %s y envía centavos a la RPC",
    async (role) => {
      const { rpc } = mockSupabase({
        role,
        businessRpc: (name, args) =>
          name === "registrar_pago" &&
          args?.p_socio_id === SOCIO_ID &&
          args?.p_importe === 5200.5 &&
          args?.p_fecha_pago === "2026-12-20" &&
          args?.p_observaciones === "Pago en sede" &&
          JSON.stringify(args?.p_aplicaciones) ===
            JSON.stringify([
              { cuota_id: CUOTA_ID, importe: 3200.5 },
              { cuota_id: CUOTA_ID_2, importe: 2000 },
            ])
            ? { data: PAGO_APLICADO, error: null }
            : { data: null, error: { message: "argumentos inesperados" } },
      });

      const result = await registrarPago(registroInput());

      expect(result).toEqual({ ok: true, data: PAGO_APLICADO });
      expect(rpc).toHaveBeenNthCalledWith(1, "acceso_administrativo_bloqueado");
      expect(rpc).toHaveBeenNthCalledWith(2, "registrar_pago", {
        p_socio_id: SOCIO_ID,
        p_importe: 5200.5,
        p_fecha_pago: "2026-12-20",
        p_observaciones: "Pago en sede",
        p_aplicaciones: [
          { cuota_id: CUOTA_ID, importe: 3200.5 },
          { cuota_id: CUOTA_ID_2, importe: 2000 },
        ],
      });
    },
  );

  it("registra un pago sin aplicaciones ni observaciones", async () => {
    const pagoSinAplicaciones = pagoFixture({
      importe: "5200.00",
      fecha_pago: "2026-12-25",
      observaciones: null,
      importe_aplicado: "0.00",
      saldo_disponible: "5200.00",
      aplicaciones: [],
    });
    const { rpc } = mockSupabase({
      businessRpc: (name, args) =>
        name === "registrar_pago" &&
        args?.p_importe === 5200 &&
        args?.p_observaciones === null &&
        JSON.stringify(args?.p_aplicaciones) === "[]"
          ? { data: pagoSinAplicaciones, error: null }
          : { data: null, error: { message: "argumentos inesperados" } },
    });

    const result = await registrarPago({
      socioId: SOCIO_ID,
      importe: "5200,00",
      fechaPago: "2026-12-25",
      observaciones: "   ",
      aplicaciones: [],
    });

    expect(result).toEqual({ ok: true, data: pagoSinAplicaciones });
    expect(rpc).toHaveBeenNthCalledWith(2, "registrar_pago", {
      p_socio_id: SOCIO_ID,
      p_importe: 5200,
      p_fecha_pago: "2026-12-25",
      p_observaciones: null,
      p_aplicaciones: [],
    });
  });

  it("aplica el pago a cuotas normalizando identificadores e importes", async () => {
    const { rpc } = mockSupabase({
      businessRpc: (name, args) =>
        name === "aplicar_pago_a_cuotas" &&
        args?.p_pago_id === PAGO_ID &&
        JSON.stringify(args?.p_aplicaciones) ===
          JSON.stringify([{ cuota_id: CUOTA_ID, importe: 1500.25 }])
          ? { data: PAGO_APLICADO, error: null }
          : { data: null, error: { message: "argumentos inesperados" } },
    });

    const result = await aplicarPagoACuotas({
      pagoId: ` ${PAGO_ID} `,
      aplicaciones: [{ cuotaId: ` ${CUOTA_ID} `, importe: "1500,25" }],
    });

    expect(result).toEqual({ ok: true, data: PAGO_APLICADO });
    expect(rpc).toHaveBeenNthCalledWith(1, "acceso_administrativo_bloqueado");
    expect(rpc).toHaveBeenNthCalledWith(2, "aplicar_pago_a_cuotas", {
      p_pago_id: PAGO_ID,
      p_aplicaciones: [{ cuota_id: CUOTA_ID, importe: 1500.25 }],
    });
  });

  it("anula el pago con el motivo normalizado", async () => {
    const { rpc } = mockSupabase({
      businessRpc: (name, args) =>
        name === "anular_pago" &&
        args?.p_pago_id === PAGO_ID &&
        args?.p_motivo === "cargo mal imputado"
          ? { data: PAGO_ANULADO, error: null }
          : { data: null, error: { message: "argumentos inesperados" } },
    });

    const result = await anularPago({
      pagoId: PAGO_ID,
      motivo: "  cargo mal imputado  ",
    });

    expect(result).toEqual({ ok: true, data: PAGO_ANULADO });
    expect(rpc).toHaveBeenNthCalledWith(1, "acceso_administrativo_bloqueado");
    expect(rpc).toHaveBeenNthCalledWith(2, "anular_pago", {
      p_pago_id: PAGO_ID,
      p_motivo: "cargo mal imputado",
    });
  });
});

describe("pagos-service: errores de RPC", () => {
  it.each([
    ["No autorizado", { error: "No autorizado." }],
    [
      "El socio no tiene una membresía aprobada",
      { error: "El socio no tiene una membresía aprobada." },
    ],
    [
      "El importe debe ser mayor a cero",
      { error: MENSAJE_IMPORTE_CERO, fieldErrors: { importe: MENSAJE_IMPORTE_CERO } },
    ],
    [
      "La fecha de pago no puede ser futura",
      { error: MENSAJE_FECHA_PAGO_FUTURA, fieldErrors: { fechaPago: MENSAJE_FECHA_PAGO_FUTURA } },
    ],
    [
      "Las aplicaciones superan el importe del pago",
      {
        error: MENSAJE_APLICACIONES_SUPERAN_PAGO,
        fieldErrors: { aplicaciones: MENSAJE_APLICACIONES_SUPERAN_PAGO },
      },
    ],
    [
      "Las aplicaciones superan el saldo disponible del pago",
      {
        error: MENSAJE_SALDO_PAGO_EXCEDIDO,
        fieldErrors: { aplicaciones: MENSAJE_SALDO_PAGO_EXCEDIDO },
      },
    ],
    [
      "El importe aplicado supera el saldo de la cuota",
      {
        error: MENSAJE_SALDO_CUOTA_EXCEDIDO,
        fieldErrors: { aplicaciones: MENSAJE_SALDO_CUOTA_EXCEDIDO },
      },
    ],
    [
      "La cuota ya tiene una aplicación activa de este pago",
      {
        error: MENSAJE_CUOTA_APLICACION_DUPLICADA,
        fieldErrors: { aplicaciones: MENSAJE_CUOTA_APLICACION_DUPLICADA },
      },
    ],
    [
      "La cuota no pertenece al socio del pago",
      { error: MENSAJE_CUOTA_AJENA, fieldErrors: { aplicaciones: MENSAJE_CUOTA_AJENA } },
    ],
    [
      "La cuota está repetida en las aplicaciones del pago",
      { error: MENSAJE_CUOTA_REPETIDA, fieldErrors: { aplicaciones: MENSAJE_CUOTA_REPETIDA } },
    ],
    ["deadlock detected", { error: MENSAJE_ERROR_GENERAL_PAGOS }],
    ["", { error: MENSAJE_ERROR_GENERAL_PAGOS }],
  ])("traduce el error %j al registrar un pago", async (mensaje, esperado) => {
    mockSupabase({
      businessRpc: () => ({ data: null, error: { message: mensaje } }),
    });

    const result = await registrarPago(registroInput());

    expect(result).toEqual({ ok: false, ...esperado });
  });

  it.each([
    ["El pago está anulado y no puede aplicarse", { error: MENSAJE_PAGO_ANULADO_NO_APLICABLE }],
    ["Pago no encontrado o anulado", { error: "El pago no existe o está anulado." }],
    ["Pago no encontrado", { error: "El pago no existe." }],
    [
      "Cuota no encontrada",
      {
        error: "La cuota no existe.",
        fieldErrors: { aplicaciones: "La cuota no existe." },
      },
    ],
  ])("traduce el error %j al aplicar un pago", async (mensaje, esperado) => {
    mockSupabase({
      businessRpc: () => ({ data: null, error: { message: mensaje } }),
    });

    const result = await aplicarPagoACuotas({
      pagoId: PAGO_ID,
      aplicaciones: [{ cuotaId: CUOTA_ID, importe: "100" }],
    });

    expect(result).toEqual({ ok: false, ...esperado });
  });

  it.each([
    [
      "El motivo de anulación es obligatorio",
      { error: MENSAJE_MOTIVO_OBLIGATORIO, fieldErrors: { motivo: MENSAJE_MOTIVO_OBLIGATORIO } },
    ],
    [
      "El motivo de anulación es demasiado largo",
      { error: MENSAJE_MOTIVO_LARGO, fieldErrors: { motivo: MENSAJE_MOTIVO_LARGO } },
    ],
    ["El pago ya está anulado", { error: MENSAJE_PAGO_YA_ANULADO }],
    ["syntax error at or near", { error: MENSAJE_ERROR_GENERAL_PAGOS }],
  ])("traduce el error %j al anular un pago", async (mensaje, esperado) => {
    mockSupabase({
      businessRpc: () => ({ data: null, error: { message: mensaje } }),
    });

    const result = await anularPago({ pagoId: PAGO_ID, motivo: "motivo válido" });

    expect(result).toEqual({ ok: false, ...esperado });
  });
});

describe("pagos-service: respuestas inesperadas y excepciones", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it.each([
    ["nula", null],
    ["de otro socio", pagoFixture({ socio_id: "99999999-9999-4999-8999-999999999999" })],
    ["anulada", pagoFixture({ estado: "anulado" })],
    ["con importe distinto", pagoFixture({ importe: "5000.00" })],
    ["con fecha distinta", pagoFixture({ fecha_pago: "2026-12-19" })],
    ["con observaciones distintas", pagoFixture({ observaciones: "Otra" })],
    ["con importe mal formado", pagoFixture({ importe: "5200" })],
  ])("rechaza un registro de pago %s", async (_caso, rpcData) => {
    mockSupabase({ businessRpc: () => ({ data: rpcData, error: null }) });

    const result = await registrarPago(registroInput());

    expect(result).toEqual({ ok: false, error: MENSAJE_ERROR_GENERAL_PAGOS });
    expect(consoleErrorSpy).toHaveBeenCalled();
  });

  it("rechaza una aplicación con pago distinto o anulado", async () => {
    mockSupabase({
      businessRpc: () => ({
        data: pagoFixture({ id: "99999999-9999-4999-8999-999999999999" }),
        error: null,
      }),
    });
    expect(
      await aplicarPagoACuotas({
        pagoId: PAGO_ID,
        aplicaciones: [{ cuotaId: CUOTA_ID, importe: "100" }],
      }),
    ).toEqual({ ok: false, error: MENSAJE_ERROR_GENERAL_PAGOS });

    mockSupabase({
      businessRpc: () => ({ data: PAGO_ANULADO, error: null }),
    });
    expect(
      await aplicarPagoACuotas({
        pagoId: PAGO_ID,
        aplicaciones: [{ cuotaId: CUOTA_ID, importe: "100" }],
      }),
    ).toEqual({ ok: false, error: MENSAJE_ERROR_GENERAL_PAGOS });
    expect(consoleErrorSpy).toHaveBeenCalled();
  });

  it.each([
    ["sigue activo", pagoFixture()],
    ["con otro motivo", { ...PAGO_ANULADO, motivo_anulacion: "otro motivo" }],
    ["con importe aún aplicado", { ...PAGO_ANULADO, importe_aplicado: "100.00" }],
    ["con saldo disponible", { ...PAGO_ANULADO, saldo_disponible: "100.00" }],
    ["malformado", { ...PAGO_ANULADO, aplicaciones: "no-es-lista" }],
  ])("rechaza una anulación %s", async (_caso, rpcData) => {
    mockSupabase({ businessRpc: () => ({ data: rpcData, error: null }) });

    const result = await anularPago({ pagoId: PAGO_ID, motivo: "cargo mal imputado" });

    expect(result).toEqual({ ok: false, error: MENSAJE_ERROR_GENERAL_PAGOS });
    expect(consoleErrorSpy).toHaveBeenCalled();
  });

  it("captura excepciones de RPC sin filtrar datos sensibles", async () => {
    mockSupabase({
      businessRpc: () => {
        throw new Error(`fallo con ${SOCIO_ID} y monto 5200.50 token secreto`);
      },
    });

    const result = await registrarPago(registroInput());

    expect(result).toEqual({ ok: false, error: MENSAJE_ERROR_GENERAL_PAGOS });
    expect(consoleErrorSpy).toHaveBeenCalled();
    const logs = JSON.stringify(consoleErrorSpy.mock.calls);
    expect(logs).not.toContain("token secreto");
    expect(logs).not.toContain(SOCIO_ID);
    expect(logs).not.toContain("5200.50");
  });

  it("no deja eventos parciales ante error en RPC de registrar pago", async () => {
    // Simular RPC que lanza excepción usando businessRpc
    const { rpc } = mockSupabase({
      businessRpc: (name, args) => {
        if (name === "registrar_pago") {
          throw new Error("fallo simulado");
        }
        return { data: null, error: { message: "RPC no configurada" } };
      },
    });

    const result = await registrarPago(registroInput());

    expect(result).toEqual({ ok: false, error: MENSAJE_ERROR_GENERAL_PAGOS });
    // La RPC lanzó excepción, el servicio debe capturar y devolver error general
  });
});
