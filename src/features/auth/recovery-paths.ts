export const RECOVERY_NEXT_PATHS = [
  "/restablecer-contrasena",
  "/restablecer-contrasena?acceso=admin",
] as const;

export type RecoveryNextPath = (typeof RECOVERY_NEXT_PATHS)[number];

export function getRecoveryNextPath(acceso: "socio" | "admin"): RecoveryNextPath {
  return acceso === "admin"
    ? "/restablecer-contrasena?acceso=admin"
    : "/restablecer-contrasena";
}

export function isAllowedRecoveryNextPath(value: string | null): value is RecoveryNextPath {
  return value !== null && (RECOVERY_NEXT_PATHS as readonly string[]).includes(value);
}

export function buildRecoveryCallbackUrl(origin: string, nextPath: RecoveryNextPath): string {
  const url = new URL("/auth/callback", origin);
  url.searchParams.set("next", nextPath);
  return url.toString();
}

/**
 * URL de callback para confirmación de correo y reenvíos. El parámetro `flujo`
 * identifica el contexto sin alterar la allowlist de `next` de recuperación.
 */
export function buildConfirmationCallbackUrl(origin: string): string {
  const url = new URL("/auth/callback", origin);
  url.searchParams.set("flujo", "confirmacion");
  return url.toString();
}
