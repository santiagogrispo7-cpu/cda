import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { restablecerContrasenaAdmin } from "./actions";
import {
  MENSAJE_CONTRASENA_DEBIL_ADMIN,
  MENSAJE_ENLACE_ADMIN_INVALIDO,
  MENSAJE_ERROR_RESTABLECER_ADMIN,
} from "./messages";
import { restablecerContrasenaAdminServidor } from "./server";

vi.mock("./server", () => ({
  restablecerContrasenaAdminServidor: vi.fn(),
}));

const servidorMock = vi.mocked(restablecerContrasenaAdminServidor);

const TOKEN = "A".repeat(43);
const PASSWORD = "ClaveNueva1";
const MENSAJE_OK = "Tu contraseña se actualizó correctamente.";

describe("restablecerContrasenaAdmin (server action)", () => {
  let errorSpy: ReturnType<typeof vi.spyOn>;
  let logSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    servidorMock.mockReset();
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    errorSpy.mockRestore();
    logSpy.mockRestore();
  });

  it.each([
    ["objeto nulo", null],
    ["sin token", { password: PASSWORD, confirmPassword: PASSWORD }],
    ["token corto", { token: "corto", password: PASSWORD, confirmPassword: PASSWORD }],
    ["token con caracteres inválidos", { token: `${"A".repeat(42)}+`, password: PASSWORD, confirmPassword: PASSWORD }],
    ["token no string", { token: 123, password: PASSWORD, confirmPassword: PASSWORD }],
  ])("rechaza un enlace inválido (%s) sin llamar al servidor", async (_caso, input) => {
    const resultado = await restablecerContrasenaAdmin(input);

    expect(resultado).toEqual({ ok: false, message: MENSAJE_ENLACE_ADMIN_INVALIDO });
    expect(servidorMock).not.toHaveBeenCalled();
  });

  it("devuelve errores de campo en español cuando la contraseña es débil", async () => {
    const resultado = await restablecerContrasenaAdmin({
      token: TOKEN,
      password: "debil",
      confirmPassword: "debil",
    });

    expect(resultado).toEqual({
      ok: false,
      message: "Revisá los datos ingresados.",
      fieldErrors: {
        password: "La contraseña debe tener al menos 8 caracteres.",
      },
    });
    expect(servidorMock).not.toHaveBeenCalled();
  });

  it("devuelve error de confirmación cuando las contraseñas no coinciden", async () => {
    const resultado = await restablecerContrasenaAdmin({
      token: TOKEN,
      password: PASSWORD,
      confirmPassword: "OtraClave2",
    });

    expect(resultado).toEqual({
      ok: false,
      message: "Revisá los datos ingresados.",
      fieldErrors: {
        confirmPassword: "Las contraseñas no coinciden.",
      },
    });
    expect(servidorMock).not.toHaveBeenCalled();
  });

  it("rechaza una contraseña vacía con ambos errores de campo", async () => {
    const resultado = await restablecerContrasenaAdmin({
      token: TOKEN,
      password: "",
      confirmPassword: "",
    });

    expect(resultado).toEqual({
      ok: false,
      message: "Revisá los datos ingresados.",
      fieldErrors: {
        password: "Ingresá una contraseña nueva.",
        confirmPassword: "Repetí tu contraseña nueva.",
      },
    });
  });

  it("llama al servicio del servidor con token y contraseña únicamente y devuelve su resultado", async () => {
    servidorMock.mockResolvedValue({
      ok: true,
      message: MENSAJE_OK,
      redirectTo: "/admin/login?contrasena-actualizada=1",
    });

    const resultado = await restablecerContrasenaAdmin({
      token: TOKEN,
      password: PASSWORD,
      confirmPassword: PASSWORD,
      userId: "inyectado",
      passwordConfirmation: PASSWORD,
    });

    expect(resultado).toEqual({
      ok: true,
      message: MENSAJE_OK,
      redirectTo: "/admin/login?contrasena-actualizada=1",
    });
    expect(servidorMock).toHaveBeenCalledWith({ token: TOKEN, password: PASSWORD });
    expect(servidorMock.mock.calls[0][0]).not.toHaveProperty("confirmPassword");
    expect(servidorMock.mock.calls[0][0]).not.toHaveProperty("userId");
  });

  it.each([
    { ok: false as const, message: MENSAJE_CONTRASENA_DEBIL_ADMIN },
    { ok: false as const, message: MENSAJE_ENLACE_ADMIN_INVALIDO },
    { ok: false as const, message: MENSAJE_ERROR_RESTABLECER_ADMIN },
  ])("propaga el resultado de error seguro del servidor %o", async (respuesta) => {
    servidorMock.mockResolvedValue(respuesta);

    await expect(
      restablecerContrasenaAdmin({
        token: TOKEN,
        password: PASSWORD,
        confirmPassword: PASSWORD,
      }),
    ).resolves.toEqual(respuesta);
  });

  it("no expone detalles internos si el servidor lanza una excepción y registra solo metadatos seguros", async () => {
    const error = Object.assign(new Error(`secreto ${PASSWORD} ${TOKEN}`), {
      code: "E_INTERNO",
    });
    servidorMock.mockRejectedValue(error);

    const resultado = await restablecerContrasenaAdmin({
      token: TOKEN,
      password: PASSWORD,
      confirmPassword: PASSWORD,
    });

    expect(resultado).toEqual({ ok: false, message: MENSAJE_ERROR_RESTABLECER_ADMIN });
    expect(errorSpy).toHaveBeenCalledWith(
      "Error inesperado al restablecer la contraseña administrativa.",
      { nombre: "Error", codigo: "E_INTERNO" },
    );
    const logs = JSON.stringify([...errorSpy.mock.calls, ...logSpy.mock.calls]);
    expect(logs).not.toContain(PASSWORD);
    expect(logs).not.toContain(TOKEN);
    expect(logs).not.toContain("secreto");
  });

  it("tolera valores lanzados que no son objetos", async () => {
    servidorMock.mockRejectedValue("fallo plano con secreto");

    const resultado = await restablecerContrasenaAdmin({
      token: TOKEN,
      password: PASSWORD,
      confirmPassword: PASSWORD,
    });

    expect(resultado).toEqual({ ok: false, message: MENSAJE_ERROR_RESTABLECER_ADMIN });
    expect(errorSpy).toHaveBeenCalledWith(
      "Error inesperado al restablecer la contraseña administrativa.",
      {},
    );
    const logs = JSON.stringify([...errorSpy.mock.calls, ...logSpy.mock.calls]);
    expect(logs).not.toContain("fallo plano con secreto");
  });
});
