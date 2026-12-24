import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clasificarAmr,
  clasificarClaims,
  getSesionVerificada,
  type ClienteSesion,
} from "./session-security";

describe("clasificarAmr", () => {
  it.each([
    [[{ method: "password" }]],
    [["password"]],
    [[{ method: " Password " }, { method: "oauth" }]],
    [["password", "otp"]],
  ])("clasifica como normal el AMR válido %j", (amr) => {
    expect(clasificarAmr(amr)).toBe("normal");
  });

  it.each([
    [[{ method: "recovery" }]],
    [["recovery"]],
    [[{ method: " Recovery " }, { method: "password" }]],
    [["password", "recovery"]],
  ])("clasifica como recuperación el AMR %j", (amr) => {
    expect(clasificarAmr(amr)).toBe("recuperacion");
  });

  it.each([
    ["undefined", undefined],
    ["null", null],
    ["vacío", []],
    ["objeto", { method: "recovery" }],
    ["texto", "recovery"],
    ["entrada nula", [null]],
    ["entrada numérica", [1]],
    ["entrada vacía", [""]],
    ["entrada solo espacios", ["   "]],
    ["objeto sin method", [{}]],
    ["method no textual", [{ method: 1 }]],
    ["method vacío", [{ method: "  " }]],
    ["recovery seguido de una entrada malformada", [{ method: "recovery" }, null]],
    ["entrada malformada seguida de recovery", ["", "recovery"]],
  ])("clasifica fail-closed como inválida %s", (_caso, amr) => {
    expect(clasificarAmr(amr)).toBe("invalida");
  });
});

describe("clasificarClaims", () => {
  const claims = {
    sub: "user-1",
    amr: [{ method: "password" }],
    app_metadata: { role: "socio" },
    email: "ana@club.org",
  };

  it("valida claims normales conservando el usuario, los metadatos y los claims", () => {
    expect(clasificarClaims(claims)).toEqual({
      valido: true,
      estado: "normal",
      userId: "user-1",
      appMetadata: { role: "socio" },
      claims,
    });
  });

  it("clasifica claims con AMR de recuperación", () => {
    const recoveryClaims = {
      sub: "user-1",
      amr: [{ method: "recovery" }],
      app_metadata: { role: "admin_general" },
    };

    expect(clasificarClaims(recoveryClaims)).toEqual({
      valido: true,
      estado: "recuperacion",
      userId: "user-1",
      appMetadata: { role: "admin_general" },
      claims: recoveryClaims,
    });
  });

  it.each([
    ["sin app_metadata", { sub: "user-1", amr: ["password"] }],
    ["app_metadata null", { sub: "user-1", amr: ["password"], app_metadata: null }],
  ])("normaliza app_metadata a un objeto vacío cuando está %s", (_caso, value) => {
    expect(clasificarClaims(value)).toMatchObject({
      valido: true,
      userId: "user-1",
      appMetadata: {},
    });
  });

  it.each([
    ["null", null],
    ["undefined", undefined],
    ["array", []],
    ["texto", "claims"],
    ["objeto vacío", {}],
    ["sin sub", { amr: ["password"] }],
    ["sub vacío", { sub: "", amr: ["password"] }],
    ["sub con espacios", { sub: "   ", amr: ["password"] }],
    ["sub numérico", { sub: 123, amr: ["password"] }],
    ["sin AMR", { sub: "user-1" }],
    ["AMR vacía", { sub: "user-1", amr: [] }],
    ["AMR malformada", { sub: "user-1", amr: [null] }],
    ["app_metadata array", { sub: "user-1", amr: ["password"], app_metadata: [] }],
    ["app_metadata texto", { sub: "user-1", amr: ["password"], app_metadata: "admin" }],
  ])("rechaza claims inválidos: %s", (_caso, value) => {
    expect(clasificarClaims(value)).toEqual({ valido: false });
  });
});

function crearCliente(response: {
  data: { claims: unknown } | null;
  error: unknown;
}): ClienteSesion {
  return { auth: { getClaims: vi.fn().mockResolvedValue(response) } };
}

