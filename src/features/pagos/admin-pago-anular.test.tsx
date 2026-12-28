import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Pago } from "@/types/pagos";
import { AdminPagoAnular } from "./admin-pago-anular";
import { CONFIRMACION_ANULACION_OBLIGATORIA } from "./formulario-pago";
import { anularPagoAction } from "./pagos-actions";
import { MENSAJE_MOTIVO_OBLIGATORIO } from "./pagos-schema";

const refreshMock = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock }),
}));

vi.mock("./pagos-actions", () => ({
  anularPagoAction: vi.fn(),
}));

const anularMock = vi.mocked(anularPagoAction);

const PAGO_ID = "22222222-2222-4222-8222-222222222222";
const SOCIO_ID = "11111111-1111-4111-8111-111111111111";
const ADMIN_ID = "55555555-5555-4555-8555-555555555555";

const PAGO_ANULADO: Pago = {
  id: PAGO_ID,
  socio_id: SOCIO_ID,
  importe: "5000.00",
  fecha_pago: "2026-12-20",
  observaciones: null,
  registrado_por: ADMIN_ID,
  creado_en: "2026-12-20T12:00:00.000Z",
  estado: "anulado",
  anulado_en: "2026-12-25T10:00:00.000Z",
  anulado_por: ADMIN_ID,
  motivo_anulacion: "Pago cargado por error",
  importe_aplicado: "0.00",
  saldo_disponible: "0.00",
  aplicaciones: [],
};

const MENSAJE_EXITO =
  "Pago anulado. Se revirtieron sus aplicaciones y se actualizaron las cuotas.";

function datosEnviados() {
  const formData = anularMock.mock.calls[0]?.[1];
  if (!(formData instanceof FormData)) {
    throw new Error("No se envió el formulario de anulación.");
  }
  return {
    pagoId: formData.get("pagoId"),
    motivo: formData.get("motivo"),
    confirmado: formData.get("confirmado"),
  };
}

