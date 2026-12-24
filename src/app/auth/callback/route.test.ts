import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/server";
import { GET } from "./route";

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

const createClientMock = vi.mocked(createClient);

const NORMAL_CLAIMS = {
  sub: "user-1",
  amr: [{ method: "password" }],
  app_metadata: {},
};

type MockOptions = {
  exchangeError?: unknown;
  verifyError?: unknown;
  claims?: unknown;
  claimsData?: { data: { claims: unknown } | null; error: unknown } | null;
  claimsError?: unknown;
  row?: unknown;
  rowError?: unknown;
  skipRow?: boolean;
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
  const defaultRow = options.row === undefined ? { estado: "pendiente" } : options.row;
  const maybeSingle = vi.fn().mockResolvedValue({
    data: options.skipRow ? undefined : defaultRow,
    error: options.rowError ?? null,
  });
  const eq = vi.fn().mockReturnValue({ maybeSingle });
  const select = vi.fn().mockReturnValue({ eq });
  const from = vi.fn().mockReturnValue({ select });

  createClientMock.mockResolvedValue({
    auth: { exchangeCodeForSession, verifyOtp, getClaims },
    from,
  } as never);

  return { exchangeCodeForSession, verifyOtp, getClaims, from, select, eq, maybeSingle };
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

  it("confirma el correo con PKCE y redirige al inicio si la solicitud está aprobada", async () => {
    const { exchangeCodeForSession, getClaims, from, eq } = mockSupabase({
      row: { estado: "aprobada" },
    });

    const response = await GET(makeRequest("?code=codigo-123"));

    expect(exchangeCodeForSession).toHaveBeenCalledWith("codigo-123");
    expect(getClaims).toHaveBeenCalledTimes(1);
    expect(from).toHaveBeenCalledWith("socios");
    expect(eq).toHaveBeenCalledWith("user_id", "user-1");
    const location = getLocation(response);
    expect(location.pathname).toBe("/inicio");
    expect(location.search).toBe("");
  });

  it("confirma con flujo=confirmacion sin tratarlo como recuperación", async () => {
    const { verifyOtp, getClaims } = mockSupabase({
      row: { estado: "aprobada" },
    });

    const response = await GET(
      makeRequest("?token_hash=token-abc&type=signup&flujo=confirmacion"),
    );

    expect(verifyOtp).toHaveBeenCalledWith({ token_hash: "token-abc", type: "signup" });
    expect(getClaims).toHaveBeenCalledTimes(1);
    expect(getLocation(response).pathname).toBe("/inicio");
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

  it.each(["pendiente", "rechazada", "expirada"] as const)(
    "redirige al estado de solicitud cuando el estado es %s",
    async (estado) => {
      mockSupabase({ row: { estado } });

      const response = await GET(makeRequest("?code=codigo-123"));

      const location = getLocation(response);
      expect(location.pathname).toBe("/solicitud-pendiente");
    },
  );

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

  it.each([
    ["sin fila", { skipRow: true }],
    ["con error de consulta", { row: null, rowError: { message: "error" } }],
    ["con estado inválido", { row: { estado: "otro" } }],
  ])("redirige al login con error de registro %s", async (_caso, options) => {
    mockSupabase(options);

    const response = await GET(makeRequest("?code=codigo-123"));

    const location = getLocation(response);
    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("error")).toBe("registro");
  });

  it.each(["signup", "email"] as const)(
    "verifica el token_hash de tipo %s y redirige según la solicitud",
    async (type) => {
      const { verifyOtp, exchangeCodeForSession } = mockSupabase({
        row: { estado: "aprobada" },
      });

      const response = await GET(makeRequest(`?token_hash=token-abc&type=${type}`));

      expect(verifyOtp).toHaveBeenCalledWith({ token_hash: "token-abc", type });
      expect(exchangeCodeForSession).not.toHaveBeenCalled();
      expect(getLocation(response).pathname).toBe("/inicio");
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

  it("verifica token_hash de recuperación sin next y redirige al restablecimiento", async () => {
    const { verifyOtp, exchangeCodeForSession, getClaims } = mockSupabase();

    const response = await GET(makeRequest("?token_hash=token-recovery&type=recovery"));

    expect(verifyOtp).toHaveBeenCalledWith({
      token_hash: "token-recovery",
      type: "recovery",
    });
    expect(exchangeCodeForSession).not.toHaveBeenCalled();
    expect(getClaims).not.toHaveBeenCalled();
    const location = getLocation(response);
    expect(location.pathname).toBe("/restablecer-contrasena");
    expect(location.searchParams.get("error")).toBeNull();
  });

  it("redirige con error de recuperación si type=recovery no trae token_hash", async () => {
    const response = await GET(makeRequest("?type=recovery"));

    const location = getLocation(response);
    expect(location.pathname).toBe("/restablecer-contrasena");
    expect(location.searchParams.get("error")).toBe("recuperacion");
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("verifica token_hash de recuperación y conserva el contexto administrativo", async () => {
    const { verifyOtp, exchangeCodeForSession } = mockSupabase();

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
