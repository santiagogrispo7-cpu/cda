import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ForgotPasswordForm } from "./forgot-password-form";
import { solicitarRecuperacion } from "./recuperacion-actions";

vi.mock("./recuperacion-actions", () => ({
  solicitarRecuperacion: vi.fn(),
}));

const solicitarRecuperacionMock = vi.mocked(solicitarRecuperacion);

describe("ForgotPasswordForm", () => {
  beforeEach(() => {
    solicitarRecuperacionMock.mockReset();
  });

  it("valida el correo electrónico", async () => {
    const user = userEvent.setup();
    render(<ForgotPasswordForm />);

    await user.click(screen.getByRole("button", { name: "Enviar enlace de recuperación" }));

    expect(screen.getByText("Ingresá tu correo electrónico.")).toBeInTheDocument();
    expect(solicitarRecuperacionMock).not.toHaveBeenCalled();
  });

  it("rechaza un correo inválido antes de llamar al servidor", async () => {
    const user = userEvent.setup();
    render(<ForgotPasswordForm />);

    await user.type(screen.getByLabelText("Correo electrónico"), "correo-invalido");
    await user.click(screen.getByRole("button", { name: "Enviar enlace de recuperación" }));

    expect(screen.getByText("Ingresá un correo electrónico válido.")).toBeInTheDocument();
    expect(solicitarRecuperacionMock).not.toHaveBeenCalled();
  });

  it("muestra la confirmación tras solicitar la recuperación", async () => {
    const user = userEvent.setup();
    solicitarRecuperacionMock.mockResolvedValue({
      ok: true,
      message:
        "Si existe una cuenta con ese correo, vas a recibir un enlace para restablecer tu contraseña.",
    });
    render(<ForgotPasswordForm />);

    await user.type(screen.getByLabelText("Correo electrónico"), "socio@club.org");
    await user.click(screen.getByRole("button", { name: "Enviar enlace de recuperación" }));

    expect(await screen.findByText("Revisá tu correo")).toBeInTheDocument();
    expect(screen.getByText(/si existe una cuenta con ese correo/i)).toBeInTheDocument();
    expect(solicitarRecuperacionMock).toHaveBeenCalledWith(
      { email: "socio@club.org" },
      "socio",
    );

    await user.click(screen.getByRole("button", { name: "Usar otro correo" }));
    expect(screen.getByLabelText("Correo electrónico")).toHaveValue("socio@club.org");
  });

  it("envía el contexto administrativo al solicitar la recuperación", async () => {
    const user = userEvent.setup();
    solicitarRecuperacionMock.mockResolvedValue({ ok: true, message: "Listo." });
    render(<ForgotPasswordForm acceso="admin" />);

    await user.type(screen.getByLabelText("Correo electrónico"), "admin@club.org");
    await user.click(screen.getByRole("button", { name: "Enviar enlace de recuperación" }));

    await waitFor(() =>
      expect(solicitarRecuperacionMock).toHaveBeenCalledWith(
        { email: "admin@club.org" },
        "admin",
      ),
    );
  });

  it("muestra el error del servidor y vuelve a habilitar el formulario", async () => {
    const user = userEvent.setup();
    solicitarRecuperacionMock.mockResolvedValue({
      ok: false,
      message: "No pudimos enviar el correo de recuperación. Intentá nuevamente en unos minutos.",
    });
    render(<ForgotPasswordForm />);

    await user.type(screen.getByLabelText("Correo electrónico"), "socio@club.org");
    await user.click(screen.getByRole("button", { name: "Enviar enlace de recuperación" }));

    expect(
      await screen.findByText(
        "No pudimos enviar el correo de recuperación. Intentá nuevamente en unos minutos.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Enviar enlace de recuperación" })).toBeEnabled();
  });

  it("muestra errores de campo devueltos por el servidor", async () => {
    const user = userEvent.setup();
    solicitarRecuperacionMock.mockResolvedValue({
      ok: false,
      message: "Revisá los datos ingresados.",
      fieldErrors: { email: "Ingresá un correo electrónico válido." },
    });
    render(<ForgotPasswordForm />);

    await user.type(screen.getByLabelText("Correo electrónico"), "socio@club.org");
    await user.click(screen.getByRole("button", { name: "Enviar enlace de recuperación" }));

    expect(await screen.findByText("Revisá los datos ingresados.")).toBeInTheDocument();
    expect(screen.getByText("Ingresá un correo electrónico válido.")).toBeInTheDocument();
  });

  it("deshabilita el botón mientras envía la solicitud", async () => {
    const user = userEvent.setup();
    let resolveRequest: (value: Awaited<ReturnType<typeof solicitarRecuperacion>>) => void =
      () => {};
    solicitarRecuperacionMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRequest = resolve;
        }),
    );
    render(<ForgotPasswordForm />);

    await user.type(screen.getByLabelText("Correo electrónico"), "socio@club.org");
    await user.click(screen.getByRole("button", { name: "Enviar enlace de recuperación" }));

    expect(await screen.findByRole("button", { name: "Enviando..." })).toBeDisabled();
    expect(screen.getByLabelText("Correo electrónico")).toBeDisabled();

    resolveRequest({ ok: true, message: "Listo." });

    expect(await screen.findByText("Revisá tu correo")).toBeInTheDocument();
  });
});
