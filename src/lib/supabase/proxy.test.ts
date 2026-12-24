import { createServerClient } from "@supabase/ssr";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { updateSession } from "./proxy";

vi.mock("@supabase/ssr", () => ({
  createServerClient: vi.fn(),
}));

const createServerClientMock = vi.mocked(createServerClient);

const NORMAL_CLAIMS = {
  sub: "user-1",
  amr: [{ method: "password" }],
  app_metadata: { role: "admin_general" },
};

const RECOVERY_CLAIMS = {
  sub: "user-1",
  amr: [{ method: "recovery" }],
  app_metadata: { role: "admin_general" },
};

type ClaimsResponse = {
  data: { claims: unknown } | null;
  error: unknown;
};

type CookieAdapter = {
  getAll: () => { name: string; value: string }[];
  setAll: (
    cookies: { name: string; value: string; options?: Record<string, unknown> }[],
    headers: Record<string, string>,
  ) => void;
};

let claimsResponse: ClaimsResponse;
let onClaims: ((cookies: CookieAdapter) => void) | undefined;

function emitirCookiesYHeaders() {
  onClaims = (cookies) => {
    cookies.setAll(
      [
        {
          name: "sb-access-token",
          value: "nuevo-token",
          options: { path: "/", httpOnly: true, sameSite: "lax" },
        },
      ],
      { "Cache-Control": "private, no-store" },
    );
  };
}

function makeRequest(path: string): NextRequest {
  return new NextRequest(`http://localhost:3000${path}`, {
    headers: { cookie: "sb-old=1" },
  });
}

describe("updateSession", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
    claimsResponse = { data: { claims: NORMAL_CLAIMS }, error: null };
    onClaims = undefined;
    createServerClientMock.mockReset();
    createServerClientMock.mockImplementation((_url, _key, options) => {
      const cookies = (options as unknown as { cookies: CookieAdapter }).cookies;

      return {
        auth: {
          getClaims: async () => {
            onClaims?.(cookies);
            return claimsResponse;
          },
        },
      } as never;
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("permite una sesión normal en rutas protegidas y propaga cookies y headers refrescados", async () => {
    emitirCookiesYHeaders();

    const response = await updateSession(makeRequest("/inicio"));

    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
    expect(response.cookies.get("sb-access-token")?.value).toBe("nuevo-token");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it.each([
    "/auth/callback",
    "/auth/callback?code=abc&next=%2Frestablecer-contrasena",
    "/restablecer-contrasena",
    "/restablecer-contrasena?acceso=admin",
  ])("permite una sesión de recuperación solo en %s", async (path) => {
    claimsResponse = { data: { claims: RECOVERY_CLAIMS }, error: null };
    emitirCookiesYHeaders();

    const response = await updateSession(makeRequest(path));

    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
    expect(response.cookies.get("sb-access-token")?.value).toBe("nuevo-token");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it.each([
    "/inicio",
    "/solicitud-pendiente",
    "/admin/solicitudes",
    "/login",
    "/restablecer-contrasena/extra",
  ])("redirige al restablecimiento una sesión de recuperación en %s conservando cookies y headers", async (path) => {
    claimsResponse = { data: { claims: RECOVERY_CLAIMS }, error: null };
    emitirCookiesYHeaders();

    const response = await updateSession(makeRequest(path));
    const location = new URL(response.headers.get("location") ?? "http://localhost:3000");

    expect(response.status).toBe(307);
    expect(location.origin).toBe("http://localhost:3000");
    expect(location.pathname).toBe("/restablecer-contrasena");
    expect(response.cookies.get("sb-access-token")?.value).toBe("nuevo-token");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it.each([
    [
      "AMR vacía",
      { sub: "user-1", amr: [], app_metadata: { role: "admin_general" } },
    ],
    [
      "AMR ausente",
      { sub: "user-1", app_metadata: { role: "admin_general" } },
    ],
    ["AMR malformada", { sub: "user-1", amr: [null], app_metadata: {} }],
  ])("redirige el panel administrativo al login para authenticated con %s", async (_caso, claims) => {
    claimsResponse = { data: { claims }, error: null };
    emitirCookiesYHeaders();

    const response = await updateSession(makeRequest("/admin/solicitudes"));
    const location = new URL(response.headers.get("location") ?? "http://localhost:3000");

    expect(response.status).toBe(307);
    expect(location.pathname).toBe("/admin/login");
    expect(response.cookies.get("sb-access-token")?.value).toBe("nuevo-token");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it.each(["/inicio", "/solicitud-pendiente"])(
    "redirige %s al login con AMR inválida conservando cookies y headers",
    async (path) => {
      claimsResponse = {
        data: {
          claims: { sub: "user-1", amr: [], app_metadata: { role: "socio" } },
        },
        error: null,
      };
      emitirCookiesYHeaders();

      const response = await updateSession(makeRequest(path));
      const location = new URL(response.headers.get("location") ?? "http://localhost:3000");

      expect(response.status).toBe(307);
      expect(location.pathname).toBe("/login");
      expect(response.cookies.get("sb-access-token")?.value).toBe("nuevo-token");
      expect(response.headers.get("cache-control")).toBe("private, no-store");
    },
  );

  it.each(["/login", "/auth/callback", "/reenviar-confirmacion"])(
    "no redirige con AMR inválida fuera de las rutas protegidas (%s)",
    async (path) => {
      claimsResponse = {
        data: {
          claims: { sub: "user-1", amr: [], app_metadata: {} },
        },
        error: null,
      };

      const response = await updateSession(makeRequest(path));

      expect(response.status).toBe(200);
      expect(response.headers.get("location")).toBeNull();
    },
  );
});