function crearClienteQueRechaza(error: unknown): ClienteSesion {
  return { auth: { getClaims: vi.fn().mockRejectedValue(error) } };
}

describe("getSesionVerificada", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it("devuelve la sesión normal verificada", async () => {
    const claims = {
      sub: "user-1",
      amr: [{ method: "password" }],
      app_metadata: { role: "admin_socios" },
    };

    await expect(
      getSesionVerificada(crearCliente({ data: { claims }, error: null })),
    ).resolves.toEqual({
      estado: "normal",
      userId: "user-1",
      claims,
      appMetadata: { role: "admin_socios" },
    });
    expect(consoleErrorSpy).not.toHaveBeenCalled();
  });

  it("devuelve la sesión de recuperación verificada", async () => {
    const claims = {
      sub: "user-1",
      amr: [{ method: "recovery" }],
      app_metadata: {},
    };

    await expect(
      getSesionVerificada(crearCliente({ data: { claims }, error: null })),
    ).resolves.toEqual({
      estado: "recuperacion",
      userId: "user-1",
      claims,
      appMetadata: {},
    });
  });

  it.each([
    ["datos nulos", { data: null, error: null }],
    ["claims nulos", { data: { claims: null }, error: null }],
    [
      "error AuthSessionMissingError",
      { data: null, error: { name: "AuthSessionMissingError", message: "sesión" } },
    ],
    ["error session_not_found", { data: null, error: { code: "session_not_found" } }],
    [
      "error refresh_token_not_found",
      { data: null, error: { code: "refresh_token_not_found" } },
    ],
    [
      "error de mensaje sin sesión",
      { data: null, error: { message: "Auth session missing!" } },
    ],
  ])("devuelve sin_sesion sin registrar errores con %s", async (_caso, response) => {
    await expect(getSesionVerificada(crearCliente(response))).resolves.toEqual({
      estado: "sin_sesion",
    });
    expect(consoleErrorSpy).not.toHaveBeenCalled();
  });

  it.each([
    ["claims sin sub", { amr: [{ method: "password" }] }],
    ["AMR vacía", { sub: "user-1", amr: [] }],
    ["AMR malformada", { sub: "user-1", amr: [null] }],
    ["app_metadata inválida", { sub: "user-1", amr: ["password"], app_metadata: [] }],
  ])("deniega claims inválidos (%s) sin registrar datos", async (_caso, claims) => {
    await expect(
      getSesionVerificada(crearCliente({ data: { claims }, error: null })),
    ).resolves.toEqual({ estado: "invalida" });
    expect(consoleErrorSpy).not.toHaveBeenCalled();
  });

  it("deniega y registra solo metadata segura ante un error de Auth", async () => {
    const result = await getSesionVerificada(
      crearCliente({
        data: null,
        error: { status: 401, code: "bad_jwt", message: "token secreto" },
      }),
    );

    expect(result).toEqual({ estado: "invalida" });
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "Error al verificar la sesión con Supabase Auth.",
      { status: 401, code: "bad_jwt" },
    );
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token secreto");
  });

  it("descarta metadata de error con tipos inesperados y no registra el mensaje", async () => {
    const result = await getSesionVerificada(
      crearCliente({
        data: null,
        error: { status: "401", code: 42, message: "detalle sensible" },
      }),
    );

    expect(result).toEqual({ estado: "invalida" });
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "Error al verificar la sesión con Supabase Auth.",
      { status: undefined, code: undefined },
    );
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("detalle sensible");
  });

  it("deniega de forma segura si getClaims lanza una excepción", async () => {
    const result = await getSesionVerificada(
      crearClienteQueRechaza(new Error("fallo con token-secreto")),
    );

    expect(result).toEqual({ estado: "invalida" });
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "Error inesperado al verificar la sesión con Supabase Auth.",
      { status: undefined, code: undefined },
    );
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token-secreto");
  });

  it("registra metadata vacía si el error lanzado no es un objeto", async () => {
    const result = await getSesionVerificada(crearClienteQueRechaza("fallo"));

    expect(result).toEqual({ estado: "invalida" });
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "Error inesperado al verificar la sesión con Supabase Auth.",
      {},
    );
  });
});
