import { describe, expect, it } from "vitest";
import {
  RECOVERY_NEXT_PATHS,
  buildRecoveryCallbackUrl,
  getRecoveryNextPath,
  isAllowedRecoveryNextPath,
} from "./recovery-paths";

describe("rutas de recuperación de contraseña", () => {
  it("solo permite las dos rutas exactas de restablecimiento", () => {
    expect(RECOVERY_NEXT_PATHS).toEqual([
      "/restablecer-contrasena",
      "/restablecer-contrasena?acceso=admin",
    ]);

    expect(isAllowedRecoveryNextPath("/restablecer-contrasena")).toBe(true);
    expect(isAllowedRecoveryNextPath("/restablecer-contrasena?acceso=admin")).toBe(true);
  });

  it.each([
    null,
    "",
    "/",
    "/inicio",
    "/restablecer-contrasena/",
    "/restablecer-contrasena?acceso=socio",
    "/restablecer-contrasena?acceso=admin&extra=1",
    "/restablecer-contrasena?foo=bar",
    "/restablecer-contrasena#fragmento",
    "https://evil.example/restablecer-contrasena",
    "//evil.example/restablecer-contrasena",
    "/restablecer-contrasena%3Facceso%3Dadmin",
  ])("rechaza el destino no permitido %j", (next) => {
    expect(isAllowedRecoveryNextPath(next)).toBe(false);
  });

  it("elige la ruta según el contexto de acceso", () => {
    expect(getRecoveryNextPath("socio")).toBe("/restablecer-contrasena");
    expect(getRecoveryNextPath("admin")).toBe("/restablecer-contrasena?acceso=admin");
  });

  it("construye el callback de recuperación preservando el contexto", () => {
    const memberUrl = new URL(
      buildRecoveryCallbackUrl("https://club.example.org", "/restablecer-contrasena"),
    );
    expect(memberUrl.origin).toBe("https://club.example.org");
    expect(memberUrl.pathname).toBe("/auth/callback");
    expect(memberUrl.searchParams.get("next")).toBe("/restablecer-contrasena");

    const adminUrl = new URL(
      buildRecoveryCallbackUrl(
        "https://club.example.org",
        "/restablecer-contrasena?acceso=admin",
      ),
    );
    expect(adminUrl.pathname).toBe("/auth/callback");
    expect(adminUrl.searchParams.get("next")).toBe("/restablecer-contrasena?acceso=admin");
  });
});
