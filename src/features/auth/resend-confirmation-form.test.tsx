import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ResendConfirmationForm } from "./resend-confirmation-form";
import { reenviarConfirmacion } from "./reenvio-confirmacion-actions";

vi.mock("./reenvio-confirmacion-actions", () => ({
  reenviarConfirmacion: vi.fn(),
}));

const reenviarConfirmacionMock = vi.mocked(reenviarConfirmacion);

const MENSAJE_ENVIADO =
  "Si existe una cuenta pendiente de confirmación con ese correo, te enviamos un nuevo enlace.";

describe("ResendConfirmationForm", () => {
  beforeEach(() => {
    reenviarConfirmacionMock.mockReset();
  });

  it("valida que el correo no esté vacío sin llamar al servidor", async () => {
    const user = userEvent.setup();
    render(<ResendConfirmationForm />);

    await user.click(screen.getByRole("button", { name: "Reenviar enlace de confirmación" }));

    expect(screen.getByText("Ingresá tu correo electrónico.")).toBeInTheDocument();
    expect(screen.getByLabelText("Correo electrónico")).toHaveAttribute("aria-invalid", "true");
    expect(reenviarConfirmacionMock).not.toHaveBeenCalled();
  });

  it("rechaza un correo inválido antes de llamar al servidor", async () => {
    const user = userEvent.setup();
    render(<ResendConfirmationForm />);

    await user.type(screen.getByLabelText("Correo electrónico"), "correo-invalido");
    await user.click(screen.getByRole("button", { name: "Reenviar enlace de confirmación" }));

    expect(screen.getByText("Ingresá un correo electrónico válido.")).toBeInTheDocument();
    expect(reenviarConfirmacionMock).not.toHaveBeenCalled();
  });

  it("muestra la confirmación genérica y permite usar otro correo", async () => {
    const user = userEvent.setup();
    reenviarConfirmacionMock.mockResolvedValue({ ok: true, message: MENSAJE_ENVIADO });
    render(<ResendConfirmationForm />);

    await user.type(screen.getByLabelText("Correo electrónico"), "ana@club.org");
    await user.click(screen.getByRole("button", { name: "Reenviar enlace de confirmación" }));

    expect(await screen.findByText("Revisá tu correo")).toBeInTheDocument();
    expect(screen.getByText(MENSAJE_ENVIADO)).toBeInTheDocument();
    expect(reenviarConfirmacionMock).toHaveBeenCalledWith({ email: "ana@club.org" });

    await user.click(screen.getByRole("button", { name: "Usar otro correo" }));
    expect(screen.getByLabelText("Correo electrónico")).toHaveValue("ana@club.org");
  });

  it("muestra errores de campo y feedback devueltos por el servidor", async () => {
    const user = userEvent.setup();
    reenviarConfirmacionMock.mockResolvedValue({
      ok: false,
      message: "Revisá los datos ingresados.",
      fieldErrors: { email: "El correo electrónico es demasiado largo." },
    });
    render(<ResendConfirmationForm />);

    await user.type(screen.getByLabelText("Correo electrónico"), "ana@club.org");
    await user.click(screen.getByRole("button", { name: "Reenviar enlace de confirmación" }));

    expect(
      await screen.findByText("El correo electrónico es demasiado largo."),
    ).toBeInTheDocument();
    expect(screen.getByText("Revisá los datos ingresados.")).toBeInTheDocument();
    expect(screen.getByLabelText("Correo electrónico")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("button", { name: "Reenviar enlace de confirmación" })).toBeEnabled();
  });

  it("muestra el feedback de error general y vuelve a habilitar el formulario", async () => {
    const user = userEvent.setup();
    reenviarConfirmacionMock.mockResolvedValue({
      ok: false,
      message: "Demasiados intentos. Esperá unos minutos y volvé a intentar.",
    });
    render(<ResendConfirmationForm />);

    await user.type(screen.getByLabelText("Correo electrónico"), "ana@club.org");
    await user.click(screen.getByRole("button", { name: "Reenviar enlace de confirmación" }));

    expect(
      await screen.findByText("Demasiados intentos. Esperá unos minutos y volvé a intentar."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reenviar enlace de confirmación" })).toBeEnabled();
  });

  it("deshabilita el botón y el correo mientras envía la solicitud", async () => {
    const user = userEvent.setup();
    let resolveRequest: (value: Awaited<ReturnType<typeof reenviarConfirmacion>>) => void =
      () => {};
    reenviarConfirmacionMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRequest = resolve;
        }),
    );
    render(<ResendConfirmationForm />);

    await user.type(screen.getByLabelText("Correo electrónico"), "ana@club.org");
    await user.click(screen.getByRole("button", { name: "Reenviar enlace de confirmación" }));

    expect(await screen.findByRole("button", { name: "Enviando..." })).toBeDisabled();
    expect(screen.getByLabelText("Correo electrónico")).toBeDisabled();

    resolveRequest({ ok: true, message: MENSAJE_ENVIADO });

    expect(await screen.findByText("Revisá tu correo")).toBeInTheDocument();
  });

  it("muestra un error seguro si la acción lanza una excepción", async () => {
    const user = userEvent.setup();
    reenviarConfirmacionMock.mockRejectedValue(new Error("Error de red"));
    render(<ResendConfirmationForm />);

    await user.type(screen.getByLabelText("Correo electrónico"), "ana@club.org");
    await user.click(screen.getByRole("button", { name: "Reenviar enlace de confirmación" }));

    expect(
      await screen.findByText(
        "No pudimos reenviar el correo de confirmación. Intentá nuevamente en unos minutos.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reenviar enlace de confirmación" })).toBeEnabled();
  });

  it("limpia el error y el feedback al corregir el correo", async () => {
    const user = userEvent.setup();
    reenviarConfirmacionMock.mockResolvedValue({
      ok: false,
      message: "No pudimos reenviar el correo de confirmación. Intentá nuevamente en unos minutos.",
    });
    render(<ResendConfirmationForm />);

    await user.type(screen.getByLabelText("Correo electrónico"), "ana@club.org");
    await user.click(screen.getByRole("button", { name: "Reenviar enlace de confirmación" }));
    expect(
      await screen.findByText(
        "No pudimos reenviar el correo de confirmación. Intentá nuevamente en unos minutos.",
      ),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText("Correo electrónico"), "a");

    await waitFor(() =>
      expect(
        screen.queryByText(
          "No pudimos reenviar el correo de confirmación. Intentá nuevamente en unos minutos.",
        ),
      ).not.toBeInTheDocument(),
    );
  });
});
