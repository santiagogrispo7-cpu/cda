import { describe, expect, it } from "vitest";
import {
  extractFieldErrors,
  restablecerContrasenaAdminSchema,
  tokenRecuperacionAdminSchema,
  type RestablecerContrasenaAdminField,
} from "./validation";

const TOKEN_VALIDO = "a".repeat(43);

describe("validación de recuperación administrativa", () => {
  it("acepta un token base64url de 43 caracteres", () => {
    const token = `${"A".repeat(22)}${"b".repeat(10)}${"0".repeat(8)}-_x`;
    expect(token).toHaveLength(43);
    expect(tokenRecuperacionAdminSchema.safeParse(token).success).toBe(true);
    expect(tokenRecuperacionAdminSchema.safeParse(TOKEN_VALIDO).success).toBe(true);
  });

  it.each([
    ["vacío", ""],
    ["corto", "a".repeat(42)],
    ["largo", "a".repeat(44)],
    ["con carácter inválido", `${"a".repeat(42)}+`],
    ["con espacio", `${"a".repeat(42)} `],
  ])("rechaza un token %s", (_caso, token) => {
    expect(tokenRecuperacionAdminSchema.safeParse(token).success).toBe(false);
  });

  it("acepta token y contraseñas válidas coincidentes", () => {
    const resultado = restablecerContrasenaAdminSchema.safeParse({
      token: TOKEN_VALIDO,
      password: "ClaveNueva1",
      confirmPassword: "ClaveNueva1",
    });

    expect(resultado.success).toBe(true);
    if (resultado.success) {
      expect(resultado.data).toEqual({
        token: TOKEN_VALIDO,
        password: "ClaveNueva1",
        confirmPassword: "ClaveNueva1",
      });
    }
  });

  it("rechaza un token inválido junto con el resto de los campos", () => {
    const resultado = restablecerContrasenaAdminSchema.safeParse({
      token: "invalido",
      password: "ClaveNueva1",
      confirmPassword: "ClaveNueva1",
    });

    expect(resultado.success).toBe(false);
    if (!resultado.success) {
      expect(extractFieldErrors<RestablecerContrasenaAdminField>(resultado.error)).toEqual({
        token: "El enlace para restablecer la contraseña no es válido.",
      });
    }
  });

  it("rechaza contraseñas que no coinciden", () => {
    const resultado = restablecerContrasenaAdminSchema.safeParse({
      token: TOKEN_VALIDO,
      password: "ClaveNueva1",
      confirmPassword: "OtraClave2",
    });

    expect(resultado.success).toBe(false);
    if (!resultado.success) {
      expect(extractFieldErrors<RestablecerContrasenaAdminField>(resultado.error)).toEqual({
        confirmPassword: "Las contraseñas no coinciden.",
      });
    }
  });

  it.each([
    ["minúsculas y números sin mayúscula", "clavesegura1", "La contraseña debe incluir al menos una letra mayúscula."],
    ["sin minúscula", "CLAVESEGURA1", "La contraseña debe incluir al menos una letra minúscula."],
    ["sin número", "ClaveSegura", "La contraseña debe incluir al menos un número."],
    ["menos de 8 caracteres", "Cla1", "La contraseña debe tener al menos 8 caracteres."],
    ["demasiado larga", `Clave1${"a".repeat(70)}`, "La contraseña es demasiado larga."],
  ])("rechaza contraseña %s", (_caso, password, mensaje) => {
    const resultado = restablecerContrasenaAdminSchema.safeParse({
      token: TOKEN_VALIDO,
      password,
      confirmPassword: password,
    });

    expect(resultado.success).toBe(false);
    if (!resultado.success) {
      expect(
        extractFieldErrors<RestablecerContrasenaAdminField>(resultado.error).password,
      ).toBe(mensaje);
    }
  });

  it("exige contraseña y confirmación no vacías", () => {
    const resultado = restablecerContrasenaAdminSchema.safeParse({
      token: TOKEN_VALIDO,
      password: "",
      confirmPassword: "",
    });

    expect(resultado.success).toBe(false);
    if (!resultado.success) {
      expect(extractFieldErrors<RestablecerContrasenaAdminField>(resultado.error)).toEqual({
        password: "Ingresá una contraseña nueva.",
        confirmPassword: "Repetí tu contraseña nueva.",
      });
    }
  });
});
