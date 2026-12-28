import { describe, expect, it } from "vitest";
import { calcularEstadoCuota, calcularFechasCuota, calcularSaldoCuota } from "./calculo-cuota";

const IMPORTE = 520_000;
const GRACIA = "2026-01-15";

describe("calcularEstadoCuota", () => {
  it("marca pagada cuando lo pagado cubre el importe, aunque haya vencido", () => {
    expect(
      calcularEstadoCuota({
        importeCentavos: 520_000,
        pagadoCentavos: 520_000,
        fechaGraciaHasta: GRACIA,
        fechaReferencia: "2026-02-01",
      }),
    ).toBe("pagada");
    expect(
      calcularEstadoCuota({
        importeCentavos: 520_000,
        pagadoCentavos: 600_000,
        fechaGraciaHasta: GRACIA,
        fechaReferencia: "2026-02-01",
      }),
    ).toBe("pagada");
  });

  it("mantiene pendiente hasta el día 15 inclusive", () => {
    expect(
      calcularEstadoCuota({
        importeCentavos: 520_000,
        pagadoCentavos: 0,
        fechaGraciaHasta: GRACIA,
        fechaReferencia: "2026-01-10",
      }),
    ).toBe("pendiente");
    expect(
      calcularEstadoCuota({
        importeCentavos: 520_000,
        pagadoCentavos: 0,
        fechaGraciaHasta: GRACIA,
        fechaReferencia: "2026-01-15",
      }),
    ).toBe("pendiente");
  });

  it("marca vencida a partir del día 16 cuando no hay pagos", () => {
    expect(
      calcularEstadoCuota({
        importeCentavos: 520_000,
        pagadoCentavos: 0,
        fechaGraciaHasta: GRACIA,
        fechaReferencia: "2026-01-16",
      }),
    ).toBe("vencida");
    expect(
      calcularEstadoCuota({
        importeCentavos: 520_000,
        pagadoCentavos: 0,
        fechaGraciaHasta: GRACIA,
        fechaReferencia: "2026-03-31",
      }),
    ).toBe("vencida");
  });

  it("pago incompleto dentro de la gracia → pendiente", () => {
    expect(
      calcularEstadoCuota({
        importeCentavos: 520_000,
        pagadoCentavos: 1,
        fechaGraciaHasta: GRACIA,
        fechaReferencia: "2026-01-10",
      }),
    ).toBe("pendiente");
    expect(
      calcularEstadoCuota({
        importeCentavos: 520_000,
        pagadoCentavos: 519_999,
        fechaGraciaHasta: GRACIA,
        fechaReferencia: "2026-01-10",
      }),
    ).toBe("pendiente");
  });

  it("pago incompleto después de la gracia → vencida", () => {
    expect(
      calcularEstadoCuota({
        importeCentavos: 520_000,
        pagadoCentavos: 1,
        fechaGraciaHasta: GRACIA,
        fechaReferencia: "2026-02-01",
      }),
    ).toBe("vencida");
    expect(
      calcularEstadoCuota({
        importeCentavos: 520_000,
        pagadoCentavos: 519_999,
        fechaGraciaHasta: GRACIA,
        fechaReferencia: "2026-02-01",
      }),
    ).toBe("vencida");
  });

  it("rechaza importes que no sean centavos enteros válidos", () => {
    const base = {
      importeCentavos: IMPORTE,
      pagadoCentavos: 0,
      fechaGraciaHasta: GRACIA,
      fechaReferencia: "2026-01-10",
    };

    expect(() => calcularEstadoCuota({ ...base, importeCentavos: 0 })).toThrow(RangeError);
    expect(() => calcularEstadoCuota({ ...base, importeCentavos: -1 })).toThrow(RangeError);
    expect(() => calcularEstadoCuota({ ...base, importeCentavos: 10.5 })).toThrow(RangeError);
    expect(() => calcularEstadoCuota({ ...base, pagadoCentavos: -1 })).toThrow(RangeError);
    expect(() => calcularEstadoCuota({ ...base, pagadoCentavos: 0.5 })).toThrow(RangeError);
  });
});

describe("calcularSaldoCuota", () => {
  it("calcula saldo en centavos sin saldos negativos", () => {
    expect(calcularSaldoCuota(520_000, 0)).toBe(520_000);
    expect(calcularSaldoCuota(520_000, 200_050)).toBe(319_950);
    expect(calcularSaldoCuota(520_000, 520_000)).toBe(0);
    expect(calcularSaldoCuota(520_000, 600_000)).toBe(0);
  });

  it("rechaza importes inválidos", () => {
    expect(() => calcularSaldoCuota(0, 0)).toThrow(RangeError);
    expect(() => calcularSaldoCuota(100, -1)).toThrow(RangeError);
    expect(() => calcularSaldoCuota(100.5, 0)).toThrow(RangeError);
  });
});

describe("calcularFechasCuota", () => {
  it("fija vencimiento el día 10 y gracia hasta el día 15 inclusive", () => {
    expect(calcularFechasCuota("2026-12")).toEqual({
      fechaVencimiento: "2026-12-10",
      fechaGraciaHasta: "2026-12-15",
    });
    expect(calcularFechasCuota("2027-02")).toEqual({
      fechaVencimiento: "2027-02-10",
      fechaGraciaHasta: "2027-02-15",
    });
  });

  it.each(["2026-1", "2026-13", "2026-00", "1999-12", "2026-12-01", "", "abc"])(
    "devuelve null para el período inválido %j",
    (periodo) => {
      expect(calcularFechasCuota(periodo)).toBeNull();
    },
  );
});