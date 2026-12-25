import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/server";
import { cerrarSesionAction, iniciarSesion } from "./sesion-actions";

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));

const createClientMock = vi.mocked(createClient);

const VALID_INPUT = {
  email: "socio@club.org",
  password: "ClaveSegura1",
};

const MENSAJE_CREDENCIALES = "El correo electrónico o la contraseña no son correctos.";
const MENSAJE_CORREO_NO_CONFIRMADO =
  "Tenés que confirmar tu correo electrónico antes de iniciar sesión. Revisá tu bandeja de entrada.";
const MENSAJE_RATE_LIMIT = "Demasiados intentos. Esperá unos minutos y volvé a intentar.";
const MENSAJE_ERROR_GENERAL =
  "No pudimos iniciar sesión. Intentá nuevamente en unos minutos.";
const MENSAJE_SIN_PERMISO_ADMIN =
  "Esta cuenta no tiene permiso para acceder al panel administrativo.";
const MENSAJE_ACCESO_ADMIN_BLOQUEADO =
  "El acceso administrativo está bloqueado porque hay una recuperación de contraseña en curso. Completá el restablecimiento con el enlace enviado o solicitá uno nuevo.";
const MENSAJE_SIN_SOLICITUD =
  "Esta cuenta no tiene una solicitud de socio asociada. Si sos parte del personal del club, ingresá por el acceso administrativo.";

type AuthErrorMock = {
  message?: string;
  status?: number;
  code?: string;
};

function normalClaims(user: { id: string; app_metadata?: Record<string, unknown> }) {
  return {
    sub: user.id,
    amr: [{ method: "password" }],
    app_metadata: user.app_metadata ?? {},
  };
}

function mockSupabase(
  options: {
    authError?: AuthErrorMock | null;
    user?: { id: string; app_metadata?: Record<string, unknown> } | null;
    claims?: unknown;
    claimsData?: { data: { claims: unknown } | null; error: unknown } | null;
    claimsError?: unknown;
    row?: unknown;
    rowError?: unknown;
    skipRow?: boolean;
    signOutError?: AuthErrorMock | null;
    bloqueoData?: unknown;
    bloqueoError?: unknown;
    bloqueoRejects?: boolean;
  } = {},
) {
  const user =
    options.user === undefined
      ? { id: "user-1", app_metadata: {} }
      : options.user;

  const signInWithPassword = vi.fn().mockResolvedValue({
    data: { user: options.authError ? null : user },
    error: options.authError ?? null,
  });
  const signOut = vi.fn().mockResolvedValue({ error: options.signOutError ?? null });

  const getClaims = vi.fn().mockResolvedValue(
    options.claimsError
      ? { data: null, error: options.claimsError }
      : options.claimsData !== undefined
        ? options.claimsData
        : user && options.claims === undefined
          ? { data: { claims: normalClaims(user) }, error: null }
          : options.claims !== undefined
            ? { data: { claims: options.claims }, error: null }
            : { data: null, error: null },
  );

  const defaultRow = options.row === undefined ? { estado: "aprobada" } : options.row;
  const maybeSingle = vi.fn().mockResolvedValue({
    data: options.skipRow ? undefined : defaultRow,
    error: options.rowError ?? null,
  });
  const eq = vi.fn().mockReturnValue({ maybeSingle });
  const select = vi.fn().mockReturnValue({ eq });
  const from = vi.fn().mockReturnValue({ select });
  const rpc = vi.fn().mockImplementation(async (name: string) => {
    if (name !== "acceso_administrativo_bloqueado") {
      return { data: null, error: null };
    }

    if (options.bloqueoRejects) {
      throw new Error("fallo con token secreto");
    }

    if (options.bloqueoError !== undefined) {
      return { data: null, error: options.bloqueoError };
    }

    return {
      data: options.bloqueoData === undefined ? false : options.bloqueoData,
      error: null,
    };
  });

  createClientMock.mockResolvedValue({
    auth: { signInWithPassword, signOut, getClaims },
    from,
    rpc,
  } as never);

  return { signInWithPassword, signOut, getClaims, from, select, eq, maybeSingle, rpc };
}

