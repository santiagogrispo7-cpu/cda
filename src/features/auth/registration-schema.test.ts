import { describe, expect, it } from "vitest";
import { extractFieldErrors, registrationSchema, step1Schema } from "./registration-schema";

const validRegistration = {
  dni: "30123456",
  nombre: "Ana",
  apellido: "Pérez",
  fechaNacimiento: "1990-05-10",
  telefono: "11 2345-6789",
  email: "ana@club.org",
  password: "ClaveSegura1",
  confirmPassword: "ClaveSegura1",
  aceptaTerminos: true,
};

describe("registrationSchema", () => {
  it("acepta un registro completo válido y normaliza el DNI", () => {
    const result = registrationSchema.safeParse({ ...validRegistration, dni: "30.123.456" });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.dni).toBe("30123456");
    }
  });

  it("rechaza un DNI inválido", () => {
    const result = step1Schema.safeParse({ ...validRegistration, dni: "12345" });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(extractFieldErrors(result.error).dni).toBe("Ingresá un DNI válido (7 u 8 dígitos).");
    }
  });

  it("rechaza fechas de nacimiento futuras o inexistentes", () => {
    const futura = step1Schema.safeParse({ ...validRegistration, fechaNacimiento: "2999-01-01" });
    const inexistente = step1Schema.safeParse({
      ...validRegistration,
      fechaNacimiento: "2020-02-30",
    });

    expect(futura.success).toBe(false);
    expect(inexistente.success).toBe(false);
  });

  it("exige una contraseña segura", () => {
    const debil = registrationSchema.safeParse({
      ...validRegistration,
      password: "solo-minusculas",
      confirmPassword: "solo-minusculas",
    });

    expect(debil.success).toBe(false);
    if (!debil.success) {
      expect(extractFieldErrors(debil.error).password).toBe(
        "La contraseña debe incluir al menos una letra mayúscula.",
      );
    }
  });

  it("marca error en confirmación cuando las contraseñas no coinciden", () => {
    const result = registrationSchema.safeParse({
      ...validRegistration,
      confirmPassword: "ClaveSegura2",
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(extractFieldErrors(result.error).confirmPassword).toBe(
        "Las contraseñas no coinciden.",
      );
    }
  });

  it("exige aceptar los términos y condiciones", () => {
    const result = registrationSchema.safeParse({ ...validRegistration, aceptaTerminos: false });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(extractFieldErrors(result.error).aceptaTerminos).toBe(
        "Tenés que aceptar los términos y condiciones.",
      );
    }
  });

  it("acepta un correo de hasta 254 caracteres y rechaza uno de 255", () => {
    const valido = registrationSchema.safeParse({
      ...validRegistration,
      email: `${"a".repeat(245)}@club.org`,
    });
    expect(valido.success).toBe(true);

    const largo = registrationSchema.safeParse({
      ...validRegistration,
      email: `${"a".repeat(246)}@club.org`,
    });
    expect(largo.success).toBe(false);
    if (!largo.success) {
      expect(extractFieldErrors(largo.error).email).toBe(
        "El correo electrónico es demasiado largo.",
      );
    }
  });
});
