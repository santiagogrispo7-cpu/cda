import { describe, expect, it } from "vitest";
import {
  CONFIRMACION_MEMBRESIA_OBLIGATORIA,
  MOTIVO_MEMBRESIA_LARGO,
  MOTIVO_MEMBRESIA_OBLIGATORIO,
  cambiarEstadoMembresiaSchema,
} from "./membresia-schema";

const SOCIO_ID = "11111111-1111-4111-8111-111111111111";

function parse(overrides: Partial<Record<string, unknown>> = {}) {
  return cambiarEstadoMembresiaSchema.safeParse({
    socioId: SOCIO_ID,
    estado: "inactiva",
    motivo: "Decisión de la comisión directiva",
    confirmado: true,
    ...overrides,
  });
}

describe("cambiarEstadoMembresiaSchema", () => {
  it("acepta activar sin motivo y sin confirmación", () => {
    const result = parse({ estado: "activa", motivo: "", confirmado: false });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.motivo).toBe("");
    }
  });

  it("acepta activar con motivo opcional y lo normaliza", () => {
    const result = parse({ estado: "activa", motivo: "  regularización  ", confirmado: false });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.motivo).toBe("regularización");
    }
  });

  it.each(["inactiva", "baja"] as const)(
    "exige motivo y confirmación para %s",
    (estado) => {
      const sinDatos = parse({ estado, motivo: "   ", confirmado: false });

      expect(sinDatos.success).toBe(false);
      if (!sinDatos.success) {
        expect(sinDatos.error.issues).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ path: ["motivo"], message: MOTIVO_MEMBRESIA_OBLIGATORIO }),
            expect.objectContaining({
              path: ["confirmado"],
              message: CONFIRMACION_MEMBRESIA_OBLIGATORIA,
            }),
          ]),
        );
      }
    },
  );

  it("exige confirmación explícita aunque haya motivo", () => {
    const result = parse({ estado: "baja", motivo: "Baja solicitada", confirmado: false });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues).toEqual([
        expect.objectContaining({
          path: ["confirmado"],
          message: CONFIRMACION_MEMBRESIA_OBLIGATORIA,
        }),
      ]);
    }
  });

  it("rechaza motivos mayores a 300 caracteres", () => {
    const result = parse({ motivo: "x".repeat(301) });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues).toEqual([
        expect.objectContaining({ path: ["motivo"], message: MOTIVO_MEMBRESIA_LARGO }),
      ]);
    }
  });

  it("rechaza un socio inválido o un estado desconocido", () => {
    expect(parse({ socioId: "no-es-uuid" }).success).toBe(false);
    expect(parse({ estado: "aprobada" }).success).toBe(false);
  });
});
