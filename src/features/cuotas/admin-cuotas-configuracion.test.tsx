import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { formatearMoneda } from "@/lib/formatting/moneda";
import { MENSAJE_IMPORTE_INVALIDO, MENSAJE_IMPORTE_OBLIGATORIO } from "@/lib/validation/montos";
import { MENSAJE_PERIODO_INVALIDO } from "@/lib/validation/periodos";
import type { GeneracionCuotas } from "@/types/cuotas";
import {
  AdminCuotasConfiguracion,
  type AdminCuotasConfiguracionProps,
} from "./admin-cuotas-configuracion";
import { configurarImporteCuotaAction, generarCuotasMensualesAction } from "./cuotas-actions";

const refreshMock = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock }),
}));

vi.mock("./cuotas-actions", () => ({
  configurarImporteCuotaAction: vi.fn(),
  generarCuotasMensualesAction: vi.fn(),
}));

const configurarMock = vi.mocked(configurarImporteCuotaAction);
const generarMock = vi.mocked(generarCuotasMensualesAction);

function textoMoneda(valor: string): string {
  return formatearMoneda(valor).replace(/\s+/g, " ").trim();
}

const CONFIGURACION = {
  importeMensual: "5200.50",
  actualizadoEn: "2026-12-01T10:00:00.000Z",
  actualizadoPor: "admin-1",
};

const GENERACION: GeneracionCuotas = {
  periodo: "2026-12",
  importe_mensual: "5200.50",
  fecha_vencimiento: "2026-12-10",
  fecha_gracia_hasta: "2026-12-15",
  socios_activos: 10,
  generadas: 8,
  existentes: 2,
};

function renderizar(overrides: Partial<AdminCuotasConfiguracionProps> = {}) {
  return render(
    <AdminCuotasConfiguracion
      configuracion={CONFIGURACION}
      periodoInicial="2026-12"
      fechaHoy="2026-12-25"
      {...overrides}
    />,
  );
}

function importeEnviado(): string | null {
  const formData = configurarMock.mock.calls[0]?.[1];
  if (!(formData instanceof FormData)) {
    throw new Error("No se envió el formulario de importe.");
  }
  return formData.get("importe") as string | null;
}

function periodoEnviado(): string | null {
  const formData = generarMock.mock.calls[0]?.[1];
  if (!(formData instanceof FormData)) {
    throw new Error("No se envió el formulario de generación.");
  }
  return formData.get("periodo") as string | null;
}

