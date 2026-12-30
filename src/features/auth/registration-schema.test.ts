import { describe, expect, it } from "vitest";
import { extractFieldErrors, registrationSchema } from "./registration-schema";

const validRegistration = {
  email: "ana@club.org",
  password: "ClaveSegura1",
  confirmPassword: "ClaveSegura1",
  aceptaTerminos: true,
};

describe("registrationSchema", () => {
  it("acepta una cuenta personal válida y normaliza el correo", () => {
    const result = registrationSchema.safeParse({
      ...validRegistration,
      email: "  ana@club.org  ",
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.email).toBe("ana@club.org");
      expect(result.data).not.toHaveProperty("dni");
      expect(result.data).not.toHaveProperty("nombre");
    }
  });

  it("rechaza un correo inválido", () => {
    const result = registrationSchema.safeParse({
      ...validRegistration,
      email: "correo-invalido",
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(extractFieldErrors(result.error).email).toBe(
        "Ingresá un correo electrónico válido.",
      );
    }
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
