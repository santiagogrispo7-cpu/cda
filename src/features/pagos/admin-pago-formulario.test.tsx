import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fechaActualClubISO, formatearFecha } from "@/lib/formatting/fecha";
import { formatearMoneda } from "@/lib/formatting/moneda";
import {
  MENSAJE_IMPORTE_INVALIDO,
  MENSAJE_IMPORTE_OBLIGATORIO,
} from "@/lib/validation/montos";
import type { CuotaSaldo } from "@/types/cuotas";
import type { Pago, SaldosSocio } from "@/types/pagos";
import type { SocioResumen } from "@/features/socios/socio-resumen";
import { AdminPagoFormulario } from "./admin-pago-formulario";
import {
  CONFIRMACION_PAGO_OBLIGATORIA,
  MENSAJE_APLICACION_SUPERA_SALDO_CUOTA,
  MENSAJE_MONTO_APLICACION_INVALIDO,
} from "./formulario-pago";
import { MENSAJE_APLICACIONES_INVALIDAS, MENSAJE_APLICACIONES_SUPERAN_PAGO, MENSAJE_FECHA_PAGO_OBLIGATORIA } from "./pagos-schema";
import { registrarPagoAction } from "./pagos-actions";

const pushMock = vi.hoisted(() => vi.fn());
const refreshMock = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, refresh: refreshMock }),
}));

vi.mock("./pagos-actions", () => ({
  registrarPagoAction: vi.fn(),
}));

const registrarMock = vi.mocked(registrarPagoAction);

function textoMoneda(valor: string): string {
  return formatearMoneda(valor).replace(/\s+/g, " ").trim();
}

const SOCIO_ID = "11111111-1111-4111-8111-111111111111";
const PAGO_ID = "22222222-2222-4222-8222-222222222222";
const CUOTA_1_ID = "33333333-3333-4333-8333-333333333333";
const CUOTA_2_ID = "44444444-4444-4444-8444-444444444444";
const CUOTA_PAGADA_ID = "55555555-5555-4555-8555-555555555555";
const ADMIN_ID = "66666666-6666-4666-8666-666666666666";

const HOY = fechaActualClubISO();

const SOCIO: SocioResumen = {
  id: SOCIO_ID,
  nombre: "Ana",
  apellido: "Pérez",
  dni: "12345678",
  estado: "aprobada",
  membresia_estado: "activa",
};

