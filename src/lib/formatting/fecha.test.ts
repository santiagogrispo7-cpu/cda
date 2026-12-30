import { describe, expect, it } from "vitest";
import {
  fechaActualClubISO,
  fechaHoraLocalClubAIso,
  formatearFecha,
  formatearFechaHora,
  isoAFechaHoraLocalClub,
} from "./fecha";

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

  it("calcula la fecha actual del club en America/Argentina/Buenos_Aires", () => {
    expect(fechaActualClubISO(new Date("2026-12-25T02:30:00.000Z"))).toBe("2026-12-24");
    expect(fechaActualClubISO(new Date("2026-12-25T03:00:00.000Z"))).toBe("2026-12-25");
  });

  it("convierte datetime-local de la hora del club a ISO UTC", () => {
    expect(fechaHoraLocalClubAIso("2026-12-29T18:00")).toBe("2026-12-29T21:00:00.000Z");
    expect(fechaHoraLocalClubAIso("2026-12-31T23:59")).toBe("2027-01-01T02:59:00.000Z");
    expect(fechaHoraLocalClubAIso("2026-01-01T00:00")).toBe("2026-01-01T03:00:00.000Z");
  });

  it("rechaza datetime-local inválidos", () => {
    for (const valor of [
      null,
      undefined,
      "",
      "2026-12-29",
      "2026-12-29 18:00",
      "2026-12-29T24:00",
      "2026-12-29T18:60",
      "2025-02-29T10:00",
      "2026-13-01T10:00",
      "no-es-fecha",
    ]) {
      expect(fechaHoraLocalClubAIso(valor)).toBeNull();
    }
  });

  it("convierte ISO UTC al valor local del club para datetime-local", () => {
    expect(isoAFechaHoraLocalClub("2026-12-29T21:00:00.000Z")).toBe("2026-12-29T18:00");
    expect(isoAFechaHoraLocalClub("2027-01-01T02:59:00+00:00")).toBe("2026-12-31T23:59");
    expect(isoAFechaHoraLocalClub(null)).toBe("");
    expect(isoAFechaHoraLocalClub("no-es-fecha")).toBe("");
  });
});
