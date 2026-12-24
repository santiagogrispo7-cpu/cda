import { describe, expect, it } from "vitest";
import {
  emailSchema,
  extractFieldErrors,
  forgotPasswordSchema,
  loginSchema,
  reenvioConfirmacionSchema,
  type ReenvioConfirmacionField,
} from "./validation";

const EMAIL_254 = `${"a".repeat(245)}@club.org`;
const EMAIL_255 = `${"a".repeat(246)}@club.org`;

describe("emailSchema", () => {
  it("acepta un correo de 254 caracteres y lo normaliza", () => {
    const result = emailSchema.safeParse(`  ${EMAIL_254}  `);

    expect(EMAIL_254).toHaveLength(254);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toBe(EMAIL_254);
    }
  });

  it("rechaza un correo de 255 caracteres con un mensaje específico", () => {
    const result = emailSchema.safeParse(EMAIL_255);

    expect(EMAIL_255).toHaveLength(255);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe(
        "El correo electrónico es demasiado largo.",
      );
    }
  });

  it.each([
    ["", "Ingresá tu correo electrónico."],
    ["   ", "Ingresá tu correo electrónico."],
    ["correo-invalido", "Ingresá un correo electrónico válido."],
    ["ana@club", "Ingresá un correo electrónico válido."],
    ["ana @club.org", "Ingresá un correo electrónico válido."],
  ])("rechaza el correo inválido %j", (email, expected) => {
    const result = emailSchema.safeParse(email);

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe(expected);
    }
  });
});

describe("reenvioConfirmacionSchema", () => {
  it("acepta y normaliza un correo válido de hasta 254 caracteres", () => {
    expect(reenvioConfirmacionSchema.parse({ email: "  ana@club.org  " })).toEqual({
      email: "ana@club.org",
    });
    expect(reenvioConfirmacionSchema.safeParse({ email: EMAIL_254 }).success).toBe(true);
  });

  it("devuelve el error de campo del correo inválido o demasiado largo", () => {
    const invalido = reenvioConfirmacionSchema.safeParse({ email: "invalido" });
    expect(invalido.success).toBe(false);
    if (!invalido.success) {
      expect(extractFieldErrors<ReenvioConfirmacionField>(invalido.error)).toEqual({
        email: "Ingresá un correo electrónico válido.",
      });
    }

    const largo = reenvioConfirmacionSchema.safeParse({ email: EMAIL_255 });
    expect(largo.success).toBe(false);
    if (!largo.success) {
      expect(extractFieldErrors<ReenvioConfirmacionField>(largo.error)).toEqual({
        email: "El correo electrónico es demasiado largo.",
      });
    }
  });

  it("comparte el límite de 254 caracteres con login y recuperación", () => {
    expect(loginSchema.safeParse({ email: EMAIL_255, password: "ClaveSegura1" }).success).toBe(
      false,
    );
    expect(forgotPasswordSchema.safeParse({ email: EMAIL_255 }).success).toBe(false);
    expect(forgotPasswordSchema.safeParse({ email: EMAIL_254 }).success).toBe(true);
  });
});
