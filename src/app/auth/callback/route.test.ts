import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { registrarSesionRecuperacionServidor } from "@/features/auth/recuperacion-sesion/server";
import { createClient } from "@/lib/supabase/server";
import { GET } from "./route";

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

vi.mock("@/features/auth/recuperacion-sesion/server", () => ({
  registrarSesionRecuperacionServidor: vi.fn(),
}));

const createClientMock = vi.mocked(createClient);
const registrarSesionRecuperacionServidorMock = vi.mocked(
  registrarSesionRecuperacionServidor,
);

const NORMAL_CLAIMS = {
  sub: "user-1",
  email: "ana@club.org",
  session_id: "11111111-1111-4111-8111-111111111111",
  amr: [{ method: "password" }],
  app_metadata: {},
};

const OTP_RECOVERY_CLAIMS = {
  sub: "user-1",
  email: "ana@club.org",
  session_id: "22222222-2222-4222-8222-222222222222",
  amr: [{ method: "otp" }],
  app_metadata: {},
};

type MockOptions = {
  exchangeError?: unknown;
  verifyError?: unknown;
  claims?: unknown;
  claimsData?: { data: { claims: unknown } | null; error: unknown } | null;
  claimsError?: unknown;
  autorizacionRecuperacion?: unknown;
  autorizacionError?: unknown;
  registroRecuperacion?: unknown;
  registroError?: unknown;
  signOutError?: unknown;
};

function mockSupabase(options: MockOptions = {}) {
  const exchangeCodeForSession = vi
    .fn()
    .mockResolvedValue({ data: {}, error: options.exchangeError ?? null });
  const verifyOtp = vi.fn().mockResolvedValue({ data: {}, error: options.verifyError ?? null });
  const getClaims = vi.fn().mockResolvedValue(
    options.claimsError
      ? { data: null, error: options.claimsError }
      : options.claimsData !== undefined
        ? options.claimsData
        : {
            data: {
              claims: options.claims !== undefined ? options.claims : NORMAL_CLAIMS,
            },
            error: null,
          },
  );
  const signOut = vi.fn().mockResolvedValue({ error: options.signOutError ?? null });
  const rpc = vi.fn().mockImplementation(async (nombre: string) => {
    if (nombre === "sesion_recuperacion_autorizada") {
      if (options.autorizacionError !== undefined) {
        return { data: null, error: options.autorizacionError };
      }
      return {
        data:
          options.autorizacionRecuperacion === undefined
            ? false
            : options.autorizacionRecuperacion,
        error: null,
      };
    }

    if (nombre === "sesion_recuperacion_registrada") {
      if (options.registroError !== undefined) {
        return { data: null, error: options.registroError };
      }
      return {
        data:
          options.registroRecuperacion === undefined
            ? false
            : options.registroRecuperacion,
        error: null,
      };
    }

    return { data: null, error: null };
  });
  const from = vi.fn();

  createClientMock.mockResolvedValue({
    auth: { exchangeCodeForSession, verifyOtp, getClaims, signOut },
    from,
    rpc,
  } as never);

  return { exchangeCodeForSession, verifyOtp, getClaims, signOut, rpc, from };
}

function makeRequest(query: string): NextRequest {
  return new NextRequest(new URL(`/auth/callback${query}`, "http://localhost:3000"));
}

function getLocation(response: Response): URL {
  const location = response.headers.get("location");
  expect(location).not.toBeNull();
  return new URL(location ?? "http://localhost:3000");
}

