import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MENSAJE_IDENTIFICADOR_INVALIDO } from "@/lib/validation/identificadores";
import { MENSAJE_IMPORTE_CERO } from "@/lib/validation/montos";
import {
  MAX_APLICACIONES_PAGO,
  MAX_MOTIVO_ANULACION,
  MAX_OBSERVACIONES_PAGO,
  MENSAJE_APLICACIONES_MAXIMO,
  MENSAJE_APLICACIONES_OBLIGATORIAS,
  MENSAJE_APLICACIONES_SUPERAN_PAGO,
  MENSAJE_CUOTA_REPETIDA,
  MENSAJE_FECHA_PAGO_FUTURA,
  MENSAJE_FECHA_PAGO_INVALIDA,
  MENSAJE_FECHA_PAGO_OBLIGATORIA,
  MENSAJE_MOTIVO_LARGO,
  MENSAJE_MOTIVO_OBLIGATORIO,
  MENSAJE_OBSERVACIONES_LARGO,
  anularPagoSchema,
  aplicarPagoSchema,
  registrarPagoSchema,
} from "./pagos-schema";

const SOCIO_ID = "11111111-1111-4111-8111-111111111111";
const PAGO_ID = "22222222-2222-4222-8222-222222222222";
const CUOTA_ID = "33333333-3333-4333-8333-333333333333";
const CUOTA_ID_2 = "44444444-4444-4444-8444-444444444444";

function pagoInput(overrides: Record<string, unknown> = {}) {
  return {
    socioId: SOCIO_ID,
    importe: "5200,50",
    fechaPago: "2026-12-20",
    observaciones: "",
    aplicaciones: [],
    ...overrides,
  };
}

describe("pagos: fechas y datos generales", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-25T15:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("normaliza importe, observaciones y aplicaciones por defecto", () => {
    const result = registrarPagoSchema.safeParse(pagoInput());

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.importe).toBe(520_050);
      expect(result.data.observaciones).toBeNull();
      expect(result.data.aplicaciones).toEqual([]);
      expect(result.data.fechaPago).toBe("2026-12-20");
    }
  });

  it("recorta observaciones y convierte un texto vacío en null", () => {
    const conTexto = registrarPagoSchema.safeParse(
      pagoInput({ observaciones: "  Pago en sede  " }),
    );
    expect(conTexto.success).toBe(true);
    if (conTexto.success) {
      expect(conTexto.data.observaciones).toBe("Pago en sede");
    }

    const vacio = registrarPagoSchema.safeParse(pagoInput({ observaciones: "   " }));
    expect(vacio.success).toBe(true);
    if (vacio.success) {
      expect(vacio.data.observaciones).toBeNull();
    }
  });

  it("rechaza un importe cero", () => {
    const result = registrarPagoSchema.safeParse(pagoInput({ importe: "0" }));

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(["importe"]);
      expect(result.error.issues[0]?.message).toBe(MENSAJE_IMPORTE_CERO);
    }
  });

  it("rechaza observaciones demasiado largas", () => {
    const result = registrarPagoSchema.safeParse(
      pagoInput({ observaciones: "x".repeat(MAX_OBSERVACIONES_PAGO + 1) }),
    );

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(["observaciones"]);
      expect(result.error.issues[0]?.message).toBe(MENSAJE_OBSERVACIONES_LARGO);
    }
  });

  it("acepta la fecha de hoy en el club y rechaza fechas futuras", () => {
    const hoy = registrarPagoSchema.safeParse(pagoInput({ fechaPago: "2026-12-25" }));
    expect(hoy.success).toBe(true);

    const futura = registrarPagoSchema.safeParse(pagoInput({ fechaPago: "2026-12-26" }));
    expect(futura.success).toBe(false);
    if (!futura.success) {
      expect(futura.error.issues[0]?.path).toEqual(["fechaPago"]);
      expect(futura.error.issues[0]?.message).toBe(MENSAJE_FECHA_PAGO_FUTURA);
    }
  });

  it("evalúa la fecha futura con la zona America/Argentina/Buenos_Aires", () => {
    vi.setSystemTime(new Date("2026-12-26T01:00:00.000Z")); // 22:00 del 25/12 en el club

    expect(registrarPagoSchema.safeParse(pagoInput({ fechaPago: "2026-12-25" })).success).toBe(
      true,
    );
    expect(registrarPagoSchema.safeParse(pagoInput({ fechaPago: "2026-12-26" })).success).toBe(
      false,
    );
  });

  it.each([
    ["", MENSAJE_FECHA_PAGO_OBLIGATORIA],
    ["2026-02-30", MENSAJE_FECHA_PAGO_INVALIDA],
    ["1999-12-31", MENSAJE_FECHA_PAGO_INVALIDA],
    ["20-12-2026", MENSAJE_FECHA_PAGO_INVALIDA],
  ])("rechaza la fecha %j con %s", (fechaPago, mensaje) => {
    const result = registrarPagoSchema.safeParse(pagoInput({ fechaPago }));

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(["fechaPago"]);
      expect(result.error.issues[0]?.message).toBe(mensaje);
    }
  });
});

