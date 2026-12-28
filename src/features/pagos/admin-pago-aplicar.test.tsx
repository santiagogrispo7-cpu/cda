import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CuotaSaldo } from "@/types/cuotas";
import type { Pago } from "@/types/pagos";
import { formatearMoneda } from "@/lib/formatting/moneda";
import { AdminPagoAplicar } from "./admin-pago-aplicar";
import {
  CONFIRMACION_APLICACION_OBLIGATORIA,
  MENSAJE_APLICACION_SUPERA_SALDO_CUOTA,
  MENSAJE_SIN_APLICACIONES,
} from "./formulario-pago";
import { aplicarPagoAction } from "./pagos-actions";

const refreshMock = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock }),
}));

vi.mock("./pagos-actions", () => ({
  aplicarPagoAction: vi.fn(),
}));

const aplicarMock = vi.mocked(aplicarPagoAction);

function textoMoneda(valor: string): string {
  return formatearMoneda(valor).replace(/\s+/g, " ").trim();
}

const PAGO_ID = "22222222-2222-4222-8222-222222222222";
const SOCIO_ID = "11111111-1111-4111-8111-111111111111";
const CUOTA_1_ID = "33333333-3333-4333-8333-333333333333";
const CUOTA_2_ID = "44444444-4444-4444-8444-444444444444";
const ADMIN_ID = "55555555-5555-4555-8555-555555555555";

const CUOTA_1: CuotaSaldo = {
  id: CUOTA_1_ID,
  periodo: "2026-11",
  importe: "5000.00",
  pagado: "1000.00",
  saldo: "4000.00",
  fecha_vencimiento: "2026-11-10",
  fecha_gracia_hasta: "2026-11-15",
  estado: "vencida",
};

const CUOTA_2: CuotaSaldo = {
  id: CUOTA_2_ID,
  periodo: "2026-12",
  importe: "5000.00",
  pagado: "0.00",
  saldo: "5000.00",
  fecha_vencimiento: "2026-12-10",
  fecha_gracia_hasta: "2026-12-15",
  estado: "pendiente",
};

const PAGO_APLICADO: Pago = {
  id: PAGO_ID,
  socio_id: SOCIO_ID,
  importe: "3000.00",
  fecha_pago: "2026-12-20",
  observaciones: "Pago parcial",
  registrado_por: ADMIN_ID,
  creado_en: "2026-12-20T12:00:00.000Z",
  estado: "activo",
  anulado_en: null,
  anulado_por: null,
  motivo_anulacion: null,
  importe_aplicado: "2000.25",
  saldo_disponible: "999.75",
  aplicaciones: [
    {
      id: 1,
      pago_id: PAGO_ID,
      cuota_id: CUOTA_1_ID,
      importe: "1500.25",
      aplicado_por: ADMIN_ID,
      creado_en: "2026-12-20T12:00:00.000Z",
      revertida_en: null,
      revertida_por: null,
      motivo_reversion: null,
    },
  ],
};

function renderizar(overrides: { cuotasDisponibles?: CuotaSaldo[]; saldoDisponible?: string } = {}) {
  return render(
    <AdminPagoAplicar
      pagoId={PAGO_ID}
      saldoDisponible={overrides.saldoDisponible ?? "3000.00"}
      cuotasDisponibles={overrides.cuotasDisponibles ?? [CUOTA_1, CUOTA_2]}
    />,
  );
}

function seccionResumen() {
  const heading = screen.getByRole("heading", { name: "Resumen de la aplicación" });
  const contenedor = heading.parentElement;
  if (!contenedor) throw new Error("No se encontró el resumen de la aplicación.");
  return within(contenedor);
}

function aplicacionesEnviadas() {
  const formData = aplicarMock.mock.calls[0]?.[1];
  if (!(formData instanceof FormData)) {
    throw new Error("No se envió el formulario de aplicación.");
  }
  return {
    pagoId: formData.get("pagoId"),
    aplicaciones: formData.get("aplicaciones"),
    confirmado: formData.get("confirmado"),
  };
}

