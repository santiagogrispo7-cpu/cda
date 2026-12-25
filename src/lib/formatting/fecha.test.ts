import { describe, expect, it } from "vitest";
import { formatearFecha, formatearFechaHora } from "./fecha";

describe("formato de fechas", () => {
  it("formatea fechas sin hora sin aplicar zona horaria", () => {
    expect(formatearFecha("1990-01-01")).toBe("01/01/1990");
    expect(formatearFecha("2026-12-31")).toBe("31/12/2026");
  });

  it("formatea timestamps en hora argentina", () => {
    expect(formatearFecha("2026-12-20T12:00:00.000Z")).toBe("20/12/2026");
    expect(formatearFechaHora("2026-12-20T12:00:00.000Z")).toBe("20/12/2026, 09:00");
  });

  it("devuelve un guion para valores vacíos y conserva valores inválidos", () => {
    expect(formatearFecha(null)).toBe("—");
    expect(formatearFechaHora(undefined)).toBe("—");
    expect(formatearFecha("no-es-fecha")).toBe("no-es-fecha");
  });
});
