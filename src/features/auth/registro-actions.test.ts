import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/server";
import { registrarSocio } from "./registro-actions";

const headersMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

vi.mock("next/headers", () => ({
  headers: headersMock,
}));

const createClientMock = vi.mocked(createClient);

const MENSAJE_EXITO =
  "Si el correo electrónico está disponible, vas a recibir un enlace para confirmar tu cuenta. Después, un administrador va a revisar tu solicitud.";
const MENSAJE_ERROR_GENERAL =
  "No pudimos completar el registro. Intentá nuevamente en unos minutos.";

const validInput = {
  dni: "30123456",
  nombre: "Ana",
  apellido: "Pérez",
  fechaNacimiento: "1990-05-10",
  telefono: "11 2345-6789",
  email: "ana@club.org",
  password: "ClaveSegura1",
  confirmPassword: "ClaveSegura1",
  aceptaTerminos: true,
};

function mockSupabase(
  options: {
    signUpResult?: { data: unknown; error: unknown };
  } = {},
) {
  const signUp = vi.fn().mockResolvedValue(
    options.signUpResult ?? { data: { user: { identities: [{ id: "1" }] } }, error: null },
  );

  createClientMock.mockResolvedValue({ auth: { signUp } } as never);
  return { signUp };
}

describe("registrarSocio", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    createClientMock.mockReset();
    headersMock.mockReset();
    headersMock.mockResolvedValue(new Headers({ origin: "http://localhost:3000" }));
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    consoleErrorSpy.mockRestore();
  });

  it("rechaza datos inválidos en el servidor sin llamar a Supabase", async () => {
    const result = await registrarSocio({ ...validInput, aceptaTerminos: false });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.fieldErrors?.aceptaTerminos).toBe(
        "Tenés que aceptar los términos y condiciones.",
      );
    }
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("rechaza un correo de más de 254 caracteres sin llamar a Supabase", async () => {
    const emailLargo = `${"a".repeat(246)}@club.org`;

    const result = await registrarSocio({ ...validInput, email: emailLargo });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.fieldErrors?.email).toBe("El correo electrónico es demasiado largo.");
    }
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("registra en Supabase Auth con metadata y callback de confirmación sin consultar DNI", async () => {
    const { signUp } = mockSupabase();

    const result = await registrarSocio(validInput);

    expect(result).toEqual({ ok: true, message: MENSAJE_EXITO });
    expect(signUp).toHaveBeenCalledWith({
      email: "ana@club.org",
      password: "ClaveSegura1",
      options: {
        data: {
          dni: "30123456",
          nombre: "Ana",
          apellido: "Pérez",
          fecha_nacimiento: "1990-05-10",
          telefono: "11 2345-6789",
        },
        emailRedirectTo: "http://localhost:3000/auth/callback?flujo=confirmacion",
      },
    });
  });

  it("prioriza NEXT_PUBLIC_SITE_URL para el callback de confirmación", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://club.example.org/");
    const { signUp } = mockSupabase();

    await registrarSocio(validInput);

    expect(signUp).toHaveBeenCalledWith(
      expect.objectContaining({
        options: expect.objectContaining({
          emailRedirectTo: "https://club.example.org/auth/callback?flujo=confirmacion",
        }),
      }),
    );
    expect(headersMock).not.toHaveBeenCalled();
  });

  it("omite emailRedirectTo si no se puede determinar el origen del sitio", async () => {
    headersMock.mockResolvedValue(new Headers());
    const { signUp } = mockSupabase();

    await registrarSocio(validInput);

    expect(signUp).toHaveBeenCalledWith({
      email: "ana@club.org",
      password: "ClaveSegura1",
      options: {
        data: {
          dni: "30123456",
          nombre: "Ana",
          apellido: "Pérez",
          fecha_nacimiento: "1990-05-10",
          telefono: "11 2345-6789",
        },
      },
    });
  });

  it("devuelve el mensaje genérico de éxito cuando Supabase devuelve identidades vacías", async () => {
    mockSupabase({
      signUpResult: { data: { user: { identities: [] } }, error: null },
    });

    const result = await registrarSocio(validInput);

    expect(result).toEqual({ ok: true, message: MENSAJE_EXITO });
    expect(consoleErrorSpy).not.toHaveBeenCalled();
  });

  it.each(["user_already_exists", "email_exists"])(
    "no revela que el correo ya existe cuando Supabase devuelve el código %s",
    async (code) => {
      mockSupabase({
        signUpResult: {
          data: { user: null },
          error: { status: 422, code, message: "User already registered" },
        },
      });

      const result = await registrarSocio(validInput);

      expect(result).toEqual({ ok: true, message: MENSAJE_EXITO });
      expect(consoleErrorSpy).not.toHaveBeenCalled();
    },
  );

  it("mapea la contraseña débil a un error de campo", async () => {
    mockSupabase({
      signUpResult: {
        data: null,
        error: { status: 422, code: "weak_password", message: "Password is too weak" },
      },
    });

    const result = await registrarSocio(validInput);

    expect(result).toEqual({
      ok: false,
      message: "Revisá los datos ingresados.",
      fieldErrors: {
        password: "Esa contraseña no es lo suficientemente segura. Elegí una diferente.",
      },
    });
    expect(consoleErrorSpy).not.toHaveBeenCalled();
  });

  it("mapea el correo inválido informado por Auth a un error de campo", async () => {
    mockSupabase({
      signUpResult: {
        data: null,
        error: { status: 400, code: "email_address_invalid", message: "Invalid email" },
      },
    });

    const result = await registrarSocio(validInput);

    expect(result).toEqual({
      ok: false,
      message: "Revisá los datos ingresados.",
      fieldErrors: { email: "Ingresá un correo electrónico válido." },
    });
  });

  it("traduce el límite de intentos a un mensaje seguro sin registrar el error", async () => {
    mockSupabase({
      signUpResult: {
        data: null,
        error: { status: 429, message: "Too many requests" },
      },
    });

    const result = await registrarSocio(validInput);

    expect(result).toEqual({
      ok: false,
      message: "Demasiados intentos. Esperá unos minutos y volvé a intentar.",
    });
    expect(consoleErrorSpy).not.toHaveBeenCalled();
  });

  it.each([
    [
      "signup_disabled",
      "El registro con correo electrónico no está disponible en este momento. Comunicate con la administración del club.",
    ],
    [
      "email_provider_disabled",
      "El registro con correo electrónico no está disponible en este momento. Comunicate con la administración del club.",
    ],
    [
      "captcha_failed",
      "No pudimos verificar que no sos un robot. Recargá la página e intentá nuevamente.",
    ],
    ["validation_failed", "Revisá los datos ingresados."],
  ])("mapea el código %s a un mensaje seguro", async (code, expected) => {
    mockSupabase({
      signUpResult: {
        data: null,
        error: { status: 422, code, message: "Error de Auth" },
      },
    });

    const result = await registrarSocio(validInput);

    expect(result).toEqual({ ok: false, message: expected });
    expect(consoleErrorSpy).not.toHaveBeenCalled();
  });

  it("no mapea un 422 desconocido a correo duplicado y registra solo metadata segura", async () => {
    mockSupabase({
      signUpResult: {
        data: null,
        error: {
          status: 422,
          message: "Unprocessable entity with ana@club.org and ClaveSegura1",
        },
      },
    });

    const result = await registrarSocio(validInput);

    expect(result).toEqual({ ok: false, message: MENSAJE_ERROR_GENERAL });
    if (!result.ok) {
      expect(result.fieldErrors).toBeUndefined();
    }
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "Error al registrar socio en Supabase Auth.",
      { status: 422, code: undefined },
    );
    const logged = JSON.stringify(consoleErrorSpy.mock.calls);
    expect(logged).not.toContain("ana@club.org");
    expect(logged).not.toContain("ClaveSegura1");
    expect(logged).not.toContain("Unprocessable entity");
  });

  it("devuelve un error general ante un fallo desconocido con código de Auth", async () => {
    mockSupabase({
      signUpResult: {
        data: null,
        error: { status: 500, code: "unexpected_failure", message: "Database error" },
      },
    });

    const result = await registrarSocio(validInput);

    expect(result).toEqual({ ok: false, message: MENSAJE_ERROR_GENERAL });
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "Error al registrar socio en Supabase Auth.",
      { status: 500, code: "unexpected_failure" },
    );
  });
});