describe("AdminPagoAnular", () => {
  beforeEach(() => {
    anularMock.mockReset();
    refreshMock.mockReset();
  });

  it("muestra solo el botón de anulación y la advertencia hasta abrir el formulario", () => {
    render(<AdminPagoAnular pagoId={PAGO_ID} />);

    expect(screen.getByRole("button", { name: "Anular pago" })).toBeInTheDocument();
    expect(
      screen.getByText(/La anulación requiere motivo y confirmación explícita/i),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Motivo de anulación (obligatorio)")).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("abre el formulario y enfoca el motivo", async () => {
    const user = userEvent.setup();
    render(<AdminPagoAnular pagoId={PAGO_ID} />);

    await user.click(screen.getByRole("button", { name: "Anular pago" }));

    expect(screen.getByText("Confirmar anulación del pago")).toBeInTheDocument();
    const motivoInput = screen.getByLabelText("Motivo de anulación (obligatorio)");
    await waitFor(() => expect(motivoInput).toHaveFocus());
    expect(
      screen.getByText(/Al anular el pago se revierten todas sus aplicaciones activas/i),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirmar anulación" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeInTheDocument();
  });

  it("exige motivo y confirmación explícita antes de llamar al servidor", async () => {
    const user = userEvent.setup();
    render(<AdminPagoAnular pagoId={PAGO_ID} />);

    await user.click(screen.getByRole("button", { name: "Anular pago" }));
    const motivoInput = screen.getByLabelText("Motivo de anulación (obligatorio)");
    const checkbox = screen.getByRole("checkbox", {
      name: /Confirmo que quiero anular este pago/i,
    });

    await user.click(screen.getByRole("button", { name: "Confirmar anulación" }));

    expect(screen.getByText(MENSAJE_MOTIVO_OBLIGATORIO)).toBeInTheDocument();
    expect(screen.getByText(CONFIRMACION_ANULACION_OBLIGATORIA)).toBeInTheDocument();
    expect(motivoInput).toHaveAttribute("aria-invalid", "true");
    expect(checkbox).toHaveAttribute("aria-invalid", "true");
    expect(motivoInput).toHaveFocus();
    expect(anularMock).not.toHaveBeenCalled();
    expect(refreshMock).not.toHaveBeenCalled();

    await user.type(motivoInput, "   ");
    expect(screen.queryByText(MENSAJE_MOTIVO_OBLIGATORIO)).not.toBeInTheDocument();
    expect(screen.getByText(CONFIRMACION_ANULACION_OBLIGATORIA)).toBeInTheDocument();

    await user.click(checkbox);
    expect(screen.queryByText(CONFIRMACION_ANULACION_OBLIGATORIA)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Confirmar anulación" }));
    expect(await screen.findByText(MENSAJE_MOTIVO_OBLIGATORIO)).toBeInTheDocument();
    expect(anularMock).not.toHaveBeenCalled();
  });

  it("envía el motivo normalizado con confirmación y muestra el éxito", async () => {
    const user = userEvent.setup();
    anularMock.mockResolvedValue({ ok: true, message: MENSAJE_EXITO, pago: PAGO_ANULADO });
    render(<AdminPagoAnular pagoId={PAGO_ID} />);

    await user.click(screen.getByRole("button", { name: "Anular pago" }));
    await user.type(
      screen.getByLabelText("Motivo de anulación (obligatorio)"),
      "  Pago cargado por error  ",
    );
    await user.click(
      screen.getByRole("checkbox", { name: /Confirmo que quiero anular este pago/i }),
    );
    await user.click(screen.getByRole("button", { name: "Confirmar anulación" }));

    expect(await screen.findByText(MENSAJE_EXITO)).toBeInTheDocument();
    expect(anularMock).toHaveBeenCalledTimes(1);
    expect(anularMock.mock.calls[0]?.[0]).toBeNull();
    expect(datosEnviados()).toEqual({
      pagoId: PAGO_ID,
      motivo: "Pago cargado por error",
      confirmado: "true",
    });
    expect(refreshMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Confirmar anulación del pago")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Anular pago" })).toBeInTheDocument();
  });

  it("muestra errores del servidor y errores inesperados sin cerrar el formulario", async () => {
    const user = userEvent.setup();
    anularMock.mockResolvedValueOnce({
      ok: false,
      message: "El pago ya está anulado.",
      fieldErrors: {
        motivo: "El motivo fue rechazado por el servidor.",
        confirmado: "La confirmación fue rechazada por el servidor.",
      },
    });
    render(<AdminPagoAnular pagoId={PAGO_ID} />);

    await user.click(screen.getByRole("button", { name: "Anular pago" }));
    await user.type(screen.getByLabelText("Motivo de anulación (obligatorio)"), "Motivo válido");
    await user.click(
      screen.getByRole("checkbox", { name: /Confirmo que quiero anular este pago/i }),
    );
    await user.click(screen.getByRole("button", { name: "Confirmar anulación" }));

    expect(await screen.findByText("El pago ya está anulado.")).toBeInTheDocument();
    expect(screen.getByText("El motivo fue rechazado por el servidor.")).toBeInTheDocument();
    expect(
      screen.getByText("La confirmación fue rechazada por el servidor."),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByLabelText("Motivo de anulación (obligatorio)")).toHaveFocus(),
    );
    expect(refreshMock).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Confirmar anulación" })).toBeEnabled();

    anularMock.mockRejectedValueOnce(new Error("boom"));
    await user.click(screen.getByRole("button", { name: "Confirmar anulación" }));

    expect(
      await screen.findByText(
        "No pudimos anular el pago. Intentá nuevamente en unos minutos.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Confirmar anulación del pago")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirmar anulación" })).toBeEnabled();
  });

  it("deshabilita el formulario mientras anula y evita envíos dobles", async () => {
    const user = userEvent.setup();
    const resolvers: Array<(valor: Awaited<ReturnType<typeof anularPagoAction>>) => void> = [];
    anularMock.mockImplementation(
      () =>
        new Promise<Awaited<ReturnType<typeof anularPagoAction>>>((resolve) => {
          resolvers.push(resolve);
        }),
    );
    render(<AdminPagoAnular pagoId={PAGO_ID} />);

    await user.click(screen.getByRole("button", { name: "Anular pago" }));
    await user.type(screen.getByLabelText("Motivo de anulación (obligatorio)"), "Motivo válido");
    await user.click(
      screen.getByRole("checkbox", { name: /Confirmo que quiero anular este pago/i }),
    );
    await user.click(screen.getByRole("button", { name: "Confirmar anulación" }));

    expect(screen.getByRole("button", { name: "Anulando pago..." })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled();
    expect(screen.getByLabelText("Motivo de anulación (obligatorio)")).toBeDisabled();
    expect(screen.getByRole("checkbox")).toBeDisabled();
    expect(anularMock).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Anulando pago..." }));
    expect(anularMock).toHaveBeenCalledTimes(1);

    resolvers[0]?.({ ok: false, message: "El pago ya está anulado." });

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Confirmar anulación" })).toBeEnabled(),
    );
    expect(screen.getByText("El pago ya está anulado.")).toBeInTheDocument();
  });

  it("cancela el formulario y lo reabre limpio", async () => {
    const user = userEvent.setup();
    render(<AdminPagoAnular pagoId={PAGO_ID} />);

    await user.click(screen.getByRole("button", { name: "Anular pago" }));
    await user.type(screen.getByLabelText("Motivo de anulación (obligatorio)"), "Motivo");
    await user.click(
      screen.getByRole("checkbox", { name: /Confirmo que quiero anular este pago/i }),
    );
    await user.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(screen.getByRole("button", { name: "Anular pago" })).toBeInTheDocument();
    expect(screen.queryByText("Confirmar anulación del pago")).not.toBeInTheDocument();
    expect(anularMock).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Anular pago" }));
    expect(screen.getByLabelText("Motivo de anulación (obligatorio)")).toHaveValue("");
    expect(
      screen.getByRole("checkbox", { name: /Confirmo que quiero anular este pago/i }),
    ).not.toBeChecked();
  });
});
