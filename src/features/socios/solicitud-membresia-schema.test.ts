import { describe, expect, it } from "vitest";
import { extractFieldErrors, solicitudMembresiaSchema } from "./solicitud-membresia-schema";

const validSolicitud = {
  dni: "30.123.456",
  nombre: "  Ana María ",
  apellido: "O'Connor",
  fechaNacimiento: "1990-05-10",
  telefono: "+54 (11) 2345-6789",
};

describe("solicitudMembresiaSchema", () => {
  it("acepta datos personales válidos y normaliza DNI y espacios", () => {
    const result = solicitudMembresiaSchema.safeParse(validSolicitud);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({
        dni: "30123456",
        nombre: "Ana María",
        apellido: "O'Connor",
        fechaNacimiento: "1990-05-10",
        telefono: "+54 (11) 2345-6789",
      });
    }
  });

  it("rechaza un DNI inválido", () => {
    const result = solicitudMembresiaSchema.safeParse({ ...validSolicitud, dni: "12345" });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(extractFieldErrors(result.error).dni).toBe(
        "Ingresá un DNI válido (7 u 8 dígitos).",
      );
    }
  });

  it("rechaza fechas de nacimiento futuras o inexistentes", () => {
    const futura = solicitudMembresiaSchema.safeParse({
      ...validSolicitud,
      fechaNacimiento: "2999-01-01",
    });
    const inexistente = solicitudMembresiaSchema.safeParse({
      ...validSolicitud,
      fechaNacimiento: "2020-02-30",
    });

    expect(futura.success).toBe(false);
    expect(inexistente.success).toBe(false);
  });

  it("rechaza un teléfono inválido", () => {
    const result = solicitudMembresiaSchema.safeParse({
      ...validSolicitud,
      telefono: "123",
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(extractFieldErrors(result.error).telefono).toBe("Ingresá un teléfono válido.");
    }
  });

  it("rechaza nombre y apellido con caracteres no permitidos", () => {
    const result = solicitudMembresiaSchema.safeParse({
      ...validSolicitud,
      nombre: "Ana123",
      apellido: "Pérez!",
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      const errors = extractFieldErrors(result.error);
      expect(errors.nombre).toBe("Ingresá un nombre válido.");
      expect(errors.apellido).toBe("Ingresá un apellido válido.");
    }
  });
});