describe("AdminPagoAplicar", () => {
  beforeEach(() => {
    aplicarMock.mockReset();
    refreshMock.mockReset();
  });

  it("informa cuando el socio no tiene cuotas disponibles para aplicar el pago", () => {
    renderizar({ cuotasDisponibles: [] });

    expect(
      screen.getByText(
        "El socio no tiene cuotas con saldo pendiente disponibles para aplicar este pago.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Aplicar pago a cuotas" })).not.toBeInTheDocument();
  });

  it("muestra las cuotas disponibles y el saldo disponible del pago", () => {
    renderizar();

    expect(screen.getByText("Cuota 11/2026")).toBeInTheDocument();
    expect(screen.getByText("Cuota 12/2026")).toBeInTheDocument();
    expect(screen.getByLabelText("Importe a aplicar a la cuota 11/2026")).toBeInTheDocument();
    expect(screen.getByLabelText("Importe a aplicar a la cuota 12/2026")).toBeInTheDocument();
    expect(screen.getByText("Vencida")).toBeInTheDocument();
    expect(screen.getByText("Pendiente")).toBeInTheDocument();
    expect(seccionResumen().getAllByText(textoMoneda("3000.00"))).toHaveLength(2);
    expect(seccionResumen().getByText(textoMoneda("0.00"))).toBeInTheDocument();
  });

  it("valida en el cliente sin llamar al servidor", async () => {
    const user = userEvent.setup();
    renderizar();

    await user.click(screen.getByRole("button", { name: "Aplicar pago a cuotas" }));
    expect(screen.getByText(MENSAJE_SIN_APLICACIONES)).toBeInTheDocument();
    expect(aplicarMock).not.toHaveBeenCalled();

    const inputCuota1 = screen.getByLabelText("Importe a aplicar a la cuota 11/2026");
    await user.type(inputCuota1, "4000.01");
    expect(screen.queryByText(MENSAJE_APLICACION_SUPERA_SALDO_CUOTA)).not.toBeInTheDocument();
    expect(
      screen.queryByText("Las aplicaciones superan el saldo disponible del pago."),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Aplicar pago a cuotas" }));
    expect(screen.getByText(MENSAJE_APLICACION_SUPERA_SALDO_CUOTA)).toBeInTheDocument();
    expect(
      screen.queryByText("Las aplicaciones superan el saldo disponible del pago."),
    ).not.toBeInTheDocument();
    expect(aplicarMock).not.toHaveBeenCalled();

    await user.clear(inputCuota1);
    await user.type(inputCuota1, "2500");
    await user.type(screen.getByLabelText("Importe a aplicar a la cuota 12/2026"), "1000");

    expect(
      screen.getByText("Las aplicaciones superan el saldo disponible del pago."),
    ).toBeInTheDocument();
    expect(seccionResumen().getByText("—")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Aplicar pago a cuotas" }));
    expect(
      screen.getByText("Las aplicaciones superan el saldo disponible del pago."),
    ).toBeInTheDocument();
    expect(aplicarMock).not.toHaveBeenCalled();
    expect(refreshMock).not.toHaveBeenCalled();
  });

  it("exige confirmación explícita aun cuando la distribución es válida", async () => {
    const user = userEvent.setup();
    renderizar();

    await user.type(screen.getByLabelText("Importe a aplicar a la cuota 11/2026"), "1500,25");
    expect(seccionResumen().getByText(textoMoneda("1500.25"))).toBeInTheDocument();
    expect(seccionResumen().getByText(textoMoneda("1499.75"))).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Aplicar pago a cuotas" }));

    expect(screen.getByText(CONFIRMACION_APLICACION_OBLIGATORIA)).toBeInTheDocument();
    const checkbox = screen.getByRole("checkbox", {
      name: /Confirmo que quiero aplicar el saldo de este pago/i,
    });
    expect(checkbox).toHaveAttribute("aria-invalid", "true");
    expect(checkbox).toHaveFocus();
    expect(aplicarMock).not.toHaveBeenCalled();

    await user.click(checkbox);
    expect(screen.queryByText(CONFIRMACION_APLICACION_OBLIGATORIA)).not.toBeInTheDocument();
  });

  it("aplica el pago con los textos originales, limpia el formulario y refresca", async () => {
    const user = userEvent.setup();
    aplicarMock.mockResolvedValue({
      ok: true,
      message: "Pago aplicado a las cuotas seleccionadas.",
      pago: PAGO_APLICADO,
    });
    renderizar();

    const inputCuota1 = screen.getByLabelText("Importe a aplicar a la cuota 11/2026");
    const inputCuota2 = screen.getByLabelText("Importe a aplicar a la cuota 12/2026");
    await user.type(inputCuota1, "1500,25");
    await user.type(inputCuota2, "500");
    expect(seccionResumen().getByText(textoMoneda("2000.25"))).toBeInTheDocument();
    expect(seccionResumen().getByText(textoMoneda("999.75"))).toBeInTheDocument();

    const checkbox = screen.getByRole("checkbox", {
      name: /Confirmo que quiero aplicar el saldo de este pago/i,
    });
    await user.click(checkbox);
    await user.click(screen.getByRole("button", { name: "Aplicar pago a cuotas" }));

    expect(
      await screen.findByText("Pago aplicado a las cuotas seleccionadas."),
    ).toBeInTheDocument();
    expect(aplicarMock).toHaveBeenCalledTimes(1);
    expect(aplicarMock.mock.calls[0]?.[0]).toBeNull();
    expect(aplicacionesEnviadas()).toEqual({
      pagoId: PAGO_ID,
      aplicaciones: JSON.stringify([
        { cuotaId: CUOTA_1_ID, importe: "1500,25" },
        { cuotaId: CUOTA_2_ID, importe: "500" },
      ]),
      confirmado: "true",
    });
    expect(refreshMock).toHaveBeenCalledTimes(1);
    expect(inputCuota1).toHaveValue("");
    expect(inputCuota2).toHaveValue("");
    expect(checkbox).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Aplicar pago a cuotas" })).toBeEnabled();
  });

  it("muestra errores de campos del servidor y errores inesperados", async () => {
    const user = userEvent.setup();
    aplicarMock.mockResolvedValueOnce({
      ok: false,
      message: "El pago ya no tiene saldo disponible.",
      fieldErrors: {
        aplicaciones: "El saldo cambió, recargá la página.",
        confirmado: "Revisá la confirmación.",
      },
    });
    renderizar();

    const inputCuota1 = screen.getByLabelText("Importe a aplicar a la cuota 11/2026");
    await user.type(inputCuota1, "1500");
    const checkbox = screen.getByRole("checkbox", {
      name: /Confirmo que quiero aplicar el saldo de este pago/i,
    });
    await user.click(checkbox);
    await user.click(screen.getByRole("button", { name: "Aplicar pago a cuotas" }));

    expect(await screen.findByText("El pago ya no tiene saldo disponible.")).toBeInTheDocument();
    expect(screen.getByText("El saldo cambió, recargá la página.")).toBeInTheDocument();
    expect(screen.getByText("Revisá la confirmación.")).toBeInTheDocument();
    await waitFor(() => expect(checkbox).toHaveFocus());
    expect(inputCuota1).toHaveValue("1500");
    expect(checkbox).toBeChecked();
    expect(refreshMock).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Aplicar pago a cuotas" })).toBeEnabled();

    aplicarMock.mockRejectedValueOnce(new Error("boom"));
    await user.click(screen.getByRole("button", { name: "Aplicar pago a cuotas" }));

    expect(
      await screen.findByText("No pudimos aplicar el pago. Intentá nuevamente en unos minutos."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Aplicar pago a cuotas" })).toBeEnabled();
  });

  it("deshabilita el formulario mientras aplica y evita envíos dobles", async () => {
    const user = userEvent.setup();
    const resolvers: Array<(valor: Awaited<ReturnType<typeof aplicarPagoAction>>) => void> = [];
    aplicarMock.mockImplementation(
      () =>
        new Promise<Awaited<ReturnType<typeof aplicarPagoAction>>>((resolve) => {
          resolvers.push(resolve);
        }),
    );
    renderizar();

    await user.type(screen.getByLabelText("Importe a aplicar a la cuota 11/2026"), "1500");
    await user.click(
      screen.getByRole("checkbox", { name: /Confirmo que quiero aplicar el saldo de este pago/i }),
    );
    await user.click(screen.getByRole("button", { name: "Aplicar pago a cuotas" }));

    expect(screen.getByRole("button", { name: "Aplicando pago..." })).toBeDisabled();
    expect(screen.getByLabelText("Importe a aplicar a la cuota 11/2026")).toBeDisabled();
    expect(screen.getByRole("checkbox")).toBeDisabled();
    expect(aplicarMock).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Aplicando pago..." }));
    expect(aplicarMock).toHaveBeenCalledTimes(1);

    resolvers[0]?.({
      ok: false,
      message: "El pago ya no tiene saldo disponible.",
    });

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Aplicar pago a cuotas" })).toBeEnabled(),
    );
    expect(screen.getByText("El pago ya no tiene saldo disponible.")).toBeInTheDocument();
  });
});