describe("GET /auth/callback", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    createClientMock.mockReset();
    registrarSesionRecuperacionServidorMock.mockReset();
    registrarSesionRecuperacionServidorMock.mockResolvedValue({
      ok: true,
      data: { expiraEn: "2026-12-28T17:30:00.000Z" },
    });
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it("redirige al login con error si falta código o token", async () => {
    const response = await GET(makeRequest(""));

    expect(response.status).toBe(307);
    const location = getLocation(response);
    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("error")).toBe("confirmacion");
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("confirma el correo con PKCE y redirige al inicio sin consultar socios", async () => {
    const { exchangeCodeForSession, getClaims, from } = mockSupabase();

    const response = await GET(makeRequest("?code=codigo-123"));

    expect(exchangeCodeForSession).toHaveBeenCalledWith("codigo-123");
    expect(getClaims).toHaveBeenCalledTimes(1);
    expect(from).not.toHaveBeenCalled();
    const location = getLocation(response);
    expect(location.pathname).toBe("/inicio");
    expect(location.search).toBe("");
  });

  it("confirma con flujo=confirmacion sin tratarlo como recuperación", async () => {
    const { verifyOtp, getClaims, from } = mockSupabase();

    const response = await GET(
      makeRequest("?token_hash=token-abc&type=signup&flujo=confirmacion"),
    );

    expect(verifyOtp).toHaveBeenCalledWith({ token_hash: "token-abc", type: "signup" });
    expect(getClaims).toHaveBeenCalledTimes(1);
    expect(from).not.toHaveBeenCalled();
    expect(getLocation(response).pathname).toBe("/inicio");
  });

  it("redirige al inicio a cualquier cuenta confirmada aunque no tenga solicitud de socio", async () => {
    const { from } = mockSupabase({
      claims: {
        sub: "user-personal",
        email: "persona@club.org",
        amr: [{ method: "password" }],
        app_metadata: {},
      },
    });

    const response = await GET(makeRequest("?code=codigo-123"));

    expect(from).not.toHaveBeenCalled();
    const location = getLocation(response);
    expect(location.pathname).toBe("/inicio");
    expect(location.searchParams.get("error")).toBeNull();
  });

  it("no permite que flujo=confirmacion habilite un next fuera de la allowlist", async () => {
    const response = await GET(
      makeRequest("?code=codigo-123&flujo=confirmacion&next=%2Fadmin%2Fsolicitudes"),
    );

    const location = getLocation(response);
    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("error")).toBe("confirmacion");
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("muestra error de confirmación si falla el intercambio PKCE", async () => {
    const { exchangeCodeForSession, getClaims } = mockSupabase({
      exchangeError: { message: "invalid code" },
    });

    const response = await GET(makeRequest("?code=codigo-vencido"));

    expect(exchangeCodeForSession).toHaveBeenCalledWith("codigo-vencido");
    expect(getClaims).not.toHaveBeenCalled();
    const location = getLocation(response);
    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("error")).toBe("confirmacion");
  });

  it("muestra error de confirmación si no se puede verificar la sesión", async () => {
    mockSupabase({ claimsError: { message: "sesión inválida" } });

    const response = await GET(makeRequest("?code=codigo-123"));

    const location = getLocation(response);
    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("error")).toBe("confirmacion");
  });

  it("muestra error de confirmación si Supabase no devuelve sesión", async () => {
    mockSupabase({ claimsData: { data: null, error: null } });

    const response = await GET(makeRequest("?code=codigo-123"));

    const location = getLocation(response);
    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("error")).toBe("confirmacion");
  });

  it("muestra error de confirmación si la sesión confirmada es de recuperación", async () => {
    const { from } = mockSupabase({
      claims: {
        sub: "user-1",
        amr: [{ method: "recovery" }],
        app_metadata: {},
      },
    });

    const response = await GET(makeRequest("?code=codigo-123"));

    const location = getLocation(response);
    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("error")).toBe("confirmacion");
    expect(from).not.toHaveBeenCalled();
  });

  it.each(["signup", "email"] as const)(
    "verifica el token_hash de tipo %s y redirige al inicio",
    async (type) => {
      const { verifyOtp, exchangeCodeForSession } = mockSupabase();

      const response = await GET(makeRequest(`?token_hash=token-abc&type=${type}`));

      expect(verifyOtp).toHaveBeenCalledWith({ token_hash: "token-abc", type });
      expect(exchangeCodeForSession).not.toHaveBeenCalled();
      expect(getLocation(response).pathname).toBe("/inicio");
    },
  );

  it.each(["signup", "email"] as const)(
    "mantiene como normal una sesión OTP de tipo %s sin autorización ni registro de recuperación",
    async (type) => {
      const { verifyOtp, rpc } = mockSupabase({
        claims: {
          sub: "user-1",
          email: "ana@club.org",
          session_id: "44444444-4444-4444-8444-444444444444",
          amr: [{ method: "otp" }],
          app_metadata: {},
        },
        autorizacionRecuperacion: false,
      });

      const response = await GET(makeRequest(`?token_hash=token-abc&type=${type}`));

      expect(verifyOtp).toHaveBeenCalledWith({ token_hash: "token-abc", type });
      expect(rpc).toHaveBeenCalledWith("sesion_recuperacion_autorizada");
      expect(rpc).toHaveBeenCalledWith("sesion_recuperacion_registrada");
      expect(registrarSesionRecuperacionServidorMock).not.toHaveBeenCalled();
      expect(getLocation(response).pathname).toBe("/inicio");
    },
  );

  it.each(["signup", "email"] as const)(
    "redirige al login si una sesión OTP de tipo %s está registrada como recuperación no vigente",
    async (type) => {
      const { rpc } = mockSupabase({
        claims: {
          sub: "user-1",
          email: "ana@club.org",
          session_id: "44444444-4444-4444-8444-444444444444",
          amr: [{ method: "otp" }],
          app_metadata: {},
        },
        autorizacionRecuperacion: false,
        registroRecuperacion: true,
      });

      const response = await GET(makeRequest(`?token_hash=token-abc&type=${type}`));

      expect(rpc).toHaveBeenCalledWith("sesion_recuperacion_autorizada");
      expect(rpc).toHaveBeenCalledWith("sesion_recuperacion_registrada");
      expect(registrarSesionRecuperacionServidorMock).not.toHaveBeenCalled();
      const location = getLocation(response);
      expect(location.pathname).toBe("/login");
      expect(location.searchParams.get("error")).toBe("confirmacion");
    },
  );

  it("rechaza tipos de OTP no permitidos para confirmación", async () => {
    const response = await GET(makeRequest("?token_hash=token-abc&type=magiclink"));

    const location = getLocation(response);
    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("error")).toBe("confirmacion");
  });

  it("muestra error de confirmación si falla la verificación del token_hash", async () => {
    mockSupabase({ verifyError: { message: "token expired" } });

    const response = await GET(makeRequest("?token_hash=token-abc&type=signup"));

    const location = getLocation(response);
    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("error")).toBe("confirmacion");
  });

  it("redirige al restablecimiento de socio tras recuperación con PKCE", async () => {
    const { exchangeCodeForSession, getClaims } = mockSupabase();

    const response = await GET(
      makeRequest("?code=codigo-recovery&next=%2Frestablecer-contrasena"),
    );

    expect(exchangeCodeForSession).toHaveBeenCalledWith("codigo-recovery");
    expect(getClaims).not.toHaveBeenCalled();
    const location = getLocation(response);
    expect(location.pathname).toBe("/restablecer-contrasena");
    expect(location.search).toBe("");
  });

  it("conserva el contexto administrativo en recuperación con PKCE", async () => {
    mockSupabase();

    const response = await GET(
      makeRequest(
        "?code=codigo-recovery&next=%2Frestablecer-contrasena%3Facceso%3Dadmin",
      ),
    );

    const location = getLocation(response);
    expect(location.pathname).toBe("/restablecer-contrasena");
    expect(location.searchParams.get("acceso")).toBe("admin");
    expect(location.searchParams.get("error")).toBeNull();
  });

  it("redirige con error de recuperación conservando el contexto si falla el intercambio", async () => {
    mockSupabase({ exchangeError: { message: "code expired" } });

    const response = await GET(
      makeRequest(
        "?code=codigo-vencido&next=%2Frestablecer-contrasena%3Facceso%3Dadmin",
      ),
    );

    const location = getLocation(response);
    expect(location.pathname).toBe("/restablecer-contrasena");
    expect(location.searchParams.get("acceso")).toBe("admin");
    expect(location.searchParams.get("error")).toBe("recuperacion");
  });

  it("redirige con error de recuperación si falta código o token", async () => {
    const response = await GET(makeRequest("?next=%2Frestablecer-contrasena"));

    const location = getLocation(response);
    expect(location.pathname).toBe("/restablecer-contrasena");
    expect(location.searchParams.get("error")).toBe("recuperacion");
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("verifica token_hash de recuperación, registra la sesión exacta y redirige al restablecimiento", async () => {
    const { verifyOtp, exchangeCodeForSession, getClaims, rpc } = mockSupabase({
      claims: OTP_RECOVERY_CLAIMS,
    });

    const response = await GET(makeRequest("?token_hash=token-recovery&type=recovery"));

    expect(verifyOtp).toHaveBeenCalledWith({
      token_hash: "token-recovery",
      type: "recovery",
    });
    expect(exchangeCodeForSession).not.toHaveBeenCalled();
    expect(getClaims).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("sesion_recuperacion_autorizada");
    expect(registrarSesionRecuperacionServidorMock).toHaveBeenCalledWith({
      userId: "user-1",
      sessionId: "22222222-2222-4222-8222-222222222222",
    });
    expect(verifyOtp.mock.invocationCallOrder[0]).toBeLessThan(
      getClaims.mock.invocationCallOrder[0] ?? Infinity,
    );
    expect(getClaims.mock.invocationCallOrder[0]).toBeLessThan(
      registrarSesionRecuperacionServidorMock.mock.invocationCallOrder[0] ?? Infinity,
    );
    const location = getLocation(response);
    expect(location.pathname).toBe("/restablecer-contrasena");
    expect(location.searchParams.get("error")).toBeNull();
  });

  it("registra la sesión aunque el AMR de recuperación ya sea recovery", async () => {
    const { getClaims } = mockSupabase({
      claims: {
        sub: "user-1",
        session_id: "33333333-3333-4333-8333-333333333333",
        amr: [{ method: "recovery" }],
        app_metadata: {},
      },
    });

    const response = await GET(makeRequest("?token_hash=token-recovery&type=recovery"));

    expect(getClaims).toHaveBeenCalledTimes(1);
    expect(registrarSesionRecuperacionServidorMock).toHaveBeenCalledWith({
      userId: "user-1",
      sessionId: "33333333-3333-4333-8333-333333333333",
    });
    expect(getLocation(response).searchParams.get("error")).toBeNull();
  });

  it("cierra la sesión y no registra si no se puede verificar la sesión tras verifyOtp", async () => {
    const { signOut } = mockSupabase({
      claimsError: { status: 500, code: "unexpected", message: "token secreto" },
    });

    const response = await GET(makeRequest("?token_hash=token-recovery&type=recovery"));

    expect(registrarSesionRecuperacionServidorMock).not.toHaveBeenCalled();
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
    const location = getLocation(response);
    expect(location.pathname).toBe("/restablecer-contrasena");
    expect(location.searchParams.get("error")).toBe("recuperacion");
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token secreto");
  });

  it("cierra la sesión y no registra si falla la verificación del registro de recuperación", async () => {
    const { rpc, signOut } = mockSupabase({
      claims: OTP_RECOVERY_CLAIMS,
      registroError: { status: 500, code: "unexpected", message: "token secreto" },
    });

    const response = await GET(makeRequest("?token_hash=token-recovery&type=recovery"));

    expect(rpc).toHaveBeenCalledWith("sesion_recuperacion_autorizada");
    expect(rpc).toHaveBeenCalledWith("sesion_recuperacion_registrada");
    expect(registrarSesionRecuperacionServidorMock).not.toHaveBeenCalled();
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
    const location = getLocation(response);
    expect(location.pathname).toBe("/restablecer-contrasena");
    expect(location.searchParams.get("error")).toBe("recuperacion");
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token secreto");
  });

  it("cierra la sesión y no registra si la sesión no tiene session_id", async () => {
    const { signOut } = mockSupabase({
      claims: {
        sub: "user-1",
        amr: [{ method: "otp" }],
        app_metadata: {},
      },
      autorizacionRecuperacion: false,
    });

    const response = await GET(makeRequest("?token_hash=token-recovery&type=recovery"));

    expect(registrarSesionRecuperacionServidorMock).not.toHaveBeenCalled();
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
    const location = getLocation(response);
    expect(location.pathname).toBe("/restablecer-contrasena");
    expect(location.searchParams.get("error")).toBe("recuperacion");
  });

  it("cierra la sesión y redirige con error si falla el registro de recuperación", async () => {
    const { signOut } = mockSupabase({ claims: OTP_RECOVERY_CLAIMS });
    registrarSesionRecuperacionServidorMock.mockResolvedValue({
      ok: false,
      error: { tipo: "db", codigo: "P0002" },
    });

    const response = await GET(makeRequest("?token_hash=token-recovery&type=recovery"));

    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
    const location = getLocation(response);
    expect(location.pathname).toBe("/restablecer-contrasena");
    expect(location.searchParams.get("error")).toBe("recuperacion");
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "No se pudo registrar la autorización de recuperación.",
      { tipo: "db", codigo: "P0002" },
    );
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token-recovery");
  });

  it("sigue cerrando la sesión si falla el cierre local tras un registro fallido", async () => {
    const { signOut } = mockSupabase({
      claims: OTP_RECOVERY_CLAIMS,
      signOutError: { status: 500, code: "unexpected", message: "token secreto" },
    });
    registrarSesionRecuperacionServidorMock.mockResolvedValue({
      ok: false,
      error: { tipo: "configuracion" },
    });

    const response = await GET(makeRequest("?token_hash=token-recovery&type=recovery"));

    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(getLocation(response).searchParams.get("error")).toBe("recuperacion");
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token secreto");
  });

  it("redirige con error de recuperación si type=recovery no trae token_hash", async () => {
    const response = await GET(makeRequest("?type=recovery"));

    const location = getLocation(response);
    expect(location.pathname).toBe("/restablecer-contrasena");
    expect(location.searchParams.get("error")).toBe("recuperacion");
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("verifica token_hash de recuperación y conserva el contexto administrativo", async () => {
    const { verifyOtp, exchangeCodeForSession } = mockSupabase({
      claims: OTP_RECOVERY_CLAIMS,
    });

    const response = await GET(
      makeRequest(
        "?token_hash=token-recovery&type=recovery&next=%2Frestablecer-contrasena%3Facceso%3Dadmin",
      ),
    );

    expect(verifyOtp).toHaveBeenCalledWith({
      token_hash: "token-recovery",
      type: "recovery",
    });
    expect(exchangeCodeForSession).not.toHaveBeenCalled();
    expect(registrarSesionRecuperacionServidorMock).toHaveBeenCalledWith({
      userId: "user-1",
      sessionId: "22222222-2222-4222-8222-222222222222",
    });
    const location = getLocation(response);
    expect(location.pathname).toBe("/restablecer-contrasena");
    expect(location.searchParams.get("acceso")).toBe("admin");
    expect(location.searchParams.get("error")).toBeNull();
  });

  it("redirige con error de recuperación si falla la verificación del token", async () => {
    mockSupabase({ verifyError: { message: "token expired" } });

    const response = await GET(
      makeRequest("?token_hash=token-recovery&type=recovery"),
    );

    const location = getLocation(response);
    expect(location.pathname).toBe("/restablecer-contrasena");
    expect(location.searchParams.get("error")).toBe("recuperacion");
  });

  it("no acepta next de recuperación con un tipo de OTP distinto", async () => {
    const { verifyOtp } = mockSupabase();

    const response = await GET(
      makeRequest(
        "?token_hash=token-abc&type=signup&next=%2Frestablecer-contrasena",
      ),
    );

    expect(verifyOtp).not.toHaveBeenCalled();
    const location = getLocation(response);
    expect(location.pathname).toBe("/restablecer-contrasena");
    expect(location.searchParams.get("error")).toBe("recuperacion");
  });

  it.each([
    "https://evil.example/phishing",
    "//evil.example/phishing",
    "/admin/solicitudes",
    "/restablecer-contrasena?acceso=admin&extra=1",
    "/restablecer-contrasena?foo=bar",
    "",
  ])("rechaza el destino next no permitido %j antes de llamar a Supabase", async (next) => {
    const search = new URLSearchParams({
      code: "codigo-123",
      next,
    }).toString();

    const response = await GET(makeRequest(`?${search}`));

    const location = getLocation(response);
    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("error")).toBe("confirmacion");
    expect(createClientMock).not.toHaveBeenCalled();
  });
});