describe("pagos: aplicaciones", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-25T15:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("normaliza importes de varias cuotas", () => {
    const result = registrarPagoSchema.safeParse(
      pagoInput({
        importe: "6000",
        aplicaciones: [
          { cuotaId: CUOTA_ID, importe: "3199,50" },
          { cuotaId: CUOTA_ID_2, importe: "2800.50" },
        ],
      }),
    );

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.aplicaciones).toEqual([
        { cuotaId: CUOTA_ID, importe: 319_950 },
        { cuotaId: CUOTA_ID_2, importe: 280_050 },
      ]);
    }
  });

  it("rechaza una cuota repetida en las aplicaciones", () => {
    const result = registrarPagoSchema.safeParse(
      pagoInput({
        importe: "1000",
        aplicaciones: [
          { cuotaId: CUOTA_ID, importe: "100" },
          { cuotaId: CUOTA_ID, importe: "200" },
        ],
      }),
    );

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(["aplicaciones", 1, "cuotaId"]);
      expect(result.error.issues[0]?.message).toBe(MENSAJE_CUOTA_REPETIDA);
    }
  });

  it("permite aplicar exactamente el importe del pago y rechaza superarlo", () => {
    const exacto = registrarPagoSchema.safeParse(
      pagoInput({
        importe: "100",
        aplicaciones: [{ cuotaId: CUOTA_ID, importe: "100" }],
      }),
    );
    expect(exacto.success).toBe(true);

    const excedido = registrarPagoSchema.safeParse(
      pagoInput({
        importe: "100",
        aplicaciones: [{ cuotaId: CUOTA_ID, importe: "100.01" }],
      }),
    );
    expect(excedido.success).toBe(false);
    if (!excedido.success) {
      expect(excedido.error.issues[0]?.path).toEqual(["aplicaciones"]);
      expect(excedido.error.issues[0]?.message).toBe(MENSAJE_APLICACIONES_SUPERAN_PAGO);
    }
  });

  it("limita la cantidad de aplicaciones por pago", () => {
    const aplicaciones = Array.from({ length: MAX_APLICACIONES_PAGO + 1 }, (_, indice) => ({
      cuotaId: `55555555-5555-4555-8555-${String(indice + 1).padStart(12, "0")}`,
      importe: "1",
    }));

    const result = registrarPagoSchema.safeParse(pagoInput({ importe: "201", aplicaciones }));

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(["aplicaciones"]);
      expect(result.error.issues[0]?.message).toBe(MENSAJE_APLICACIONES_MAXIMO);
    }
  });
});

describe("aplicarPagoSchema y anularPagoSchema", () => {
  it("exige al menos una cuota al aplicar un pago", () => {
    const result = aplicarPagoSchema.safeParse({ pagoId: PAGO_ID, aplicaciones: [] });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(["aplicaciones"]);
      expect(result.error.issues[0]?.message).toBe(MENSAJE_APLICACIONES_OBLIGATORIAS);
    }
  });

  it("rechaza cuotas repetidas al aplicar un pago", () => {
    const result = aplicarPagoSchema.safeParse({
      pagoId: PAGO_ID,
      aplicaciones: [
        { cuotaId: CUOTA_ID, importe: "100" },
        { cuotaId: CUOTA_ID, importe: "50" },
      ],
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe(MENSAJE_CUOTA_REPETIDA);
    }
  });

  it("rechaza un pago inválido al aplicar", () => {
    const result = aplicarPagoSchema.safeParse({
      pagoId: "invalido",
      aplicaciones: [{ cuotaId: CUOTA_ID, importe: "100" }],
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(["pagoId"]);
      expect(result.error.issues[0]?.message).toBe(MENSAJE_IDENTIFICADOR_INVALIDO);
    }
  });

  it("normaliza y valida el motivo de anulación", () => {
    const valido = anularPagoSchema.safeParse({
      pagoId: PAGO_ID,
      motivo: "  cargo mal imputado  ",
    });
    expect(valido.success).toBe(true);
    if (valido.success) {
      expect(valido.data.motivo).toBe("cargo mal imputado");
    }

    const vacio = anularPagoSchema.safeParse({ pagoId: PAGO_ID, motivo: "   " });
    expect(vacio.success).toBe(false);
    if (!vacio.success) {
      expect(vacio.error.issues[0]?.path).toEqual(["motivo"]);
      expect(vacio.error.issues[0]?.message).toBe(MENSAJE_MOTIVO_OBLIGATORIO);
    }

    const largo = anularPagoSchema.safeParse({
      pagoId: PAGO_ID,
      motivo: "x".repeat(MAX_MOTIVO_ANULACION + 1),
    });
    expect(largo.success).toBe(false);
    if (!largo.success) {
      expect(largo.error.issues[0]?.message).toBe(MENSAJE_MOTIVO_LARGO);
    }
  });

  it("rechaza un pago inválido al anular", () => {
    const result = anularPagoSchema.safeParse({ pagoId: "x", motivo: "motivo" });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(["pagoId"]);
    }
  });
});
