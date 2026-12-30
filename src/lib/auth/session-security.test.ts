import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  amrIncluyeMetodo,
  clasificarAmr,
  clasificarClaims,
  getSessionIdDeClaims,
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

describe("amrIncluyeMetodo", () => {
  it.each([
    [[{ method: "otp" }], "otp", true],
    [["otp"], "OTP", true],
    [[{ method: "password" }, { method: " otp " }], "otp", true],
    [[{ method: "password" }], "otp", false],
    [[{ method: "recovery" }], "otp", false],
  ])("detecta el método en %j", (amr, metodo, esperado) => {
    expect(amrIncluyeMetodo(amr, metodo)).toBe(esperado);
  });

  it.each([
    ["undefined", undefined],
    ["vacío", []],
    ["malformado", [null]],
    ["method no textual", [{ method: 1 }]],
  ])("devuelve false ante AMR %s", (_caso, amr) => {
    expect(amrIncluyeMetodo(amr, "otp")).toBe(false);
  });
});

describe("getSessionIdDeClaims", () => {
  it("extrae un session_id textual no vacío", () => {
    expect(
      getSessionIdDeClaims({ session_id: "  11111111-1111-4111-8111-111111111111  " }),
    ).toBe("11111111-1111-4111-8111-111111111111");
  });

  it.each([
    ["ausente", {}],
    ["nulo", { session_id: null }],
    ["numérico", { session_id: 1 }],
    ["vacío", { session_id: "   " }],
  ])("devuelve null si el session_id está %s", (_caso, claims) => {
    expect(getSessionIdDeClaims(claims)).toBeNull();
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

function crearCliente(
  response: {
    data: { claims: unknown } | null;
    error: unknown;
  },
  rpc: ClienteSesion["rpc"] = vi
    .fn()
    .mockResolvedValue({ data: false, error: null }) as unknown as ClienteSesion["rpc"],
): ClienteSesion {
  return { auth: { getClaims: vi.fn().mockResolvedValue(response) }, rpc };
}

function crearClienteQueRechaza(error: unknown): ClienteSesion {
  return {
    auth: { getClaims: vi.fn().mockRejectedValue(error) },
    rpc: vi
      .fn()
      .mockResolvedValue({ data: false, error: null }) as unknown as ClienteSesion["rpc"],
  };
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

  it("no consulta la autorización de recuperación cuando el AMR ya es recovery", async () => {
    const claims = {
      sub: "user-1",
      session_id: "11111111-1111-4111-8111-111111111111",
      amr: [{ method: "recovery" }],
      app_metadata: {},
    };
    const rpc = vi.fn().mockResolvedValue({ data: true, error: null });

    await expect(
      getSesionVerificada(
        crearCliente({ data: { claims }, error: null }, rpc as unknown as ClienteSesion["rpc"]),
      ),
    ).resolves.toMatchObject({ estado: "recuperacion" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("no consulta la autorización de recuperación para una sesión con AMR password", async () => {
    const claims = {
      sub: "user-1",
      session_id: "11111111-1111-4111-8111-111111111111",
      amr: [{ method: "password" }],
      app_metadata: {},
    };
    const rpc = vi.fn().mockResolvedValue({ data: true, error: null });

    await expect(
      getSesionVerificada(
        crearCliente({ data: { claims }, error: null }, rpc as unknown as ClienteSesion["rpc"]),
      ),
    ).resolves.toMatchObject({ estado: "normal" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("reconoce como recuperación una sesión otp autorizada por la base", async () => {
    const claims = {
      sub: "user-1",
      session_id: "11111111-1111-4111-8111-111111111111",
      amr: [{ method: "otp" }],
      app_metadata: {},
    };
    const rpc = vi.fn().mockResolvedValue({ data: true, error: null });

    await expect(
      getSesionVerificada(
        crearCliente({ data: { claims }, error: null }, rpc as unknown as ClienteSesion["rpc"]),
      ),
    ).resolves.toEqual({
      estado: "recuperacion",
      userId: "user-1",
      claims,
      appMetadata: {},
    });
    expect(rpc).toHaveBeenCalledWith("sesion_recuperacion_autorizada");
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).not.toHaveBeenCalledWith("sesion_recuperacion_registrada");
  });

  it("mantiene como normal una sesión otp sin autorización ni registro de recuperación", async () => {
    const claims = {
      sub: "user-1",
      session_id: "11111111-1111-4111-8111-111111111111",
      amr: [{ method: "otp" }],
      app_metadata: {},
    };
    const rpc = vi.fn().mockResolvedValue({ data: false, error: null });

    await expect(
      getSesionVerificada(
        crearCliente({ data: { claims }, error: null }, rpc as unknown as ClienteSesion["rpc"]),
      ),
    ).resolves.toEqual({
      estado: "normal",
      userId: "user-1",
      claims,
      appMetadata: {},
    });
    expect(rpc).toHaveBeenCalledWith("sesion_recuperacion_autorizada");
    expect(rpc).toHaveBeenCalledWith("sesion_recuperacion_registrada");
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(consoleErrorSpy).not.toHaveBeenCalled();
  });

  it("invalida una sesión otp registrada como recuperación cuya autorización venció o fue revocada", async () => {
    const claims = {
      sub: "user-1",
      session_id: "11111111-1111-4111-8111-111111111111",
      amr: [{ method: "otp" }],
      app_metadata: {},
    };
    const rpc = vi.fn().mockImplementation(async (nombre: string) => ({
      data: nombre === "sesion_recuperacion_registrada",
      error: null,
    }));

    await expect(
      getSesionVerificada(
        crearCliente({ data: { claims }, error: null }, rpc as unknown as ClienteSesion["rpc"]),
      ),
    ).resolves.toEqual({ estado: "invalida" });
    expect(rpc).toHaveBeenCalledWith("sesion_recuperacion_autorizada");
    expect(rpc).toHaveBeenCalledWith("sesion_recuperacion_registrada");
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(consoleErrorSpy).not.toHaveBeenCalled();
  });

  it("deniega de forma segura si falla la consulta de registro de recuperación", async () => {
    const claims = {
      sub: "user-1",
      session_id: "11111111-1111-4111-8111-111111111111",
      amr: [{ method: "otp" }],
      app_metadata: {},
    };
    const rpc = vi.fn().mockImplementation(async (nombre: string) => {
      if (nombre === "sesion_recuperacion_registrada") {
        return {
          data: null,
          error: { status: 500, code: "unexpected", message: "token secreto" },
        };
      }
      return { data: false, error: null };
    });

    await expect(
      getSesionVerificada(
        crearCliente({ data: { claims }, error: null }, rpc as unknown as ClienteSesion["rpc"]),
      ),
    ).resolves.toEqual({ estado: "invalida" });
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "Error al verificar el registro de recuperación.",
      { status: 500, code: "unexpected" },
    );
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token secreto");
  });

  it.each([null, "true", 1])(
    "deniega si el registro de recuperación devuelve un valor inválido (%j)",
    async (data) => {
      const claims = {
        sub: "user-1",
        session_id: "11111111-1111-4111-8111-111111111111",
        amr: [{ method: "otp" }],
        app_metadata: {},
      };
      const rpc = vi.fn().mockImplementation(async (nombre: string) => ({
        data: nombre === "sesion_recuperacion_autorizada" ? false : data,
        error: null,
      }));

      await expect(
        getSesionVerificada(
          crearCliente({ data: { claims }, error: null }, rpc as unknown as ClienteSesion["rpc"]),
        ),
      ).resolves.toEqual({ estado: "invalida" });
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        "La verificación del registro de recuperación devolvió un valor inválido.",
      );
    },
  );

  it("deniega de forma segura si la consulta de registro lanza una excepción", async () => {
    const claims = {
      sub: "user-1",
      session_id: "11111111-1111-4111-8111-111111111111",
      amr: [{ method: "otp" }],
      app_metadata: {},
    };
    const rpc = vi.fn().mockImplementation(async (nombre: string) => {
      if (nombre === "sesion_recuperacion_registrada") {
        throw new Error("fallo con token-secreto");
      }
      return { data: false, error: null };
    });

    await expect(
      getSesionVerificada(
        crearCliente({ data: { claims }, error: null }, rpc as unknown as ClienteSesion["rpc"]),
      ),
    ).resolves.toEqual({ estado: "invalida" });
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "Error inesperado al verificar el registro de recuperación.",
      { status: undefined, code: undefined },
    );
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token-secreto");
  });

  it("deniega de forma segura si falla la consulta de autorización de recuperación", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: { status: 500, code: "unexpected", message: "token secreto" },
    });

    await expect(
      getSesionVerificada(
        crearCliente(
          {
            data: {
              claims: {
                sub: "user-1",
                session_id: "11111111-1111-4111-8111-111111111111",
                amr: [{ method: "otp" }],
                app_metadata: {},
              },
            },
            error: null,
          },
          rpc as unknown as ClienteSesion["rpc"],
        ),
      ),
    ).resolves.toEqual({ estado: "invalida" });
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "Error al verificar la autorización de recuperación.",
      { status: 500, code: "unexpected" },
    );
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token secreto");
  });

  it.each([null, "true", 1])(
    "deniega si la autorización de recuperación devuelve un valor inválido (%j)",
    async (data) => {
      const rpc = vi.fn().mockResolvedValue({ data, error: null });

      await expect(
        getSesionVerificada(
          crearCliente(
            {
              data: {
                claims: {
                  sub: "user-1",
                  session_id: "11111111-1111-4111-8111-111111111111",
                  amr: [{ method: "otp" }],
                  app_metadata: {},
                },
              },
              error: null,
            },
            rpc as unknown as ClienteSesion["rpc"],
          ),
        ),
      ).resolves.toEqual({ estado: "invalida" });
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        "La verificación de la autorización de recuperación devolvió un valor inválido.",
      );
    },
  );

  it("deniega de forma segura si la consulta de autorización lanza una excepción", async () => {
    const rpc = vi.fn().mockRejectedValue(new Error("fallo con token-secreto"));

    await expect(
      getSesionVerificada(
        crearCliente(
          {
            data: {
              claims: {
                sub: "user-1",
                session_id: "11111111-1111-4111-8111-111111111111",
                amr: [{ method: "otp" }],
                app_metadata: {},
              },
            },
            error: null,
          },
          rpc as unknown as ClienteSesion["rpc"],
        ),
      ),
    ).resolves.toEqual({ estado: "invalida" });
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "Error inesperado al verificar la autorización de recuperación.",
      { status: undefined, code: undefined },
    );
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token-secreto");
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
