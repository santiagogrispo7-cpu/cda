import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/server";
import {
  esEmailAdministrativoServidor,
  solicitarRecuperacionAdminServidor,
} from "./admin-recovery/server";
import { invalidarSesionRecuperacionServidor } from "./recuperacion-sesion/server";
import {
  restablecerContrasena,
  solicitarRecuperacion,
} from "./recuperacion-actions";

const headersMock = vi.hoisted(() => vi.fn());

vi.mock("next/headers", () => ({
  headers: headersMock,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

vi.mock("./admin-recovery/server", () => ({
  solicitarRecuperacionAdminServidor: vi.fn(),
  esEmailAdministrativoServidor: vi.fn(),
}));

vi.mock("./recuperacion-sesion/server", () => ({
  invalidarSesionRecuperacionServidor: vi.fn(),
}));

const createClientMock = vi.mocked(createClient);
const solicitarRecuperacionAdminServidorMock = vi.mocked(
  solicitarRecuperacionAdminServidor,
);
const esEmailAdministrativoServidorMock = vi.mocked(
  esEmailAdministrativoServidor,
);
const invalidarSesionRecuperacionServidorMock = vi.mocked(
  invalidarSesionRecuperacionServidor,
);

type AuthErrorMock = {
  message?: string;
  status?: number;
  code?: string;
};

const RECOVERY_CLAIMS = {
  sub: "user-1",
  session_id: "11111111-1111-4111-8111-111111111111",
  amr: [{ method: "recovery" }],
  app_metadata: {},
};

const OTP_RECOVERY_CLAIMS = {
  sub: "user-1",
  session_id: "22222222-2222-4222-8222-222222222222",
  amr: [{ method: "otp" }],
  app_metadata: {},
};

const NORMAL_CLAIMS = {
  sub: "user-1",
  session_id: "33333333-3333-4333-8333-333333333333",
  amr: [{ method: "password" }],
  app_metadata: {},
};

const MENSAJE_CONTRASENA_ACTUALIZADA =
  "Tu contraseña se actualizó correctamente. Volvé a iniciar sesión con la nueva contraseña.";
const MENSAJE_ENLACE_INVALIDO =
  "El enlace para restablecer la contraseña venció o no es válido. Pedí uno nuevo.";

function mockSupabase(
  options: {
    resetError?: AuthErrorMock | null;
    updateError?: AuthErrorMock | null;
    claims?: unknown;
    claimsData?: { data: { claims: unknown } | null; error: unknown } | null;
    claimsError?: unknown;
    signOutGlobalError?: AuthErrorMock | null;
    signOutLocalError?: AuthErrorMock | null;
    signOutGlobalRejects?: boolean;
    signOutLocalRejects?: boolean;
    getUserData?: { data: { user: unknown } | null; error: unknown } | null;
    getUserError?: unknown;
    autorizacionRecuperacion?: unknown;
    autorizacionError?: unknown;
    autorizacionRejects?: boolean;
    registroRecuperacion?: unknown;
    registroError?: unknown;
    registroRejects?: boolean;
  } = {},
) {
  const resetPasswordForEmail = vi.fn().mockResolvedValue({
    data: {},
    error: options.resetError ?? null,
  });
  const updateUser = vi.fn().mockResolvedValue({
    data: { user: { id: "user-1" } },
    error: options.updateError ?? null,
  });
  const getClaims = vi.fn().mockResolvedValue(
    options.claimsError
      ? { data: null, error: options.claimsError }
      : options.claimsData !== undefined
        ? options.claimsData
        : {
            data: {
              claims: options.claims !== undefined ? options.claims : RECOVERY_CLAIMS,
            },
            error: null,
          },
  );
  const signOut = vi.fn().mockImplementation(async ({ scope }: { scope: string }) => {
    if (scope === "global") {
      if (options.signOutGlobalRejects) {
        throw new Error("Error de red con token secreto");
      }
      return { error: options.signOutGlobalError ?? null };
    }

    if (options.signOutLocalRejects) {
      throw new Error("Error de red local con token secreto");
    }
    return { error: options.signOutLocalError ?? null };
  });
  const getUser = vi.fn().mockResolvedValue(
    options.getUserError
      ? { data: null, error: options.getUserError }
      : options.getUserData !== undefined
        ? options.getUserData
        : {
            data: {
              user: {
                id: "user-1",
                app_metadata: {},
              },
            },
            error: null,
          },
  );

  const rpc = vi.fn().mockImplementation(async (nombre: string) => {
    if (nombre === "sesion_recuperacion_autorizada") {
      if (options.autorizacionRejects) {
        throw new Error("fallo con token secreto");
      }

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
      if (options.registroRejects) {
        throw new Error("fallo con token secreto");
      }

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

  createClientMock.mockResolvedValue({
    auth: {
      resetPasswordForEmail,
      updateUser,
      getClaims,
      signOut,
      getUser,
    },
    rpc,
  } as never);

  return { resetPasswordForEmail, updateUser, getClaims, signOut, getUser, rpc };
}

function getRedirectTo(call: unknown[] | undefined): string | undefined {
  const options = call?.[1] as { redirectTo?: string } | undefined;
  return options?.redirectTo;
}

describe("solicitarRecuperacion", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    createClientMock.mockReset();
    solicitarRecuperacionAdminServidorMock.mockReset();
    esEmailAdministrativoServidorMock.mockReset();
    headersMock.mockReset();
    headersMock.mockResolvedValue(new Headers({ origin: "http://localhost:3000" }));
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    consoleErrorSpy.mockRestore();
  });

  it("valida el correo sin llamar a Supabase", async () => {
    const result = await solicitarRecuperacion({ email: "invalido" }, "socio");

    expect(result).toEqual({
      ok: false,
      message: "Revisá los datos ingresados.",
      fieldErrors: { email: "Ingresá un correo electrónico válido." },
    });
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("rechaza un contexto de acceso inválido sin llamar a Supabase", async () => {
    const result = await solicitarRecuperacion({ email: "socio@club.org" }, "otro");

    expect(result).toEqual({
      ok: false,
      message: "No pudimos enviar el correo de recuperación. Intentá nuevamente en unos minutos.",
    });
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("envía la recuperación de socio con callback al restablecimiento", async () => {
    esEmailAdministrativoServidorMock.mockResolvedValue({ ok: true, data: false });
    const { resetPasswordForEmail } = mockSupabase();

    const result = await solicitarRecuperacion(
      { email: "  socio@club.org  " },
      "socio",
    );

    expect(result).toEqual({
      ok: true,
      message:
        "Si existe una cuenta con ese correo, vas a recibir un enlace para restablecer tu contraseña.",
    });
    expect(esEmailAdministrativoServidorMock).toHaveBeenCalledWith("socio@club.org");
    const call = resetPasswordForEmail.mock.calls[0];
    expect(call?.[0]).toBe("socio@club.org");
    const redirectTo = getRedirectTo(call);
    expect(redirectTo).toBeDefined();
    const url = new URL(redirectTo ?? "");
    expect(url.origin).toBe("http://localhost:3000");
    expect(url.pathname).toBe("/auth/callback");
    expect(url.searchParams.get("next")).toBe("/restablecer-contrasena");
  });

  it("deriva al flujo administrativo si el correo de socio es de una cuenta admin", async () => {
    esEmailAdministrativoServidorMock.mockResolvedValue({ ok: true, data: true });
    solicitarRecuperacionAdminServidorMock.mockResolvedValue({
      ok: true,
      message:
        "Si existe una cuenta con ese correo, vas a recibir un enlace para restablecer tu contraseña.",
    });

    const result = await solicitarRecuperacion({ email: "admin@club.org" }, "socio");

    expect(result).toEqual({
      ok: true,
      message:
        "Si existe una cuenta con ese correo, vas a recibir un enlace para restablecer tu contraseña.",
    });
    expect(esEmailAdministrativoServidorMock).toHaveBeenCalledWith("admin@club.org");
    expect(solicitarRecuperacionAdminServidorMock).toHaveBeenCalledWith("admin@club.org");
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("deniega de forma segura si la verificación de correo admin falla", async () => {
    esEmailAdministrativoServidorMock.mockResolvedValue({
      ok: false,
      error: { tipo: "db", codigo: "42501" },
    });

    const result = await solicitarRecuperacion({ email: "admin@club.org" }, "socio");

    expect(result).toEqual({
      ok: false,
      message: "No pudimos enviar el correo de recuperación. Intentá nuevamente en unos minutos.",
    });
    expect(esEmailAdministrativoServidorMock).toHaveBeenCalledWith("admin@club.org");
    expect(createClientMock).not.toHaveBeenCalled();
    expect(solicitarRecuperacionAdminServidorMock).not.toHaveBeenCalled();
  });

  it("delega la recuperación administrativa al flujo propio sin usar el correo nativo de Supabase", async () => {
    esEmailAdministrativoServidorMock.mockResolvedValue({ ok: true, data: false });
    solicitarRecuperacionAdminServidorMock.mockResolvedValue({
      ok: true,
      message:
        "Si existe una cuenta con ese correo, vas a recibir un enlace para restablecer tu contraseña.",
    });

    const result = await solicitarRecuperacion({ email: "  admin@club.org  " }, "admin");

    expect(result).toEqual({
      ok: true,
      message:
        "Si existe una cuenta con ese correo, vas a recibir un enlace para restablecer tu contraseña.",
    });
    expect(solicitarRecuperacionAdminServidorMock).toHaveBeenCalledWith("admin@club.org");
    expect(createClientMock).not.toHaveBeenCalled();
    expect(headersMock).not.toHaveBeenCalled();
  });

  it("devuelve el error seguro del flujo administrativo sin usar Supabase Auth nativo", async () => {
    esEmailAdministrativoServidorMock.mockResolvedValue({ ok: true, data: false });
    solicitarRecuperacionAdminServidorMock.mockResolvedValue({
      ok: false,
      message:
        "No pudimos enviar el correo de recuperación. Intentá nuevamente en unos minutos.",
    });

    const result = await solicitarRecuperacion({ email: "admin@club.org" }, "admin");

    expect(result).toEqual({
      ok: false,
      message:
        "No pudimos enviar el correo de recuperación. Intentá nuevamente en unos minutos.",
    });
    expect(solicitarRecuperacionAdminServidorMock).toHaveBeenCalledWith("admin@club.org");
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("no revela detalles si el flujo administrativo lanza una excepción", async () => {
    esEmailAdministrativoServidorMock.mockResolvedValue({ ok: true, data: false });
    solicitarRecuperacionAdminServidorMock.mockRejectedValue(
      new Error("fallo admin@club.org token-secreto"),
    );

    const result = await solicitarRecuperacion({ email: "admin@club.org" }, "admin");

    expect(result).toEqual({
      ok: false,
      message:
        "No pudimos enviar el correo de recuperación. Intentá nuevamente en unos minutos.",
    });
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "Error inesperado en la recuperación administrativa.",
    );
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token-secreto");
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("prioriza NEXT_PUBLIC_SITE_URL frente a los headers del request", async () => {
    esEmailAdministrativoServidorMock.mockResolvedValue({ ok: true, data: false });
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://club.example.org/");
    const { resetPasswordForEmail } = mockSupabase();

    await solicitarRecuperacion({ email: "socio@club.org" }, "socio");

    const url = new URL(getRedirectTo(resetPasswordForEmail.mock.calls[0]) ?? "");
    expect(url.origin).toBe("https://club.example.org");
    expect(headersMock).not.toHaveBeenCalled();
  });

  it("usa host y protocolo reenviados cuando no hay origin ni URL configurada", async () => {
    esEmailAdministrativoServidorMock.mockResolvedValue({ ok: true, data: false });
    headersMock.mockResolvedValue(
      new Headers({
        "x-forwarded-host": "club.example.org",
        "x-forwarded-proto": "https",
      }),
    );
    const { resetPasswordForEmail } = mockSupabase();

    await solicitarRecuperacion({ email: "socio@club.org" }, "socio");

    const url = new URL(getRedirectTo(resetPasswordForEmail.mock.calls[0]) ?? "");
    expect(url.origin).toBe("https://club.example.org");
  });

  it("omite redirectTo si no se puede determinar el origen del sitio", async () => {
    esEmailAdministrativoServidorMock.mockResolvedValue({ ok: true, data: false });
    headersMock.mockResolvedValue(new Headers());
    const { resetPasswordForEmail } = mockSupabase();

    const result = await solicitarRecuperacion({ email: "socio@club.org" }, "socio");

    expect(result.ok).toBe(true);
    expect(getRedirectTo(resetPasswordForEmail.mock.calls[0])).toBeUndefined();
  });

  it("no revela si el correo existe y devuelve el mismo mensaje de éxito", async () => {
    esEmailAdministrativoServidorMock.mockResolvedValue({ ok: true, data: false });
    const { resetPasswordForEmail } = mockSupabase();

    const result = await solicitarRecuperacion({ email: "noexiste@club.org" }, "socio");

    expect(result).toEqual({
      ok: true,
      message:
        "Si existe una cuenta con ese correo, vas a recibir un enlace para restablecer tu contraseña.",
    });
    expect(resetPasswordForEmail).toHaveBeenCalledTimes(1);
  });

  it("traduce el límite de intentos a un mensaje seguro", async () => {
    esEmailAdministrativoServidorMock.mockResolvedValue({ ok: true, data: false });
    mockSupabase({ resetError: { status: 429 } });

    const result = await solicitarRecuperacion({ email: "socio@club.org" }, "socio");

    expect(result).toEqual({
      ok: false,
      message: "Demasiados intentos. Esperá unos minutos y volvé a intentar.",
    });
    expect(consoleErrorSpy).not.toHaveBeenCalled();
  });

  it("devuelve un error seguro y registra sin datos sensibles ante un fallo desconocido", async () => {
    esEmailAdministrativoServidorMock.mockResolvedValue({ ok: true, data: false });
    mockSupabase({
      resetError: { message: "Database error", status: 500, code: "unexpected" },
    });

    const result = await solicitarRecuperacion({ email: "socio@club.org" }, "socio");

    expect(result).toEqual({
      ok: false,
      message: "No pudimos enviar el correo de recuperación. Intentá nuevamente en unos minutos.",
    });
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "Error al solicitar la recuperación de contraseña.",
      { status: 500, code: "unexpected" },
    );
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("socio@club.org");
  });
});

describe("restablecerContrasena", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    createClientMock.mockReset();
    invalidarSesionRecuperacionServidorMock.mockReset();
    invalidarSesionRecuperacionServidorMock.mockResolvedValue({
      ok: true,
      data: true,
    });
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it("valida los campos sin llamar a Supabase", async () => {
    const mismatch = await restablecerContrasena({
      password: "ClaveNueva1",
      confirmPassword: "OtraClave2",
    });

    expect(mismatch).toEqual({
      ok: false,
      message: "Revisá los datos ingresados.",
      fieldErrors: { confirmPassword: "Las contraseñas no coinciden." },
    });

    const weak = await restablecerContrasena({
      password: "clavesegura1",
      confirmPassword: "clavesegura1",
    });

    expect(weak.ok).toBe(false);
    if (!weak.ok) {
      expect(weak.fieldErrors?.password).toBe(
        "La contraseña debe incluir al menos una letra mayúscula.",
      );
    }
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("actualiza la contraseña con sesión de recuperación, cierra la sesión y redirige al login de socio", async () => {
    const { updateUser, signOut, getUser } = mockSupabase({
      getUserData: {
        data: { user: { id: "user-1", app_metadata: {} } },
        error: null,
      },
    });

    const result = await restablecerContrasena({
      password: "ClaveNueva1",
      confirmPassword: "ClaveNueva1",
    });

    expect(result).toEqual({
      ok: true,
      message: MENSAJE_CONTRASENA_ACTUALIZADA,
      redirectTo: "/login?contrasena-actualizada=1",
    });
    expect(updateUser).toHaveBeenCalledWith({ password: "ClaveNueva1" });
    expect(getUser).toHaveBeenCalledTimes(1);
    expect(invalidarSesionRecuperacionServidorMock).toHaveBeenCalledWith({
      userId: "user-1",
      sessionId: "11111111-1111-4111-8111-111111111111",
    });
    expect(updateUser.mock.invocationCallOrder[0]).toBeLessThan(
      invalidarSesionRecuperacionServidorMock.mock.invocationCallOrder[0] ?? Infinity,
    );
    expect(invalidarSesionRecuperacionServidorMock.mock.invocationCallOrder[0]).toBeLessThan(
      signOut.mock.invocationCallOrder[0] ?? Infinity,
    );
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(signOut).toHaveBeenCalledWith({ scope: "global" });
  });

  it("actualiza la contraseña con sesión OTP autorizada e invalida la autorización exacta antes de cerrar sesión", async () => {
    const { updateUser, signOut, rpc } = mockSupabase({
      claims: OTP_RECOVERY_CLAIMS,
      autorizacionRecuperacion: true,
      getUserData: {
        data: { user: { id: "user-1", app_metadata: {} } },
        error: null,
      },
    });

    const result = await restablecerContrasena({
      password: "ClaveNueva1",
      confirmPassword: "ClaveNueva1",
    });

    expect(result).toEqual({
      ok: true,
      message: MENSAJE_CONTRASENA_ACTUALIZADA,
      redirectTo: "/login?contrasena-actualizada=1",
    });
    expect(rpc).toHaveBeenCalledWith("sesion_recuperacion_autorizada");
    expect(rpc).not.toHaveBeenCalledWith("sesion_recuperacion_registrada");
    expect(updateUser).toHaveBeenCalledWith({ password: "ClaveNueva1" });
    expect(invalidarSesionRecuperacionServidorMock).toHaveBeenCalledWith({
      userId: "user-1",
      sessionId: "22222222-2222-4222-8222-222222222222",
    });
    expect(updateUser.mock.invocationCallOrder[0]).toBeLessThan(
      invalidarSesionRecuperacionServidorMock.mock.invocationCallOrder[0] ?? Infinity,
    );
    expect(invalidarSesionRecuperacionServidorMock.mock.invocationCallOrder[0]).toBeLessThan(
      signOut.mock.invocationCallOrder[0] ?? Infinity,
    );
    expect(signOut).toHaveBeenCalledWith({ scope: "global" });
  });

  it("rechaza el cambio de contraseña con sesión OTP sin autorización ni registro de recuperación", async () => {
    const { updateUser, signOut, rpc } = mockSupabase({
      claims: OTP_RECOVERY_CLAIMS,
      autorizacionRecuperacion: false,
    });

    const result = await restablecerContrasena({
      password: "ClaveNueva1",
      confirmPassword: "ClaveNueva1",
    });

    expect(result).toEqual({ ok: false, message: MENSAJE_ENLACE_INVALIDO });
    expect(rpc).toHaveBeenCalledWith("sesion_recuperacion_autorizada");
    expect(rpc).toHaveBeenCalledWith("sesion_recuperacion_registrada");
    expect(updateUser).not.toHaveBeenCalled();
    expect(invalidarSesionRecuperacionServidorMock).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
  });

  it("rechaza el cambio de contraseña con sesión OTP registrada cuya autorización venció o fue revocada", async () => {
    const { updateUser, signOut, rpc } = mockSupabase({
      claims: OTP_RECOVERY_CLAIMS,
      autorizacionRecuperacion: false,
      registroRecuperacion: true,
    });

    const result = await restablecerContrasena({
      password: "ClaveNueva1",
      confirmPassword: "ClaveNueva1",
    });

    expect(result).toEqual({ ok: false, message: MENSAJE_ENLACE_INVALIDO });
    expect(rpc).toHaveBeenCalledWith("sesion_recuperacion_autorizada");
    expect(rpc).toHaveBeenCalledWith("sesion_recuperacion_registrada");
    expect(updateUser).not.toHaveBeenCalled();
    expect(invalidarSesionRecuperacionServidorMock).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
    expect(consoleErrorSpy).not.toHaveBeenCalled();
  });

  it.each([
    [
      "un error de la RPC",
      { autorizacionError: { status: 500, code: "unexpected", message: "token secreto" } },
    ],
    ["una respuesta no booleana", { autorizacionRecuperacion: null as never }],
    ["una excepción de la RPC", { autorizacionRejects: true }],
    [
      "un error de la RPC de registro",
      {
        autorizacionRecuperacion: false,
        registroError: { status: 500, code: "unexpected", message: "token secreto" },
      },
    ],
    [
      "una respuesta no booleana del registro",
      { autorizacionRecuperacion: false, registroRecuperacion: null as never },
    ],
    [
      "una excepción de la RPC de registro",
      { autorizacionRecuperacion: false, registroRejects: true },
    ],
  ])(
    "rechaza el cambio de contraseña con sesión OTP ante %s",
    async (_caso, options) => {
      const { updateUser, signOut } = mockSupabase({
        claims: OTP_RECOVERY_CLAIMS,
        ...options,
      });

      const result = await restablecerContrasena({
        password: "ClaveNueva1",
        confirmPassword: "ClaveNueva1",
      });

      expect(result).toEqual({ ok: false, message: MENSAJE_ENLACE_INVALIDO });
      expect(updateUser).not.toHaveBeenCalled();
      expect(invalidarSesionRecuperacionServidorMock).not.toHaveBeenCalled();
      expect(signOut).not.toHaveBeenCalled();
      expect(consoleErrorSpy).toHaveBeenCalled();
      expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token secreto");
    },
  );

  it("sigue cerrando la sesión y registra de forma segura si falla la invalidación explícita", async () => {
    const { updateUser, signOut } = mockSupabase({
      claims: OTP_RECOVERY_CLAIMS,
      autorizacionRecuperacion: true,
      getUserData: {
        data: { user: { id: "user-1", app_metadata: {} } },
        error: null,
      },
    });
    invalidarSesionRecuperacionServidorMock.mockResolvedValue({
      ok: false,
      error: { tipo: "db", codigo: "P0002" },
    });

    const result = await restablecerContrasena({
      password: "ClaveNueva1",
      confirmPassword: "ClaveNueva1",
    });

    expect(result.ok).toBe(true);
    expect(updateUser).toHaveBeenCalledWith({ password: "ClaveNueva1" });
    expect(invalidarSesionRecuperacionServidorMock).toHaveBeenCalledWith({
      userId: "user-1",
      sessionId: "22222222-2222-4222-8222-222222222222",
    });
    expect(signOut).toHaveBeenCalledWith({ scope: "global" });
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "No se pudo invalidar la autorización de recuperación tras cambiar la contraseña.",
      { tipo: "db", codigo: "P0002" },
    );
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("ClaveNueva1");
  });

  it.each(["admin_general", "admin_socios", "admin_contenido"] as const)(
    "rechaza el cambio de contraseña nativa para rol administrativo %s antes de updateUser",
    async (role) => {
      const { updateUser, signOut, getUser } = mockSupabase({
        claims: {
          sub: "admin-1",
          amr: [{ method: "recovery" }],
          app_metadata: { role },
        },
        getUserData: {
          data: { user: { id: "admin-1", app_metadata: { role } } },
          error: null,
        },
      });

      const result = await restablecerContrasena({
        password: "ClaveNueva1",
        confirmPassword: "ClaveNueva1",
      });

      expect(result).toEqual({ ok: false, message: MENSAJE_ENLACE_INVALIDO });
      expect(updateUser).not.toHaveBeenCalled();
      expect(getUser).toHaveBeenCalledTimes(1);
      expect(signOut).not.toHaveBeenCalled();
    },
  );

  it.each(["admin_general", "admin_socios", "admin_contenido"] as const)(
    "rechaza el cambio de contraseña con sesión OTP autorizada para rol administrativo %s",
    async (role) => {
      const { updateUser, signOut } = mockSupabase({
        claims: {
          ...OTP_RECOVERY_CLAIMS,
          app_metadata: { role },
        },
        autorizacionRecuperacion: true,
        getUserData: {
          data: { user: { id: "user-1", app_metadata: { role } } },
          error: null,
        },
      });

      const result = await restablecerContrasena({
        password: "ClaveNueva1",
        confirmPassword: "ClaveNueva1",
      });

      expect(result).toEqual({ ok: false, message: MENSAJE_ENLACE_INVALIDO });
      expect(updateUser).not.toHaveBeenCalled();
      expect(invalidarSesionRecuperacionServidorMock).not.toHaveBeenCalled();
      expect(signOut).not.toHaveBeenCalled();
    },
  );

  it.each([{}, { role: "socio" }, { role: "admin" }])(
    "redirige al login de socio si app_metadata no tiene un rol de personal válido (%j)",
    async (appMetadata) => {
      mockSupabase({
        claims: {
          sub: "user-1",
          amr: [{ method: "recovery" }],
          app_metadata: appMetadata,
        },
        getUserData: {
          data: { user: { id: "user-1", app_metadata: appMetadata } },
          error: null,
        },
      });

      const result = await restablecerContrasena({
        password: "ClaveNueva1",
        confirmPassword: "ClaveNueva1",
      });

      expect(result).toEqual({
        ok: true,
        message: MENSAJE_CONTRASENA_ACTUALIZADA,
        redirectTo: "/login?contrasena-actualizada=1",
      });
    },
  );

  it.each([
    ["una sesión normal", { claims: NORMAL_CLAIMS }],
    ["una AMR vacía", { claims: { sub: "user-1", amr: [], app_metadata: {} } }],
    ["una AMR malformada", { claims: { sub: "user-1", amr: [null] } }],
    ["una sesión ausente", { claimsData: { data: null, error: null } }],
    ["claims sin usuario", { claims: { amr: [{ method: "recovery" }] } }],
    ["un error de sesión", { claimsError: { status: 401, code: "session_not_found" } }],
    ["un error inesperado de Auth", { claimsError: { status: 500, code: "unexpected" } }],
  ])(
    "rechaza el cambio de contraseña con %s sin llamar a updateUser",
    async (_caso, options) => {
      const { updateUser, signOut } = mockSupabase(options);

      const result = await restablecerContrasena({
        password: "ClaveNueva1",
        confirmPassword: "ClaveNueva1",
      });

      expect(result).toEqual({ ok: false, message: MENSAJE_ENLACE_INVALIDO });
      expect(updateUser).not.toHaveBeenCalled();
      expect(signOut).not.toHaveBeenCalled();
    },
  );

  it("rechaza el cambio de contraseña si getUser falla", async () => {
    const { updateUser, signOut, getUser } = mockSupabase({
      getUserError: { status: 401, code: "bad_jwt" },
    });

    const result = await restablecerContrasena({
      password: "ClaveNueva1",
      confirmPassword: "ClaveNueva1",
    });

    expect(result).toEqual({ ok: false, message: MENSAJE_ENLACE_INVALIDO });
    expect(getUser).toHaveBeenCalledTimes(1);
    expect(updateUser).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
  });

  it("rechaza el cambio de contraseña si getUser no devuelve usuario", async () => {
    const { updateUser, signOut, getUser } = mockSupabase({
      getUserData: { data: null, error: null },
    });

    const result = await restablecerContrasena({
      password: "ClaveNueva1",
      confirmPassword: "ClaveNueva1",
    });

    expect(result).toEqual({ ok: false, message: MENSAJE_ENLACE_INVALIDO });
    expect(getUser).toHaveBeenCalledTimes(1);
    expect(updateUser).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
  });

  it("exige que la contraseña nueva sea distinta de la anterior", async () => {
    mockSupabase({
      updateError: { code: "same_password", message: "New password should be different" },
      getUserData: {
        data: { user: { id: "user-1", app_metadata: {} } },
        error: null,
      },
    });

    const result = await restablecerContrasena({
      password: "ClaveNueva1",
      confirmPassword: "ClaveNueva1",
    });

    expect(result).toEqual({
      ok: false,
      message: "La contraseña nueva debe ser distinta de la anterior.",
    });
  });

  it("informa cuando la contraseña es demasiado débil", async () => {
    mockSupabase({
      updateError: {
        code: "weak_password",
        message: "Password is known to be weak and easy to guess",
      },
      getUserData: {
        data: { user: { id: "user-1", app_metadata: {} } },
        error: null,
      },
    });

    const result = await restablecerContrasena({
      password: "ClaveNueva1",
      confirmPassword: "ClaveNueva1",
    });

    expect(result).toEqual({
      ok: false,
      message: "Esa contraseña no es lo suficientemente segura. Elegí una diferente.",
    });
  });

  it("informa que el enlace venció cuando la sesión de recuperación no es válida al actualizar", async () => {
    mockSupabase({
      updateError: { status: 401, message: "Invalid JWT", code: "bad_jwt" },
      getUserData: {
        data: { user: { id: "user-1", app_metadata: {} } },
        error: null,
      },
    });

    const result = await restablecerContrasena({
      password: "ClaveNueva1",
      confirmPassword: "ClaveNueva1",
    });

    expect(result).toEqual({
      ok: false,
      message: MENSAJE_ENLACE_INVALIDO,
    });
  });

  it("traduce el límite de intentos a un mensaje seguro", async () => {
    mockSupabase({
      updateError: { status: 429 },
      getUserData: {
        data: { user: { id: "user-1", app_metadata: {} } },
        error: null,
      },
    });

    const result = await restablecerContrasena({
      password: "ClaveNueva1",
      confirmPassword: "ClaveNueva1",
    });

    expect(result).toEqual({
      ok: false,
      message: "Demasiados intentos. Esperá unos minutos y volvé a intentar.",
    });
  });

  it("devuelve un error seguro y registra sin contraseña ante un fallo desconocido", async () => {
    mockSupabase({
      updateError: { message: "Database error", status: 500, code: "unexpected" },
      getUserData: {
        data: { user: { id: "user-1", app_metadata: {} } },
        error: null,
      },
    });

    const result = await restablecerContrasena({
      password: "ClaveNueva1",
      confirmPassword: "ClaveNueva1",
    });

    expect(result).toEqual({
      ok: false,
      message: "No pudimos actualizar tu contraseña. Intentá nuevamente en unos minutos.",
    });
    expect(consoleErrorSpy).toHaveBeenCalledWith("Error al restablecer la contraseña.", {
      status: 500,
      code: "unexpected",
    });
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("ClaveNueva1");
  });

  it("intenta el cierre local si falla el cierre global de sesión", async () => {
    const { signOut } = mockSupabase({
      signOutGlobalError: { message: "Error de red con token secreto", status: 500 },
      getUserData: {
        data: { user: { id: "user-1", app_metadata: {} } },
        error: null,
      },
    });

    const result = await restablecerContrasena({
      password: "ClaveNueva1",
      confirmPassword: "ClaveNueva1",
    });

    expect(result.ok).toBe(true);
    expect(signOut).toHaveBeenNthCalledWith(1, { scope: "global" });
    expect(signOut).toHaveBeenNthCalledWith(2, { scope: "local" });
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "No se pudo cerrar la sesión global tras cambiar la contraseña; se intenta el cierre local.",
      { status: 500, code: undefined },
    );
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token secreto");
  });

  it("intenta el cierre local si el cierre global lanza una excepción", async () => {
    const { signOut } = mockSupabase({
      signOutGlobalRejects: true,
      getUserData: {
        data: { user: { id: "user-1", app_metadata: {} } },
        error: null,
      },
    });

    const result = await restablecerContrasena({
      password: "ClaveNueva1",
      confirmPassword: "ClaveNueva1",
    });

    expect(result.ok).toBe(true);
    expect(signOut).toHaveBeenNthCalledWith(1, { scope: "global" });
    expect(signOut).toHaveBeenNthCalledWith(2, { scope: "local" });
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "Error inesperado al cerrar la sesión global tras cambiar la contraseña; se intenta el cierre local.",
      { status: undefined, code: undefined },
    );
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token secreto");
  });

  it("registra sin exponer secretos si fallan los cierres global y local", async () => {
    const { signOut } = mockSupabase({
      signOutGlobalRejects: true,
      signOutLocalRejects: true,
      getUserData: {
        data: { user: { id: "user-1", app_metadata: {} } },
        error: null,
      },
    });

    const result = await restablecerContrasena({
      password: "ClaveNueva1",
      confirmPassword: "ClaveNueva1",
    });

    expect(result.ok).toBe(true);
    expect(signOut).toHaveBeenCalledTimes(2);
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "Error inesperado al cerrar la sesión local tras cambiar la contraseña.",
      { status: undefined, code: undefined },
    );
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token secreto");
  });
});