describe("AdminCuotasConfiguracion", () => {
  beforeEach(() => {
    configurarMock.mockReset();
    generarMock.mockReset();
    refreshMock.mockReset();
  });

  it("muestra la configuración vigente, el importe precargado y el período inicial", () => {
    renderizar();

    expect(screen.getByRole("heading", { name: "Importe mensual de la cuota" })).toBeInTheDocument();
    expect(screen.getByText(textoMoneda("5200.50"))).toBeInTheDocument();
    expect(screen.getByText("01/12/2026")).toBeInTheDocument();
    expect(screen.getByText("Administrador (admin-1)")).toBeInTheDocument();
    expect(screen.getByLabelText("Nuevo importe mensual")).toHaveValue("5200.50");
    expect(screen.getByLabelText("Período")).toHaveValue("2026-12");
    expect(screen.getByText(/Fecha de referencia del club: 25\/12\/2026/)).toBeInTheDocument();
  });

  it("muestra 'Sin configurar' cuando todavía no existe un importe mensual", () => {
    renderizar({ configuracion: null });

    expect(screen.getByText("Sin configurar")).toBeInTheDocument();
    expect(screen.getByLabelText("Nuevo importe mensual")).toHaveValue("");
    expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(2);
  });

  it("valida el importe en el cliente sin llamar al servidor", async () => {
    const user = userEvent.setup();
    renderizar();

    const input = screen.getByLabelText("Nuevo importe mensual");
    await user.clear(input);
    await user.click(screen.getByRole("button", { name: "Guardar importe mensual" }));

    expect(screen.getByText(MENSAJE_IMPORTE_OBLIGATORIO)).toBeInTheDocument();
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveFocus();
    expect(configurarMock).not.toHaveBeenCalled();
    expect(refreshMock).not.toHaveBeenCalled();

    await user.type(input, "100,123");
    expect(screen.queryByText(MENSAJE_IMPORTE_OBLIGATORIO)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Guardar importe mensual" }));

    expect(screen.getByText(MENSAJE_IMPORTE_INVALIDO)).toBeInTheDocument();
    expect(configurarMock).not.toHaveBeenCalled();
  });

  it("envía el importe original, muestra el éxito y refresca la vista", async () => {
    const user = userEvent.setup();
    configurarMock.mockResolvedValue({
      ok: true,
      message: `Importe mensual actualizado a ${formatearMoneda("6000.00")}.`,
      configuracion: { importe_mensual: "6000.00", actualizado_en: "2026-12-25T10:00:00.000Z" },
    });
    renderizar();

    const input = screen.getByLabelText("Nuevo importe mensual");
    await user.clear(input);
    await user.type(input, "6000,00");
    await user.click(screen.getByRole("button", { name: "Guardar importe mensual" }));

    expect(
      await screen.findByText(`Importe mensual actualizado a ${textoMoneda("6000.00")}.`),
    ).toBeInTheDocument();
    expect(configurarMock).toHaveBeenCalledTimes(1);
    expect(configurarMock.mock.calls[0]?.[0]).toBeNull();
    expect(importeEnviado()).toBe("6000,00");
    expect(input).toHaveValue("6000.00");
    expect(refreshMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Guardar importe mensual" })).toBeEnabled();
  });

  it("muestra errores del servicio y errores inesperados al configurar el importe", async () => {
    const user = userEvent.setup();
    configurarMock.mockResolvedValueOnce({
      ok: false,
      message: "El importe debe ser mayor a cero.",
      fieldErrors: { importe: "El importe debe ser mayor a cero." },
    });
    renderizar();

    const input = screen.getByLabelText("Nuevo importe mensual");
    await user.clear(input);
    await user.type(input, "500");
    await user.click(screen.getByRole("button", { name: "Guardar importe mensual" }));

    await waitFor(() =>
      expect(screen.getAllByText("El importe debe ser mayor a cero.")).toHaveLength(2),
    );
    expect(screen.getAllByRole("alert")).toHaveLength(2);
    expect(input).toHaveFocus();
    expect(refreshMock).not.toHaveBeenCalled();

    configurarMock.mockRejectedValueOnce(new Error("boom"));
    await user.click(screen.getByRole("button", { name: "Guardar importe mensual" }));
    expect(
      await screen.findByText(
        "No pudimos actualizar el importe mensual. Intentá nuevamente en unos minutos.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Guardar importe mensual" })).toBeEnabled();
  });

  it("deshabilita el botón mientras guarda el importe y evita envíos dobles", async () => {
    const user = userEvent.setup();
    const resolvers: Array<
      (valor: Awaited<ReturnType<typeof configurarImporteCuotaAction>>) => void
    > = [];
    configurarMock.mockImplementation(
      () =>
        new Promise<Awaited<ReturnType<typeof configurarImporteCuotaAction>>>((resolve) => {
          resolvers.push(resolve);
        }),
    );
    renderizar();

    const boton = screen.getByRole("button", { name: "Guardar importe mensual" });
    await user.click(boton);

    const botonEnviando = screen.getByRole("button", { name: "Guardando..." });
    expect(botonEnviando).toBeDisabled();
    expect(screen.getByLabelText("Nuevo importe mensual")).toBeDisabled();
    expect(configurarMock).toHaveBeenCalledTimes(1);

    resolvers[0]?.({
      ok: true,
      message: "Importe mensual actualizado.",
      configuracion: { importe_mensual: "5200.50", actualizado_en: "2026-12-25T10:00:00.000Z" },
    });

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Guardar importe mensual" })).toBeEnabled(),
    );
    expect(configurarMock).toHaveBeenCalledTimes(1);
  });

  it("valida el período en el cliente antes de generar cuotas", async () => {
    const user = userEvent.setup();
    renderizar();

    const input = screen.getByLabelText("Período");
    fireEvent.change(input, { target: { value: "" } });
    await user.click(screen.getByRole("button", { name: "Generar cuotas del período" }));

    expect(screen.getByText(MENSAJE_PERIODO_INVALIDO)).toBeInTheDocument();
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveFocus();
    expect(generarMock).not.toHaveBeenCalled();
  });

  it("genera las cuotas del período, muestra el resumen y refresca la vista", async () => {
    const user = userEvent.setup();
    generarMock.mockResolvedValue({
      ok: true,
      message: "Cuotas de 12/2026 procesadas: 8 generadas y 2 ya existentes.",
      generacion: GENERACION,
    });
    renderizar();

    await user.click(screen.getByRole("button", { name: "Generar cuotas del período" }));

    expect(
      await screen.findByText("Cuotas de 12/2026 procesadas: 8 generadas y 2 ya existentes."),
    ).toBeInTheDocument();
    expect(screen.getByText("Cuotas procesadas")).toBeInTheDocument();
    expect(generarMock).toHaveBeenCalledTimes(1);
    expect(generarMock.mock.calls[0]?.[0]).toBeNull();
    expect(periodoEnviado()).toBe("2026-12");
    expect(screen.getByText("12/2026")).toBeInTheDocument();
    expect(screen.getAllByText(textoMoneda("5200.50"))).toHaveLength(2);
    expect(screen.getByText("10/12/2026")).toBeInTheDocument();
    expect(screen.getByText("15/12/2026")).toBeInTheDocument();
    expect(screen.getByText("10")).toBeInTheDocument();
    expect(screen.getByText("8 generadas · 2 ya existían")).toBeInTheDocument();
    expect(refreshMock).toHaveBeenCalledTimes(1);
  });

  it("muestra errores del servicio y errores inesperados al generar cuotas", async () => {
    const user = userEvent.setup();
    generarMock.mockResolvedValueOnce({
      ok: false,
      message: "Configurá el importe mensual antes de generar cuotas.",
      fieldErrors: { periodo: MENSAJE_PERIODO_INVALIDO },
    });
    renderizar();

    await user.click(screen.getByRole("button", { name: "Generar cuotas del período" }));

    expect(
      await screen.findByText("Configurá el importe mensual antes de generar cuotas."),
    ).toBeInTheDocument();
    expect(screen.getByText(MENSAJE_PERIODO_INVALIDO)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText("Período")).toHaveFocus());
    expect(screen.queryByText("Cuotas procesadas")).not.toBeInTheDocument();
    expect(refreshMock).not.toHaveBeenCalled();

    generarMock.mockRejectedValueOnce(new Error("boom"));
    await user.click(screen.getByRole("button", { name: "Generar cuotas del período" }));
    expect(
      await screen.findByText(
        "No pudimos generar las cuotas. Intentá nuevamente en unos minutos.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Generar cuotas del período" })).toBeEnabled();
  });

  it("deshabilita la generación mientras está en curso y evita envíos dobles", async () => {
    const user = userEvent.setup();
    const resolvers: Array<
      (valor: Awaited<ReturnType<typeof generarCuotasMensualesAction>>) => void
    > = [];
    generarMock.mockImplementation(
      () =>
        new Promise<Awaited<ReturnType<typeof generarCuotasMensualesAction>>>((resolve) => {
          resolvers.push(resolve);
        }),
    );
    renderizar();

    await user.click(screen.getByRole("button", { name: "Generar cuotas del período" }));

    expect(screen.getByRole("button", { name: "Generando..." })).toBeDisabled();
    expect(screen.getByLabelText("Período")).toBeDisabled();
    expect(generarMock).toHaveBeenCalledTimes(1);

    resolvers[0]?.({
      ok: true,
      message: "Cuotas de 12/2026 procesadas: 0 generadas y 10 ya existentes.",
      generacion: { ...GENERACION, generadas: 0, existentes: 10 },
    });

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Generar cuotas del período" })).toBeEnabled(),
    );
    expect(generarMock).toHaveBeenCalledTimes(1);
  });
});
