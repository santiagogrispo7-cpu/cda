import { createHash, randomBytes } from "node:crypto";
import { TOKEN_RECUPERACION_ADMIN_PATTERN } from "./validation";

export const TOKEN_RECUPERACION_ADMIN_BYTES = 32;

/**
 * Genera un token criptográfico aleatorio de 32 bytes codificado en base64url
 * (43 caracteres). Solo se entrega por correo; en base se guarda su hash.
 */
export function generarTokenRecuperacionAdmin(): string {
  return randomBytes(TOKEN_RECUPERACION_ADMIN_BYTES).toString("base64url");
}

export function esTokenRecuperacionAdminValido(valor: unknown): valor is string {
  return typeof valor === "string" && TOKEN_RECUPERACION_ADMIN_PATTERN.test(valor);
}

export function hashearTokenRecuperacionAdmin(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}
