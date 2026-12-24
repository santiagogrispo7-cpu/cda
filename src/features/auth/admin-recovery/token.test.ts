import { describe, expect, it } from "vitest";
import {
  TOKEN_RECUPERACION_ADMIN_BYTES,
  esTokenRecuperacionAdminValido,
  generarTokenRecuperacionAdmin,
  hashearTokenRecuperacionAdmin,
} from "./token";
import { TOKEN_RECUPERACION_ADMIN_PATTERN } from "./validation";

describe("token de recuperación administrativa", () => {
  it("genera tokens criptográficos base64url de 32 bytes (43 caracteres)", () => {
    const tokens = new Set<string>();

    for (let i = 0; i < 20; i += 1) {
      const token = generarTokenRecuperacionAdmin();
      expect(TOKEN_RECUPERACION_ADMIN_BYTES).toBe(32);
      expect(token).toHaveLength(43);
      expect(TOKEN_RECUPERACION_ADMIN_PATTERN.test(token)).toBe(true);
      expect(esTokenRecuperacionAdminValido(token)).toBe(true);
      tokens.add(token);
    }

    expect(tokens.size).toBe(20);
  });

  it.each([
    ["cadena vacía", ""],
    ["42 caracteres", "a".repeat(42)],
    ["44 caracteres", "a".repeat(44)],
    ["carácter fuera de base64url", `${"a".repeat(42)}+`],
    ["espacio", `${"a".repeat(42)} `],
    ["guion bajo y guion válidos con longitud incorrecta", "a-b_c"],
    ["valor nulo", null],
    ["valor indefinido", undefined],
    ["número", 123],
    ["objeto", { token: "a".repeat(43) }],
  ])("rechaza como token inválido: %s", (_caso, valor) => {
    expect(esTokenRecuperacionAdminValido(valor)).toBe(false);
  });

  it("acepta todos los caracteres base64url en un token de 43 caracteres", () => {
    const token = `${"A".repeat(11)}${"b".repeat(11)}${"0".repeat(11)}-_${"_".repeat(8)}`;
    expect(token).toHaveLength(43);
    expect(esTokenRecuperacionAdminValido(token)).toBe(true);
  });

  it("calcula el hash SHA-256 en hexadecimal minúscula de 64 caracteres", () => {
    const hash = hashearTokenRecuperacionAdmin("abc");

    expect(hash).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toBe("abc");
  });

  it("el hash es determinista y distinto para tokens distintos", () => {
    const tokenA = "a".repeat(43);
    const tokenB = "b".repeat(43);

    expect(hashearTokenRecuperacionAdmin(tokenA)).toBe(
      hashearTokenRecuperacionAdmin(tokenA),
    );
    expect(hashearTokenRecuperacionAdmin(tokenA)).not.toBe(
      hashearTokenRecuperacionAdmin(tokenB),
    );
  });
});
