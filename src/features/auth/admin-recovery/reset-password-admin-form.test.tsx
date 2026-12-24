import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { restablecerContrasenaAdmin } from "./actions";
import {
  MENSAJE_CONTRASENA_DEBIL_ADMIN,
  MENSAJE_ENLACE_ADMIN_INVALIDO,
  MENSAJE_ERROR_RESTABLECER_ADMIN,
} from "./messages";
import { ResetPasswordAdminForm } from "./reset-password-admin-form";

const replaceMock = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: replaceMock }),
}));

vi.mock("./actions", () => ({
  restablecerContrasenaAdmin: vi.fn(),
}));

const restablecerMock = vi.mocked(restablecerContrasenaAdmin);

const TOKEN = "A".repeat(43);
const MENSAJE_OK =
  "Tu contraseña se actualizó correctamente. Volvé a iniciar sesión con la nueva contraseña.";

async function fillPasswords(
  user: ReturnType<typeof userEvent.setup>,
  password = "ClaveNueva1",
  confirmPassword = "ClaveNueva1",
) {
  await user.type(screen.getByLabelText("Contraseña nueva"), password);
  await user.type(screen.getByLabelText("Confirmar contraseña nueva"), confirmPassword);
}

describe("ResetPasswordAdminForm", () => {
  beforeEach(() => {
    restablecerMock.mockReset();
    replaceMock.mockReset();
  });

  it("valida que ambas contraseñas coincidan antes de llamar al servidor", async () => {
    const user = userEvent.setup();
    render(<ResetPasswordAdminForm token={TOKEN} />);

    await fillPasswords(user, "ClaveNueva1", "OtraClave2");
    await user.click(screen.getByRole("button", { name: "Guardar contraseña" }));

    expect(screen.getByText("Las contraseñas no coinciden.")).toBeInTheDocument();
    expect(restablecerMock).not.toHaveBeenCalled();
  });

  it("rechaza una contraseña que no cumple los requisitos de seguridad", async () => {
    const user = userEvent.setup();
    render(<ResetPasswordAdminForm token={TOKEN} />);

    await fillPasswords(user, "nueva-clave", "nueva-clave");
    await user.click(screen.getByRole("button", { name: "Guardar contraseña" }));

    expect(
      screen.getByText("La contraseña debe incluir al menos una letra mayúscula."),
    ).toBeInTheDocument();
    expect(restablecerMock).not.toHaveBeenCalled();
  });

  it("rechaza el envío si el token del formulario no tiene formato válido", async () => {
    const user = userEvent.setup();
    render(<ResetPasswordAdminForm token="invalido" />);

    await fillPasswords(user);
    await user.click(screen.getByRole("button", { name: "Guardar contraseña" }));

    expect(await screen.findByText(MENSAJE_ENLACE_ADMIN_INVALIDO)).toBeInTheDocument();
    expect(restablecerMock).not.toHaveBeenCalled();
    expect(screen.getByRole("link", { name: "solicitá uno nuevo" })).toHaveAttribute(
      "href",
      "/recuperar-contrasena?acceso=admin",
    );
  });

  it("redirige al login administrativo con confirmación tras guardar la contraseña nueva", async () => {
    const user = userEvent.setup();
    restablecerMock.mockResolvedValue({
      ok: true,
      message: MENSAJE_OK,
      redirectTo: "/admin/login?contrasena-actualizada=1",
    });
    render(<ResetPasswordAdminForm token={TOKEN} />);

    await fillPasswords(user);
    await user.click(screen.getByRole("button", { name: "Guardar contraseña" }));

    await waitFor(() =>
      expect(replaceMock).toHaveBeenCalledWith("/admin/login?contrasena-actualizada=1"),
    );
    expect(restablecerMock).toHaveBeenCalledWith({
      token: TOKEN,
      password: "ClaveNueva1",
      confirmPassword: "ClaveNueva1",
    });
  });

  it("respeta el destino de redirección devuelto por el servidor", async () => {
    const user = userEvent.setup();
    restablecerMock.mockResolvedValue({
      ok: true,
      message: MENSAJE_OK,
      redirectTo: "/otro-destino",
    });
    render(<ResetPasswordAdminForm token={TOKEN} />);

    await fillPasswords(user);
    await user.click(screen.getByRole("button", { name: "Guardar contraseña" }));

    await waitFor(() => expect(replaceMock).toHaveBeenCalledWith("/otro-destino"));
  });

  it("muestra el error del servidor, el enlace para pedir otro enlace y los errores de campo", async () => {
    const user = userEvent.setup();
    restablecerMock.mockResolvedValue({
      ok: false,
      message: "Revisá los datos ingresados.",
      fieldErrors: { password: MENSAJE_CONTRASENA_DEBIL_ADMIN },
    });
    render(<ResetPasswordAdminForm token={TOKEN} />);

    await fillPasswords(user);
    await user.click(screen.getByRole("button", { name: "Guardar contraseña" }));

    expect(await screen.findByText(MENSAJE_CONTRASENA_DEBIL_ADMIN)).toBeInTheDocument();
    expect(screen.getByText("Revisá los datos ingresados.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "solicitá uno nuevo" })).toHaveAttribute(
      "href",
      "/recuperar-contrasena?acceso=admin",
    );
    expect(screen.getByRole("button", { name: "Guardar contraseña" })).toBeEnabled();
    expect(replaceMock).not.toHaveBeenCalled();
  });

  it("muestra el mensaje de enlace inválido cuando el servidor rechaza el token", async () => {
    const user = userEvent.setup();
    restablecerMock.mockResolvedValue({
      ok: false,
      message: MENSAJE_ENLACE_ADMIN_INVALIDO,
    });
    render(<ResetPasswordAdminForm token={TOKEN} />);

    await fillPasswords(user);
    await user.click(screen.getByRole("button", { name: "Guardar contraseña" }));

    expect(await screen.findByText(MENSAJE_ENLACE_ADMIN_INVALIDO)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "solicitá uno nuevo" })).toHaveAttribute(
      "href",
      "/recuperar-contrasena?acceso=admin",
    );
    expect(replaceMock).not.toHaveBeenCalled();
  });

  it("limpia el feedback y el error de campo al editar la contraseña", async () => {
    const user = userEvent.setup();
    restablecerMock.mockResolvedValue({
      ok: false,
      message: "Revisá los datos ingresados.",
      fieldErrors: { password: MENSAJE_CONTRASENA_DEBIL_ADMIN },
    });
    render(<ResetPasswordAdminForm token={TOKEN} />);

    await fillPasswords(user);
    await user.click(screen.getByRole("button", { name: "Guardar contraseña" }));
    expect(await screen.findByText(MENSAJE_CONTRASENA_DEBIL_ADMIN)).toBeInTheDocument();

    await user.type(screen.getByLabelText("Contraseña nueva"), "x");

    expect(screen.queryByText(MENSAJE_CONTRASENA_DEBIL_ADMIN)).not.toBeInTheDocument();
    expect(screen.queryByText("Revisá los datos ingresados.")).not.toBeInTheDocument();
  });

  it("deshabilita el formulario mientras guarda la contraseña y evita dobles envíos", async () => {
    const user = userEvent.setup();
    let resolveRequest: (value: Awaited<ReturnType<typeof restablecerContrasenaAdmin>>) => void =
      () => {};
    restablecerMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRequest = resolve;
        }),
    );
    render(<ResetPasswordAdminForm token={TOKEN} />);

    await fillPasswords(user);
    await user.click(screen.getByRole("button", { name: "Guardar contraseña" }));

    expect(await screen.findByRole("button", { name: "Guardando..." })).toBeDisabled();
    expect(screen.getByLabelText("Contraseña nueva")).toBeDisabled();
    expect(screen.getByLabelText("Confirmar contraseña nueva")).toBeDisabled();

    resolveRequest({
      ok: true,
      message: MENSAJE_OK,
      redirectTo: "/admin/login?contrasena-actualizada=1",
    });

    await waitFor(() =>
      expect(replaceMock).toHaveBeenCalledWith("/admin/login?contrasena-actualizada=1"),
    );
    expect(restablecerMock).toHaveBeenCalledTimes(1);
  });

  it("muestra un error seguro si la acción lanza una excepción", async () => {
    const user = userEvent.setup();
    restablecerMock.mockRejectedValue(new Error("Error de red"));
    render(<ResetPasswordAdminForm token={TOKEN} />);

    await fillPasswords(user);
    await user.click(screen.getByRole("button", { name: "Guardar contraseña" }));

    expect(await screen.findByText(MENSAJE_ERROR_RESTABLECER_ADMIN)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "solicitá uno nuevo" })).toHaveAttribute(
      "href",
      "/recuperar-contrasena?acceso=admin",
    );
    expect(replaceMock).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Guardar contraseña" })).toBeEnabled();
  });
});