describe("iniciarSesion", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    createClientMock.mockReset();
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it("rechaza datos inválidos en el servidor sin llamar a Supabase", async () => {
    const result = await iniciarSesion({ email: "invalido", password: "" });

    expect(result).toEqual({
      ok: false,
      message: "Revisá los datos ingresados.",
      fieldErrors: {
        email: "Ingresá un correo electrónico válido.",
        password: "Ingresá tu contraseña.",
      },
    });
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("rechaza un contexto de acceso desconocido sin llamar a Supabase", async () => {
    const result = await iniciarSesion(VALID_INPUT, "otro" as never);

    expect(result).toEqual({ ok: false, message: MENSAJE_ERROR_GENERAL });
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("inicia sesión de un socio aprobado y lo redirige al inicio", async () => {
    const { signInWithPassword, getClaims, from, eq } = mockSupabase({
      row: { estado: "aprobada" },
    });

    const result = await iniciarSesion(
      { email: "  socio@club.org  ", password: "ClaveSegura1" },
      "socio",
    );

    expect(result).toEqual({ ok: true, redirectTo: "/inicio" });
    expect(signInWithPassword).toHaveBeenCalledWith({
      email: "socio@club.org",
      password: "ClaveSegura1",
    });
    expect(getClaims).toHaveBeenCalledTimes(1);
    expect(from).toHaveBeenCalledWith("socios");
    expect(eq).toHaveBeenCalledWith("user_id", "user-1");
  });

  it.each(["pendiente", "rechazada", "expirada"] as const)(
    "redirige a la vista de estado al socio con solicitud %s",
    async (estado) => {
      mockSupabase({ row: { estado } });

      const result = await iniciarSesion(VALID_INPUT, "socio");

      expect(result).toEqual({ ok: true, redirectTo: "/solicitud-pendiente" });
    },
  );

  it("cierra la sesión local y avisa si la cuenta no tiene solicitud de socio", async () => {
    const { signOut } = mockSupabase({ skipRow: true });

    const result = await iniciarSesion(VALID_INPUT, "socio");

    expect(result).toEqual({ ok: false, message: MENSAJE_SIN_SOLICITUD });
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("cierra la sesión local si falla la consulta de la solicitud", async () => {
    const { signOut } = mockSupabase({
      row: null,
      rowError: { message: "error de base" },
    });

    const result = await iniciarSesion(VALID_INPUT, "socio");

    expect(result).toEqual({
      ok: false,
      message: "No pudimos verificar tu solicitud de socio. Intentá nuevamente en unos minutos.",
    });
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(consoleErrorSpy).toHaveBeenCalled();
  });

  it("cierra la sesión local si el estado de la solicitud es inválido", async () => {
    const { signOut } = mockSupabase({ row: { estado: "desconocido" } });

    const result = await iniciarSesion(VALID_INPUT, "socio");

    expect(result).toEqual({
      ok: false,
      message: "No pudimos verificar tu solicitud de socio. Intentá nuevamente en unos minutos.",
    });
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it.each([
    [{ code: "invalid_credentials", message: "Invalid login credentials", status: 400 }, MENSAJE_CREDENCIALES],
    [{ code: "email_not_confirmed", message: "Email not confirmed", status: 400 }, MENSAJE_CORREO_NO_CONFIRMADO],
    [{ status: 429 }, MENSAJE_RATE_LIMIT],
  ])("traduce el error de autenticación %j a un mensaje seguro", async (error, message) => {
    mockSupabase({ authError: error });

    const result = await iniciarSesion(VALID_INPUT, "socio");

    expect(result).toEqual({ ok: false, message });
  });

  it("devuelve un error seguro y registra sin datos sensibles ante un fallo desconocido", async () => {
    mockSupabase({
      authError: { message: "Database error saving new user", status: 500, code: "unexpected" },
    });

    const result = await iniciarSesion(VALID_INPUT, "socio");

    expect(result).toEqual({ ok: false, message: MENSAJE_ERROR_GENERAL });
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "Error al iniciar sesión en Supabase Auth.",
      { status: 500, code: "unexpected" },
    );
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain(VALID_INPUT.password);
  });

  it.each(["admin_general", "admin_socios"] as const)(
    "permite el acceso administrativo con rol %s",
    async (role) => {
      const { from, signOut, rpc } = mockSupabase({
        user: { id: "admin-1", app_metadata: { role } },
      });

      const result = await iniciarSesion(VALID_INPUT, "admin");

      expect(result).toEqual({ ok: true, redirectTo: "/admin/solicitudes" });
      expect(rpc).toHaveBeenCalledWith("acceso_administrativo_bloqueado");
      expect(from).not.toHaveBeenCalled();
      expect(signOut).not.toHaveBeenCalled();
    },
  );

  it("informa que contenido no tiene sección disponible sin cerrar la sesión", async () => {
    const { from, signOut, rpc } = mockSupabase({
      user: { id: "contenido-1", app_metadata: { role: "admin_contenido" } },
    });

    const result = await iniciarSesion(VALID_INPUT, "admin");

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.redirectTo).toBeNull();
      expect(result.message).toMatch(/administración de contenido/i);
      expect(result.message).toMatch(/todavía no está disponible/i);
    }
    expect(rpc).toHaveBeenCalledWith("acceso_administrativo_bloqueado");
    expect(from).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
  });

  it.each(["socio", "admin", "contadora", "secretaria", "desconocido"])(
    "rechaza el acceso administrativo y cierra la sesión local para el rol %s",
    async (role) => {
      const { from, signOut, rpc } = mockSupabase({
        user: { id: "user-1", app_metadata: { role } },
      });

      const result = await iniciarSesion(VALID_INPUT, "admin");

      expect(result).toEqual({ ok: false, message: MENSAJE_SIN_PERMISO_ADMIN });
      expect(rpc).not.toHaveBeenCalled();
      expect(from).not.toHaveBeenCalled();
      expect(signOut).toHaveBeenCalledWith({ scope: "local" });
    },
  );

  it("rechaza el acceso administrativo si falta el rol en app_metadata", async () => {
    const { signOut, rpc } = mockSupabase({
      user: { id: "user-1", app_metadata: {} },
    });

    const result = await iniciarSesion(VALID_INPUT, "admin");

    expect(result).toEqual({ ok: false, message: MENSAJE_SIN_PERMISO_ADMIN });
    expect(rpc).not.toHaveBeenCalled();
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("rechaza el acceso administrativo bloqueado y cierra la sesión local", async () => {
    const { from, signOut, rpc } = mockSupabase({
      user: { id: "admin-1", app_metadata: { role: "admin_general" } },
      bloqueoData: true,
    });

    const result = await iniciarSesion(VALID_INPUT, "admin");

    expect(result).toEqual({ ok: false, message: MENSAJE_ACCESO_ADMIN_BLOQUEADO });
    expect(rpc).toHaveBeenCalledWith("acceso_administrativo_bloqueado");
    expect(from).not.toHaveBeenCalled();
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it.each([
    [
      "un error de la RPC de bloqueo",
      { bloqueoError: { status: 500, code: "unexpected", message: "token secreto" } },
    ],
    ["una respuesta no booleana", { bloqueoData: null }],
    ["una respuesta de texto", { bloqueoData: "false" }],
    ["una excepción de la RPC de bloqueo", { bloqueoRejects: true }],
  ])(
    "deniega el acceso administrativo ante %s y cierra la sesión local",
    async (_caso, options) => {
      const { from, signOut, rpc } = mockSupabase({
        user: { id: "admin-1", app_metadata: { role: "admin_general" } },
        ...options,
      });

      const result = await iniciarSesion(VALID_INPUT, "admin");

      expect(result).toEqual({ ok: false, message: MENSAJE_ERROR_GENERAL });
      expect(rpc).toHaveBeenCalledWith("acceso_administrativo_bloqueado");
      expect(from).not.toHaveBeenCalled();
      expect(signOut).toHaveBeenCalledWith({ scope: "local" });
      expect(consoleErrorSpy).toHaveBeenCalled();
      expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token secreto");
    },
  );

  it("no consulta socios si el socio se autentica pero Supabase no devuelve usuario", async () => {
    const { from, signOut } = mockSupabase({ user: null });

    const result = await iniciarSesion(VALID_INPUT, "socio");

    expect(result).toEqual({ ok: false, message: MENSAJE_ERROR_GENERAL });
    expect(from).not.toHaveBeenCalled();
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it.each([
    [
      "una sesión de recuperación",
      {
        sub: "user-1",
        amr: [{ method: "recovery" }],
        app_metadata: { role: "admin_general" },
      },
    ],
    [
      "una AMR inválida",
      {
        sub: "user-1",
        amr: [],
        app_metadata: { role: "admin_general" },
      },
    ],
    [
      "una AMR malformada",
      {
        sub: "user-1",
        amr: [null],
        app_metadata: {},
      },
    ],
  ])(
    "deniega el inicio de sesión y cierra la sesión local con %s",
    async (_caso, claims) => {
      const { from, signOut } = mockSupabase({ claims });

      const result = await iniciarSesion(VALID_INPUT, "socio");

      expect(result).toEqual({ ok: false, message: MENSAJE_ERROR_GENERAL });
      expect(from).not.toHaveBeenCalled();
      expect(signOut).toHaveBeenCalledWith({ scope: "local" });
    },
  );

  it("deniega el acceso administrativo si la sesión verificada es de recuperación", async () => {
    const { from, signOut, rpc } = mockSupabase({
      claims: {
        sub: "admin-1",
        amr: [{ method: "recovery" }],
        app_metadata: { role: "admin_general" },
      },
    });

    const result = await iniciarSesion(VALID_INPUT, "admin");

    expect(result).toEqual({ ok: false, message: MENSAJE_ERROR_GENERAL });
    expect(rpc).not.toHaveBeenCalled();
    expect(from).not.toHaveBeenCalled();
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("deniega el acceso administrativo si getClaims devuelve error sin consultar el bloqueo", async () => {
    const { from, signOut, rpc } = mockSupabase({
      user: { id: "admin-1", app_metadata: { role: "admin_general" } },
      claimsError: { status: 500, code: "unexpected", message: "token secreto" },
    });

    const result = await iniciarSesion(VALID_INPUT, "admin");

    expect(result).toEqual({ ok: false, message: MENSAJE_ERROR_GENERAL });
    expect(rpc).not.toHaveBeenCalled();
    expect(from).not.toHaveBeenCalled();
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token secreto");
  });

  it("deniega el acceso si getClaims devuelve un error", async () => {
    const { from, signOut } = mockSupabase({
      claimsError: { status: 500, code: "unexpected", message: "token secreto" },
    });

    const result = await iniciarSesion(VALID_INPUT, "socio");

    expect(result).toEqual({ ok: false, message: MENSAJE_ERROR_GENERAL });
    expect(from).not.toHaveBeenCalled();
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "Error al verificar la sesión con Supabase Auth.",
      { status: 500, code: "unexpected" },
    );
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token secreto");
  });
});

describe("cerrarSesionAction", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    createClientMock.mockReset();
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it.each([
    ["admin", "/admin/login"],
    ["socio", "/login"],
    ["otro", "/login"],
    [null, "/login"],
  ])("cierra la sesión local y redirige al destino para %s", async (destino, expected) => {
    const { signOut } = mockSupabase();
    const formData = new FormData();
    if (destino !== null) formData.set("destino", destino);

    await expect(cerrarSesionAction(formData)).rejects.toThrow(`REDIRECT:${expected}`);
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("redirige aunque falle el cierre de sesión en Supabase", async () => {
    const { signOut } = mockSupabase({
      signOutError: { message: "sin conexión", status: 500 },
    });
    const formData = new FormData();
    formData.set("destino", "admin");

    await expect(cerrarSesionAction(formData)).rejects.toThrow("REDIRECT:/admin/login");
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(consoleErrorSpy).toHaveBeenCalledWith("No se pudo cerrar la sesión.", {
      status: 500,
      code: undefined,
    });
  });
});
