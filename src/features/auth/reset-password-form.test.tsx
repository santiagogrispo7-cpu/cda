import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ResetPasswordForm } from "./reset-password-form";
import { restablecerContrasena } from "./recuperacion-actions";

const replaceMock = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: replaceMock }),
}));

vi.mock("./recuperacion-actions", () => ({
  restablecerContrasena: vi.fn(),
}));

const restablecerContrasenaMock = vi.mocked(restablecerContrasena);

const MENSAJE_ACTUALIZADA =
  "Tu contraseña se actualizó correctamente. Volvé a iniciar sesión con la nueva contraseña.";

async function fillPasswords(
  user: ReturnType<typeof userEvent.setup>,
  password = "ClaveNueva1",
  confirmPassword = "ClaveNueva1",
) {
  await user.type(screen.getByLabelText("Contraseña nueva"), password);
  await user.type(screen.getByLabelText("Confirmar contraseña nueva"), confirmPassword);
}

describe("ResetPasswordForm", () => {
  beforeEach(() => {
    restablecerContrasenaMock.mockReset();
    replaceMock.mockReset();
  });

  it("valida que ambas contraseñas coincidan", async () => {
    const user = userEvent.setup();
    render(<ResetPasswordForm />);

    await fillPasswords(user, "ClaveNueva1", "OtraClave2");
    await user.click(screen.getByRole("button", { name: "Guardar contraseña" }));

    expect(screen.getByText("Las contraseñas no coinciden.")).toBeInTheDocument();
    expect(restablecerContrasenaMock).not.toHaveBeenCalled();
  });

  it("rechaza una contraseña que no cumple los requisitos de seguridad", async () => {
    const user = userEvent.setup();
    render(<ResetPasswordForm />);

    await fillPasswords(user, "nueva-clave", "nueva-clave");
    await user.click(screen.getByRole("button", { name: "Guardar contraseña" }));

    expect(
      screen.getByText("La contraseña debe incluir al menos una letra mayúscula."),
    ).toBeInTheDocument();
    expect(restablecerContrasenaMock).not.toHaveBeenCalled();
  });

  it("redirige al login de socio con confirmación tras guardar la contraseña nueva", async () => {
    const user = userEvent.setup();
    restablecerContrasenaMock.mockResolvedValue({
      ok: true,
      message: MENSAJE_ACTUALIZADA,
      redirectTo: "/login?contrasena-actualizada=1",
    });
    render(<ResetPasswordForm />);

    await fillPasswords(user);
    await user.click(screen.getByRole("button", { name: "Guardar contraseña" }));

    await waitFor(() =>
      expect(replaceMock).toHaveBeenCalledWith("/login?contrasena-actualizada=1"),
    );
    expect(restablecerContrasenaMock).toHaveBeenCalledWith({
      password: "ClaveNueva1",
      confirmPassword: "ClaveNueva1",
    });
    expect(screen.queryByText("Contraseña actualizada")).not.toBeInTheDocument();
  });

  it("redirige al login administrativo cuando el servidor cambia el destino", async () => {
    const user = userEvent.setup();
    restablecerContrasenaMock.mockResolvedValue({
      ok: true,
      message: MENSAJE_ACTUALIZADA,
      redirectTo: "/admin/login?contrasena-actualizada=1",
    });
    render(<ResetPasswordForm />);

    await fillPasswords(user);
    await user.click(screen.getByRole("button", { name: "Guardar contraseña" }));

    await waitFor(() =>
      expect(replaceMock).toHaveBeenCalledWith("/admin/login?contrasena-actualizada=1"),
    );
  });

  it("muestra el error del servidor y el enlace para pedir otro enlace", async () => {
    const user = userEvent.setup();
    restablecerContrasenaMock.mockResolvedValue({
      ok: false,
      message: "El enlace para restablecer la contraseña venció o no es válido. Pedí uno nuevo.",
    });
    render(<ResetPasswordForm forgotPasswordHref="/recuperar-contrasena?acceso=admin" />);

    await fillPasswords(user);
    await user.click(screen.getByRole("button", { name: "Guardar contraseña" }));

    expect(
      await screen.findByText(
        "El enlace para restablecer la contraseña venció o no es válido. Pedí uno nuevo.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "solicitá uno nuevo" })).toHaveAttribute(
      "href",
      "/recuperar-contrasena?acceso=admin",
    );
    expect(screen.getByRole("button", { name: "Guardar contraseña" })).toBeEnabled();
    expect(replaceMock).not.toHaveBeenCalled();
  });

  it("deshabilita el formulario mientras guarda la contraseña", async () => {
    const user = userEvent.setup();
    let resolveRequest: (value: Awaited<ReturnType<typeof restablecerContrasena>>) => void =
      () => {};
    restablecerContrasenaMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRequest = resolve;
        }),
    );
    render(<ResetPasswordForm />);

    await fillPasswords(user);
    await user.click(screen.getByRole("button", { name: "Guardar contraseña" }));

    expect(await screen.findByRole("button", { name: "Guardando..." })).toBeDisabled();
    expect(screen.getByLabelText("Contraseña nueva")).toBeDisabled();
    expect(screen.getByLabelText("Confirmar contraseña nueva")).toBeDisabled();

    resolveRequest({
      ok: true,
      message: MENSAJE_ACTUALIZADA,
      redirectTo: "/login?contrasena-actualizada=1",
    });

    await waitFor(() =>
      expect(replaceMock).toHaveBeenCalledWith("/login?contrasena-actualizada=1"),
    );
  });

  it("muestra un error seguro si la acción lanza una excepción", async () => {
    const user = userEvent.setup();
    restablecerContrasenaMock.mockRejectedValue(new Error("Error de red"));
    render(<ResetPasswordForm />);

    await fillPasswords(user);
    await user.click(screen.getByRole("button", { name: "Guardar contraseña" }));

    expect(
      await screen.findByText(
        "No pudimos actualizar tu contraseña. Intentá nuevamente en unos minutos.",
      ),
    ).toBeInTheDocument();
    expect(replaceMock).not.toHaveBeenCalled();
  });
});