const CUOTA_1: CuotaSaldo = {
  id: CUOTA_1_ID,
  periodo: "2026-11",
  importe: "5000.00",
  pagado: "1000.00",
  saldo: "4000.00",
  fecha_vencimiento: "2026-11-10",
  fecha_gracia_hasta: "2026-11-15",
  estado: "parcial",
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

const CUOTA_PAGADA: CuotaSaldo = {
  id: CUOTA_PAGADA_ID,
  periodo: "2026-10",
  importe: "5000.00",
  pagado: "5000.00",
  saldo: "0.00",
  fecha_vencimiento: "2026-10-10",
  fecha_gracia_hasta: "2026-10-15",
  estado: "pagada",
};

const SALDOS: SaldosSocio = {
  socio_id: SOCIO_ID,
  fecha_referencia: HOY,
  resumen: {
    total_cuotas: "15000.00",
    total_pagado: "6000.00",
    saldo_pendiente: "9000.00",
    cuotas_impagas: 2,
  },
  cuotas: [CUOTA_1, CUOTA_2, CUOTA_PAGADA],
  pagos: [],
  aplicaciones: [],
};

const PAGO_REGISTRADO: Pago = {
  id: PAGO_ID,
  socio_id: SOCIO_ID,
  importe: "5200.50",
  fecha_pago: HOY,
  observaciones: "Pago en efectivo",
  registrado_por: ADMIN_ID,
  creado_en: "2026-12-25T12:00:00.000Z",
  estado: "activo",
  anulado_en: null,
  anulado_por: null,
  motivo_anulacion: null,
  importe_aplicado: "5000.00",
  saldo_disponible: "200.50",
  aplicaciones: [
    {
      id: 1,
      pago_id: PAGO_ID,
      cuota_id: CUOTA_1_ID,
      importe: "4000.00",
      aplicado_por: ADMIN_ID,
      creado_en: "2026-12-25T12:00:00.000Z",
      revertida_en: null,
      revertida_por: null,
      motivo_reversion: null,
    },
    {
      id: 2,
      pago_id: PAGO_ID,
      cuota_id: CUOTA_2_ID,
      importe: "1000.00",
      aplicado_por: ADMIN_ID,
      creado_en: "2026-12-25T12:00:00.000Z",
      revertida_en: null,
      revertida_por: null,
      motivo_reversion: null,
    },
  ],
};

function renderizar(
  overrides: { socio?: SocioResumen; saldos?: SaldosSocio; fechaHoy?: string } = {},
) {
  return render(
    <AdminPagoFormulario
      socio={overrides.socio ?? SOCIO}
      saldos={overrides.saldos ?? SALDOS}
      fechaHoy={overrides.fechaHoy ?? HOY}
    />,
  );
}

function seccionResumen() {
  const heading = screen.getByRole("heading", { name: "Resumen del pago" });
  const contenedor = heading.parentElement;
  if (!contenedor) throw new Error("No se encontró el resumen del pago.");
  return within(contenedor);
}

async function completarFormularioValido(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Importe recibido"), "5200,50");
  await user.type(screen.getByLabelText("Observaciones (opcional)"), "Pago en efectivo");
  await user.type(screen.getByLabelText("Importe a aplicar a la cuota 11/2026"), "4000");
  await user.type(screen.getByLabelText("Importe a aplicar a la cuota 12/2026"), "1000");
}

function datosEnviados(llamada = 0) {
  const formData = registrarMock.mock.calls[llamada]?.[1];
  if (!(formData instanceof FormData)) {
    throw new Error("No se envió el formulario de registro de pago.");
  }
  return {
    socioId: formData.get("socioId"),
    importe: formData.get("importe"),
    fechaPago: formData.get("fechaPago"),
    observaciones: formData.get("observaciones"),
    aplicaciones: formData.get("aplicaciones"),
    confirmado: formData.get("confirmado"),
  };
}

describe("AdminPagoFormulario", () => {
  beforeEach(() => {
    registrarMock.mockReset();
    pushMock.mockReset();
    refreshMock.mockReset();
  });

  it("no muestra el formulario si el socio no está aprobado", () => {
    renderizar({ socio: { ...SOCIO, estado: "pendiente" } });

    expect(screen.getByText("Socio no habilitado para pagos")).toBeInTheDocument();
    expect(
      screen.getByText("Solo se pueden registrar pagos para socios con solicitud aprobada."),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Importe recibido")).not.toBeInTheDocument();
  });

  it("muestra solo cuotas con saldo pendiente, con valores por defecto y resumen vacío", () => {
    renderizar();

    expect(screen.getByRole("heading", { name: "Datos del pago" })).toBeInTheDocument();
    expect(screen.getByLabelText("Fecha de pago")).toHaveValue(HOY);
    expect(screen.getByLabelText("Fecha de pago")).toHaveAttribute("max", HOY);
    expect(screen.getByLabelText("Importe recibido")).toHaveValue("");
    expect(screen.getByText("Cuota 11/2026")).toBeInTheDocument();
    expect(screen.getByText("Cuota 12/2026")).toBeInTheDocument();
    expect(screen.queryByText("Cuota 10/2026")).not.toBeInTheDocument();
    expect(
      screen.queryByLabelText("Importe a aplicar a la cuota 10/2026"),
    ).not.toBeInTheDocument();
    expect(seccionResumen().getByText("—")).toBeInTheDocument();
    expect(seccionResumen().getAllByText(textoMoneda("0.00"))).toHaveLength(2);
  });

  it("permite registrar un pago aunque el socio no tenga cuotas pendientes", () => {
    renderizar({ saldos: { ...SALDOS, cuotas: [CUOTA_PAGADA] } });

    expect(
      screen.getByText(/El socio no tiene cuotas con saldo pendiente\./),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Importe recibido")).toBeInTheDocument();
    expect(screen.queryByText("Cuota 10/2026")).not.toBeInTheDocument();
  });

  it("valida importe, fecha y aplicaciones en el cliente sin llamar al servidor", async () => {
    const user = userEvent.setup();
    renderizar();

    const importeInput = screen.getByLabelText("Importe recibido");
    const fechaInput = screen.getByLabelText("Fecha de pago");

    await user.click(screen.getByRole("button", { name: "Revisar pago" }));
    expect(screen.getByText(MENSAJE_IMPORTE_OBLIGATORIO)).toBeInTheDocument();
    expect(importeInput).toHaveAttribute("aria-invalid", "true");
    expect(importeInput).toHaveFocus();
    expect(registrarMock).not.toHaveBeenCalled();

    await user.type(importeInput, "abc");
    expect(screen.queryByText(MENSAJE_IMPORTE_OBLIGATORIO)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Revisar pago" }));
    expect(screen.getByText(MENSAJE_IMPORTE_INVALIDO)).toBeInTheDocument();
    expect(registrarMock).not.toHaveBeenCalled();

    await user.clear(importeInput);
    await user.type(importeInput, "1000");
    fireEvent.change(fechaInput, { target: { value: "" } });
    await user.click(screen.getByRole("button", { name: "Revisar pago" }));
    expect(screen.getByText(MENSAJE_FECHA_PAGO_OBLIGATORIA)).toBeInTheDocument();
    expect(fechaInput).toHaveAttribute("aria-invalid", "true");
    expect(fechaInput).toHaveFocus();

    fireEvent.change(fechaInput, { target: { value: HOY } });
    await user.type(screen.getByLabelText("Importe a aplicar a la cuota 11/2026"), "1500");
    expect(
      screen.getByText("Las aplicaciones no pueden superar el importe recibido."),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Revisar pago" }));
    expect(screen.getByText(MENSAJE_APLICACIONES_SUPERAN_PAGO)).toBeInTheDocument();
    expect(registrarMock).not.toHaveBeenCalled();

    await user.clear(importeInput);
    await user.type(importeInput, "10000");
    const inputCuota1 = screen.getByLabelText("Importe a aplicar a la cuota 11/2026");
    await user.clear(inputCuota1);
    await user.type(inputCuota1, "4000.01");
    expect(screen.queryByText(MENSAJE_APLICACION_SUPERA_SALDO_CUOTA)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Revisar pago" }));
    expect(screen.getByText(MENSAJE_APLICACIONES_INVALIDAS)).toBeInTheDocument();
    expect(screen.getByText(MENSAJE_APLICACION_SUPERA_SALDO_CUOTA)).toBeInTheDocument();
    expect(registrarMock).not.toHaveBeenCalled();

    await user.clear(inputCuota1);
    await user.type(inputCuota1, "abc");
    expect(screen.queryByText(MENSAJE_APLICACION_SUPERA_SALDO_CUOTA)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Revisar pago" }));
    expect(screen.getByText(MENSAJE_MONTO_APLICACION_INVALIDO)).toBeInTheDocument();
    expect(screen.getByText(MENSAJE_IMPORTE_INVALIDO)).toBeInTheDocument();
    expect(screen.queryByText("Confirmar registro de pago")).not.toBeInTheDocument();
    expect(registrarMock).not.toHaveBeenCalled();
  });

  it("revisa el pago, muestra el detalle de confirmación y permite volver a editar", async () => {
    const user = userEvent.setup();
    renderizar();

    await completarFormularioValido(user);
    expect(seccionResumen().getByText(textoMoneda("5200.50"))).toBeInTheDocument();
    expect(seccionResumen().getByText(textoMoneda("5000.00"))).toBeInTheDocument();
    expect(seccionResumen().getByText(textoMoneda("200.50"))).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Revisar pago" }));

    expect(
      screen.getByRole("heading", { level: 2, name: "Confirmar registro de pago" }),
    ).toBeInTheDocument();
    expect(screen.getByText(`Ana Pérez · DNI 12345678`)).toBeInTheDocument();
    expect(screen.getByText(formatearFecha(HOY))).toBeInTheDocument();
    expect(screen.getByText(textoMoneda("5200.50"))).toBeInTheDocument();
    expect(screen.getByText(textoMoneda("200.50"))).toBeInTheDocument();
    expect(screen.getByText("Pago en efectivo")).toBeInTheDocument();
    expect(screen.getByText("Cuota 11/2026")).toBeInTheDocument();
    expect(screen.getByText("Cuota 12/2026")).toBeInTheDocument();
    expect(screen.getByText(textoMoneda("4000.00"))).toBeInTheDocument();
    expect(screen.getByText(textoMoneda("1000.00"))).toBeInTheDocument();
    expect(screen.getByText(/Total aplicado:/).textContent).toContain(
      formatearMoneda("5000.00"),
    );
    expect(
      screen.queryByText(/No se aplicarán importes a cuotas en este paso/),
    ).not.toBeInTheDocument();
    expect(registrarMock).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Volver y editar" }));

    expect(screen.getByRole("heading", { name: "Datos del pago" })).toBeInTheDocument();
    expect(screen.getByLabelText("Importe recibido")).toHaveValue("5200,50");
    expect(screen.getByLabelText("Observaciones (opcional)")).toHaveValue("Pago en efectivo");
    expect(screen.getByLabelText("Importe a aplicar a la cuota 11/2026")).toHaveValue("4000");
    expect(screen.getByLabelText("Importe a aplicar a la cuota 12/2026")).toHaveValue("1000");
    expect(registrarMock).not.toHaveBeenCalled();
  });

  it("exige confirmación explícita, envía los importes normalizados y redirige al detalle", async () => {
    const user = userEvent.setup();
    registrarMock.mockResolvedValue({
      ok: true,
      message: "Pago registrado correctamente.",
      pago: PAGO_REGISTRADO,
    });
    renderizar();

    await completarFormularioValido(user);
    await user.click(screen.getByRole("button", { name: "Revisar pago" }));

    const checkbox = screen.getByRole("checkbox", {
      name: /Confirmo que quiero registrar este pago con los datos revisados/i,
    });

    await user.click(screen.getByRole("button", { name: "Confirmar y registrar pago" }));
    expect(screen.getByText(CONFIRMACION_PAGO_OBLIGATORIA)).toBeInTheDocument();
    expect(checkbox).toHaveAttribute("aria-invalid", "true");
    expect(checkbox).toHaveFocus();
    expect(registrarMock).not.toHaveBeenCalled();

    await user.click(checkbox);
    expect(screen.queryByText(CONFIRMACION_PAGO_OBLIGATORIA)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Confirmar y registrar pago" }));

    await waitFor(() =>
      expect(pushMock).toHaveBeenCalledWith(`/admin/socios/pagos/${PAGO_ID}`),
    );
    expect(registrarMock).toHaveBeenCalledTimes(1);
    expect(registrarMock.mock.calls[0]?.[0]).toBeNull();
    expect(datosEnviados()).toEqual({
      socioId: SOCIO_ID,
      importe: "5200.50",
      fechaPago: HOY,
      observaciones: "Pago en efectivo",
      aplicaciones: JSON.stringify([
        { cuotaId: CUOTA_1_ID, importe: "4000.00" },
        { cuotaId: CUOTA_2_ID, importe: "1000.00" },
      ]),
      confirmado: "true",
    });
    expect(refreshMock).toHaveBeenCalledTimes(1);
  });

  it("permite registrar un pago sin aplicaciones ni observaciones", async () => {
    const user = userEvent.setup();
    registrarMock.mockResolvedValue({
      ok: true,
      message: "Pago registrado correctamente.",
      pago: {
        ...PAGO_REGISTRADO,
        importe: "2000.00",
        observaciones: null,
        importe_aplicado: "0.00",
        saldo_disponible: "2000.00",
        aplicaciones: [],
      },
    });
    renderizar();

    await user.type(screen.getByLabelText("Importe recibido"), "2000");
    await user.click(screen.getByRole("button", { name: "Revisar pago" }));

    expect(screen.getByText("Sin observaciones")).toBeInTheDocument();
    expect(
      screen.getByText(/No se aplicarán importes a cuotas en este paso/),
    ).toBeInTheDocument();
    expect(screen.getAllByText(textoMoneda("2000.00"))).toHaveLength(2);

    await user.click(
      screen.getByRole("checkbox", { name: /Confirmo que quiero registrar este pago/i }),
    );
    await user.click(screen.getByRole("button", { name: "Confirmar y registrar pago" }));

    await waitFor(() => expect(registrarMock).toHaveBeenCalledTimes(1));
    expect(datosEnviados()).toEqual({
      socioId: SOCIO_ID,
      importe: "2000.00",
      fechaPago: HOY,
      observaciones: "",
      aplicaciones: "[]",
      confirmado: "true",
    });
    await waitFor(() =>
      expect(pushMock).toHaveBeenCalledWith(`/admin/socios/pagos/${PAGO_ID}`),
    );
  });

  it("vuelve a edición ante errores de campos del servidor y muestra errores inesperados", async () => {
    const user = userEvent.setup();
    registrarMock.mockResolvedValueOnce({
      ok: false,
      message: "El importe cambió en el servidor.",
      fieldErrors: { importe: "El importe debe ser mayor a cero." },
    });
    renderizar();

    await completarFormularioValido(user);
    await user.click(screen.getByRole("button", { name: "Revisar pago" }));
    await user.click(
      screen.getByRole("checkbox", { name: /Confirmo que quiero registrar este pago/i }),
    );
    await user.click(screen.getByRole("button", { name: "Confirmar y registrar pago" }));

    expect(await screen.findByText("El importe cambió en el servidor.")).toBeInTheDocument();
    expect(screen.getByText("El importe debe ser mayor a cero.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Datos del pago" })).toBeInTheDocument();
    expect(screen.getByLabelText("Importe recibido")).toHaveAttribute("aria-invalid", "true");
    expect(pushMock).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Revisar pago" })).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "Revisar pago" }));
    registrarMock.mockResolvedValueOnce({
      ok: false,
      message: "Revisá la confirmación.",
      fieldErrors: { confirmado: "La confirmación fue rechazada por el servidor." },
    });
    await user.click(
      screen.getByRole("checkbox", { name: /Confirmo que quiero registrar este pago/i }),
    );
    await user.click(screen.getByRole("button", { name: "Confirmar y registrar pago" }));

    expect(await screen.findByText("Revisá la confirmación.")).toBeInTheDocument();
    expect(
      screen.getByText("La confirmación fue rechazada por el servidor."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "Confirmar registro de pago" }),
    ).toBeInTheDocument();
    const checkbox = screen.getByRole("checkbox", {
      name: /Confirmo que quiero registrar este pago/i,
    });
    await waitFor(() => expect(checkbox).toHaveFocus());
    expect(pushMock).not.toHaveBeenCalled();

    registrarMock.mockRejectedValueOnce(new Error("boom"));
    await user.click(screen.getByRole("button", { name: "Confirmar y registrar pago" }));

    expect(
      await screen.findByText(
        "No pudimos registrar el pago. Intentá nuevamente en unos minutos.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirmar y registrar pago" })).toBeEnabled();
  });

  it("deshabilita la confirmación mientras registra y evita envíos dobles", async () => {
    const user = userEvent.setup();
    let resolver:
      | ((valor: Awaited<ReturnType<typeof registrarPagoAction>>) => void)
      | null = null;
    registrarMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolver = resolve;
        }),
    );
    renderizar();

    await completarFormularioValido(user);
    await user.click(screen.getByRole("button", { name: "Revisar pago" }));
    await user.click(
      screen.getByRole("checkbox", { name: /Confirmo que quiero registrar este pago/i }),
    );
    await user.click(screen.getByRole("button", { name: "Confirmar y registrar pago" }));

    expect(screen.getByRole("button", { name: "Registrando pago..." })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Volver y editar" })).toBeDisabled();
    expect(screen.getByRole("checkbox")).toBeDisabled();
    expect(registrarMock).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Registrando pago..." }));
    expect(registrarMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolver?.({
        ok: true,
        message: "Pago registrado correctamente.",
        pago: PAGO_REGISTRADO,
      });
    });

    await waitFor(() =>
      expect(pushMock).toHaveBeenCalledWith(`/admin/socios/pagos/${PAGO_ID}`),
    );
    expect(registrarMock).toHaveBeenCalledTimes(1);
    expect(refreshMock).toHaveBeenCalledTimes(1);
  });
});
