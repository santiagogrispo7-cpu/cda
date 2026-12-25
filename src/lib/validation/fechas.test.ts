import { describe, expect, it } from "vitest";
import { esFechaCalendarioValida, fechaISOOutputSchema } from "./fechas";

describe("fechas ISO", () => {
  it("acepta fechas calendario reales, incluidas las del año bisiesto", () => {
    expect(esFechaCalendarioValida("2026-12-25")).toBe(true);
    expect(esFechaCalendarioValida("2024-02-29")).toBe(true);
    expect(esFechaCalendarioValida("2000-01-01")).toBe(true);
  });

  it.each([
    "2025-02-29",
    "2026-04-31",
    "2026-13-01",
    "2026-00-10",
    "2026-12-00",
    "2026-1-1",
    "25/12/2026",
    "2026-12-25T00:00:00Z",
    "",
  ])("rechaza %j", (valor) => {
    expect(esFechaCalendarioValida(valor)).toBe(false);
  });

  it("fechaISOOutputSchema valida formato y calendario", () => {
    expect(fechaISOOutputSchema.safeParse("2026-12-25").success).toBe(true);
    expect(fechaISOOutputSchema.safeParse("2025-02-29").success).toBe(false);
  });
});
