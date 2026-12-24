import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AdminReabrirSolicitud } from "./admin-reabrir-solicitud";
import { reabrirSolicitudAction } from "./solicitudes-actions";

vi.mock("./solicitudes-actions", () => ({
  reabrirSolicitudAction: vi.fn(),
}));

const reabrirActionMock = vi.mocked(reabrirSolicitudAction);
const SOCIO_ID = "8f6d1c2a-3b4e-4f5a-9b6c-7d8e9f0a1b2c";

describe("AdminReabrirSolicitud", () => {
  beforeEach(() => {
    reabrirActionMock.mockReset();
  });

  it.each(["", "   "])(
    "exige un motivo antes de llamar al servidor (%j)",
    async (motivo) => {
      const user = userEvent.setup();
      render(<AdminReabrirSolicitud socioId={SOCIO_ID} />);

      if (motivo) {
        await user.type(screen.getByLabelText("Motivo de reapertura (obligatorio)"), motivo);
      }
      await user.click(screen.getByRole("button", { name: "Reabrir solicitud" }));

      expect(screen.getByText("El motivo de reapertura es obligatorio.")).toBeInTheDocument();
      expect(screen.getByLabelText("Motivo de reapertura (obligatorio)")).toHaveAttribute(
        "aria-invalid",
        "true",
      );
      expect(screen.getByLabelText("Motivo de reapertura (obligatorio)")).toHaveFocus();
      expect(reabrirActionMock).not.toHaveBeenCalled();
    },
  );

  it("envía el identificador y el motivo normalizado al servidor", async () => {
    const user = userEvent.setup();
    reabrirActionMock.mockResolvedValue({ ok: true, message: "Solicitud reabierta." });
    render(<AdminReabrirSolicitud socioId={SOCIO_ID} />);
    const input = screen.getByLabelText("Motivo de reapertura (obligatorio)");

    await user.type(input, "  El socio regularizó la documentación  ");
    await user.click(screen.getByRole("button", { name: "Reabrir solicitud" }));

    expect(await screen.findByText("Solicitud reabierta.")).toBeInTheDocument();
    const formData = reabrirActionMock.mock.calls[0]?.[1];
    expect(formData?.get("socioId")).toBe(SOCIO_ID);
    expect(formData?.get("motivo")).toBe("El socio regularizó la documentación");
    expect(input).toHaveValue("");
    expect(screen.getByRole("button", { name: "Reabrir solicitud" })).toBeEnabled();
  });

  it("muestra los errores de campo devueltos por el servidor y enfoca el motivo", async () => {
    const user = userEvent.setup();
    reabrirActionMock.mockResolvedValue({
      ok: false,
      message: "El motivo es demasiado largo (máximo 300 caracteres).",
      fieldErrors: { motivo: "El motivo es demasiado largo (máximo 300 caracteres)." },
    });
    render(<AdminReabrirSolicitud socioId={SOCIO_ID} />);
    const input = screen.getByLabelText("Motivo de reapertura (obligatorio)");

    await user.type(input, "Regulariza documentación");
    await user.click(screen.getByRole("button", { name: "Reabrir solicitud" }));

    expect(
      await screen.findAllByText("El motivo es demasiado largo (máximo 300 caracteres)."),
    ).toHaveLength(2);
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveFocus();
  });

  it("muestra el error general devuelto por el servidor sin borrar el motivo", async () => {
    const user = userEvent.setup();
    reabrirActionMock.mockResolvedValue({
      ok: false,
      message: "No se pudo reabrir la solicitud. Puede que ya haya sido revisada.",
    });
    render(<AdminReabrirSolicitud socioId={SOCIO_ID} />);
    const input = screen.getByLabelText("Motivo de reapertura (obligatorio)");

    await user.type(input, "Regulariza documentación");
    await user.click(screen.getByRole("button", { name: "Reabrir solicitud" }));

    expect(
      await screen.findByText(
        "No se pudo reabrir la solicitud. Puede que ya haya sido revisada.",
      ),
    ).toBeInTheDocument();
    expect(input).toHaveValue("Regulariza documentación");
    expect(screen.getByRole("button", { name: "Reabrir solicitud" })).toBeEnabled();
  });

  it("deshabilita el formulario mientras reabre la solicitud", async () => {
    const user = userEvent.setup();
    let resolveRequest: (value: Awaited<ReturnType<typeof reabrirSolicitudAction>>) => void =
      () => {};
    reabrirActionMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRequest = resolve;
        }),
    );
    render(<AdminReabrirSolicitud socioId={SOCIO_ID} />);
    const input = screen.getByLabelText("Motivo de reapertura (obligatorio)");

    await user.type(input, "Regulariza documentación");
    await user.click(screen.getByRole("button", { name: "Reabrir solicitud" }));

    expect(await screen.findByRole("button", { name: "Reabriendo..." })).toBeDisabled();
    expect(input).toBeDisabled();

    resolveRequest({ ok: true, message: "Solicitud reabierta." });

    expect(await screen.findByText("Solicitud reabierta.")).toBeInTheDocument();
  });

  it("muestra un error seguro si la acción falla de forma inesperada", async () => {
    const user = userEvent.setup();
    reabrirActionMock.mockRejectedValue(new Error("fallo de red"));
    render(<AdminReabrirSolicitud socioId={SOCIO_ID} />);

    await user.type(
      screen.getByLabelText("Motivo de reapertura (obligatorio)"),
      "Regulariza documentación",
    );
    await user.click(screen.getByRole("button", { name: "Reabrir solicitud" }));

    await waitFor(() =>
      expect(
        screen.getByText(
          "No pudimos reabrir la solicitud. Intentá nuevamente en unos minutos.",
        ),
      ).toBeInTheDocument(),
    );
  });
});
