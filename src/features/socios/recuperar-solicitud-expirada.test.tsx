import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RecuperarSolicitudExpirada } from "./recuperar-solicitud-expirada";
import { recuperarSolicitudExpiradaAction } from "./recuperacion-solicitud-actions";

vi.mock("./recuperacion-solicitud-actions", () => ({
  recuperarSolicitudExpiradaAction: vi.fn(),
}));

const recuperarActionMock = vi.mocked(recuperarSolicitudExpiradaAction);

describe("RecuperarSolicitudExpirada", () => {
  beforeEach(() => {
    recuperarActionMock.mockReset();
  });

  it("recupera la solicitud y muestra la confirmación", async () => {
    const user = userEvent.setup();
    recuperarActionMock.mockResolvedValue({
      ok: true,
      message: "Solicitud recuperada. Quedó nuevamente pendiente de revisión.",
    });
    render(<RecuperarSolicitudExpirada />);

    await user.click(screen.getByRole("button", { name: "Recuperar solicitud" }));

    expect(
      await screen.findByText(
        "Solicitud recuperada. Quedó nuevamente pendiente de revisión.",
      ),
    ).toBeInTheDocument();
    expect(recuperarActionMock).toHaveBeenCalledWith();
    expect(screen.getByRole("button", { name: "Recuperar solicitud" })).toBeEnabled();
  });

  it("deshabilita el botón mientras la recuperación está en curso", async () => {
    const user = userEvent.setup();
    let resolveRequest: (
      value: Awaited<ReturnType<typeof recuperarSolicitudExpiradaAction>>,
    ) => void = () => {};
    recuperarActionMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRequest = resolve;
        }),
    );
    render(<RecuperarSolicitudExpirada />);

    await user.click(screen.getByRole("button", { name: "Recuperar solicitud" }));

    expect(await screen.findByRole("button", { name: "Recuperando..." })).toBeDisabled();
    expect(recuperarActionMock).toHaveBeenCalledTimes(1);

    resolveRequest({ ok: true, message: "Solicitud recuperada." });

    expect(await screen.findByText("Solicitud recuperada.")).toBeInTheDocument();
  });

  it("muestra el error devuelto por el servidor", async () => {
    const user = userEvent.setup();
    recuperarActionMock.mockResolvedValue({
      ok: false,
      message:
        "El DNI ya no está disponible; no se puede recuperar la solicitud automáticamente. Comunicate con la administración del club.",
    });
    render(<RecuperarSolicitudExpirada />);

    await user.click(screen.getByRole("button", { name: "Recuperar solicitud" }));

    expect(
      await screen.findByText(
        "El DNI ya no está disponible; no se puede recuperar la solicitud automáticamente. Comunicate con la administración del club.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Recuperar solicitud" })).toBeEnabled();
  });

  it("muestra un error seguro si la acción falla de forma inesperada", async () => {
    const user = userEvent.setup();
    recuperarActionMock.mockRejectedValue(new Error("fallo de red"));
    render(<RecuperarSolicitudExpirada />);

    await user.click(screen.getByRole("button", { name: "Recuperar solicitud" }));

    await waitFor(() =>
      expect(
        screen.getByText(
          "No pudimos recuperar la solicitud. Intentá nuevamente en unos minutos.",
        ),
      ).toBeInTheDocument(),
    );
  });
});
