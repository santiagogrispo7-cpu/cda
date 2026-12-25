import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as membresiaSchema from "./membresia-schema";
import { AdminMembresiaAcciones } from "./admin-membresia-acciones";
import { cambiarEstadoMembresiaAction } from "./membresia-actions";

const refreshMock = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock }),
}));

vi.mock("./membresia-actions", () => ({
  cambiarEstadoMembresiaAction: vi.fn(),
}));

const accionMock = vi.mocked(cambiarEstadoMembresiaAction);
const { CONFIRMACION_MEMBRESIA_OBLIGATORIA, MOTIVO_MEMBRESIA_OBLIGATORIO } = membresiaSchema;
const SOCIO_ID = "8f6d1c2a-3b4e-4f5a-9b6c-7d8e9f0a1b2c";

function datosEnviados(llamada = 0) {
  const argumentos = accionMock.mock.calls[llamada];
  const formData = argumentos?.[1];
  if (!(formData instanceof FormData)) {
    throw new Error("No se envió el formulario de membresía.");
  }

  return {
    socioId: formData.get("socioId"),
    estado: formData.get("estado"),
    motivo: formData.get("motivo"),
    confirmado: formData.get("confirmado"),
  };
}

describe("AdminMembresiaAcciones", () => {
  beforeEach(() => {
    accionMock.mockReset();
    refreshMock.mockReset();
  });

  it("no muestra acciones cuando el socio no tiene membresía asignada", () => {
    const { container } = render(
      <AdminMembresiaAcciones socioId={SOCIO_ID} estadoActual={null} />,
    );

    expect(container).toBeEmptyDOMElement();
    expect(accionMock).not.toHaveBeenCalled();
  });

  it.each([
    ["activa", ["Inactivar membresía", "Dar de baja"], "Activar membresía"],
    ["inactiva", ["Activar membresía", "Dar de baja"], "Inactivar membresía"],
    ["baja", ["Activar membresía", "Inactivar membresía"], "Dar de baja"],
  ] as const)(
    "ofrece solo transiciones distintas cuando la membresía está %s",
    (estadoActual, acciones, accionAusente) => {
      render(<AdminMembresiaAcciones socioId={SOCIO_ID} estadoActual={estadoActual} />);

      for (const accion of acciones) {
        expect(screen.getByRole("button", { name: accion })).toBeInTheDocument();
      }
      expect(screen.queryByRole("button", { name: accionAusente })).not.toBeInTheDocument();
      expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    },
  );

  it("activa la membresía sin motivo ni confirmación y refresca la ficha", async () => {
    const user = userEvent.setup();
    accionMock.mockResolvedValue({
      ok: true,
      message: "Membresía activada.",
      estado: "activa",
    });
    render(<AdminMembresiaAcciones socioId={SOCIO_ID} estadoActual="inactiva" />);

    await user.click(screen.getByRole("button", { name: "Activar membresía" }));

    expect(screen.getByText("Confirmar cambio a membresía activa")).toBeInTheDocument();
    const motivoInput = screen.getByLabelText("Motivo de activación (opcional)");
    expect(motivoInput).toHaveFocus();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByText(/Confirmo que quiero/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Confirmar activación" }));

    expect(await screen.findByText("Membresía activada.")).toBeInTheDocument();
    expect(accionMock).toHaveBeenCalledTimes(1);
    expect(accionMock.mock.calls[0]?.[0]).toBeNull();
    expect(datosEnviados()).toEqual({
      socioId: SOCIO_ID,
      estado: "activa",
      motivo: "",
      confirmado: "false",
    });
    expect(refreshMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByLabelText("Motivo de activación (opcional)")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Activar membresía" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dar de baja" })).toBeInTheDocument();
  });

  it("envía el motivo opcional normalizado al activar una membresía dada de baja", async () => {
    const user = userEvent.setup();
    accionMock.mockResolvedValue({
      ok: true,
      message: "Membresía activada.",
      estado: "activa",
    });
    render(<AdminMembresiaAcciones socioId={SOCIO_ID} estadoActual="baja" />);

    await user.click(screen.getByRole("button", { name: "Activar membresía" }));
    await user.type(
      screen.getByLabelText("Motivo de activación (opcional)"),
      "  regularización de la situación  ",
    );
    await user.click(screen.getByRole("button", { name: "Confirmar activación" }));

    await waitFor(() => expect(accionMock).toHaveBeenCalledTimes(1));
    expect(datosEnviados()).toEqual({
      socioId: SOCIO_ID,
      estado: "activa",
      motivo: "regularización de la situación",
      confirmado: "false",
    });
  });

  it("valida motivo y confirmación antes de inactivar sin llamar al servidor", async () => {
    const user = userEvent.setup();
    render(<AdminMembresiaAcciones socioId={SOCIO_ID} estadoActual="activa" />);

    await user.click(screen.getByRole("button", { name: "Inactivar membresía" }));
    expect(screen.getByText("Confirmar cambio a membresía inactiva")).toBeInTheDocument();
    expect(screen.getByLabelText("Motivo de inactivación (obligatorio)")).toHaveFocus();

    await user.click(screen.getByRole("button", { name: "Confirmar inactivación" }));

    expect(screen.getByText(MOTIVO_MEMBRESIA_OBLIGATORIO)).toBeInTheDocument();
    expect(screen.getByText(CONFIRMACION_MEMBRESIA_OBLIGATORIA)).toBeInTheDocument();
    expect(screen.getByLabelText("Motivo de inactivación (obligatorio)")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(
      screen.getByRole("checkbox", {
        name: "Confirmo que quiero inactivar esta membresía",
      }),
    ).toHaveAttribute("aria-invalid", "true");
    expect(accionMock).not.toHaveBeenCalled();
    expect(refreshMock).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText("Motivo de inactivación (obligatorio)"), "Decisión");
    expect(screen.queryByText(MOTIVO_MEMBRESIA_OBLIGATORIO)).not.toBeInTheDocument();
    expect(screen.getByText(CONFIRMACION_MEMBRESIA_OBLIGATORIA)).toBeInTheDocument();

    await user.click(
      screen.getByRole("checkbox", {
        name: "Confirmo que quiero inactivar esta membresía",
      }),
    );
    expect(screen.queryByText(CONFIRMACION_MEMBRESIA_OBLIGATORIA)).not.toBeInTheDocument();
    expect(accionMock).not.toHaveBeenCalled();
  });

  it("exige la confirmación explícita aunque el motivo esté completo", async () => {
    const user = userEvent.setup();
    render(<AdminMembresiaAcciones socioId={SOCIO_ID} estadoActual="activa" />);

    await user.click(screen.getByRole("button", { name: "Inactivar membresía" }));
    await user.type(
      screen.getByLabelText("Motivo de inactivación (obligatorio)"),
      "Decisión de la comisión directiva",
    );
    await user.click(screen.getByRole("button", { name: "Confirmar inactivación" }));

    expect(screen.getByText(CONFIRMACION_MEMBRESIA_OBLIGATORIA)).toBeInTheDocument();
    expect(screen.queryByText(MOTIVO_MEMBRESIA_OBLIGATORIO)).not.toBeInTheDocument();
    const checkbox = screen.getByRole("checkbox", {
      name: "Confirmo que quiero inactivar esta membresía",
    });
    expect(checkbox).toHaveAttribute("aria-invalid", "true");
    expect(checkbox).toHaveFocus();
    expect(accionMock).not.toHaveBeenCalled();
  });

  it("inactiva la membresía con motivo normalizado y confirmación", async () => {
    const user = userEvent.setup();
    accionMock.mockResolvedValue({
      ok: true,
      message: "Membresía inactivada.",
      estado: "inactiva",
    });
    render(<AdminMembresiaAcciones socioId={SOCIO_ID} estadoActual="activa" />);

    await user.click(screen.getByRole("button", { name: "Inactivar membresía" }));
    await user.type(
      screen.getByLabelText("Motivo de inactivación (obligatorio)"),
      "  Decisión de la comisión directiva  ",
    );
    await user.click(
      screen.getByRole("checkbox", {
        name: "Confirmo que quiero inactivar esta membresía",
      }),
    );
    await user.click(screen.getByRole("button", { name: "Confirmar inactivación" }));

    expect(await screen.findByText("Membresía inactivada.")).toBeInTheDocument();
    expect(accionMock).toHaveBeenCalledTimes(1);
    expect(datosEnviados()).toEqual({
      socioId: SOCIO_ID,
      estado: "inactiva",
      motivo: "Decisión de la comisión directiva",
      confirmado: "true",
    });
    expect(refreshMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Inactivar membresía" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dar de baja" })).toBeInTheDocument();
  });

  it("da de baja la membresía con motivo normalizado y confirmación", async () => {
    const user = userEvent.setup();
    accionMock.mockResolvedValue({
      ok: true,
      message: "Membresía dada de baja.",
      estado: "baja",
    });
    render(<AdminMembresiaAcciones socioId={SOCIO_ID} estadoActual="inactiva" />);

    await user.click(screen.getByRole("button", { name: "Dar de baja" }));

    expect(screen.getByText("Confirmar cambio a membresía de baja")).toBeInTheDocument();
    expect(screen.getByLabelText("Motivo de baja (obligatorio)")).toBeInTheDocument();
    expect(
      screen.getByRole("checkbox", {
        name: "Confirmo que quiero dar de baja esta membresía",
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirmar baja" })).toBeInTheDocument();

    await user.type(
      screen.getByLabelText("Motivo de baja (obligatorio)"),
      "  Baja solicitada por el socio  ",
    );
    await user.click(
      screen.getByRole("checkbox", {
        name: "Confirmo que quiero dar de baja esta membresía",
      }),
    );
    await user.click(screen.getByRole("button", { name: "Confirmar baja" }));

    expect(await screen.findByText("Membresía dada de baja.")).toBeInTheDocument();
    expect(datosEnviados()).toEqual({
      socioId: SOCIO_ID,
      estado: "baja",
      motivo: "Baja solicitada por el socio",
      confirmado: "true",
    });
    expect(refreshMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Activar membresía" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dar de baja" })).toBeInTheDocument();
  });

  it("cancela el formulario y limpia motivo, confirmación y errores", async () => {
    const user = userEvent.setup();
    render(<AdminMembresiaAcciones socioId={SOCIO_ID} estadoActual="activa" />);

    await user.click(screen.getByRole("button", { name: "Dar de baja" }));
    await user.type(screen.getByLabelText("Motivo de baja (obligatorio)"), "Motivo");
    await user.click(screen.getByRole("button", { name: "Confirmar baja" }));
    expect(screen.getByText(CONFIRMACION_MEMBRESIA_OBLIGATORIA)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByText(CONFIRMACION_MEMBRESIA_OBLIGATORIA)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Inactivar membresía" })).toBeInTheDocument();
    expect(accionMock).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Dar de baja" }));
    expect(screen.getByLabelText("Motivo de baja (obligatorio)")).toHaveValue("");
    expect(
      screen.getByRole("checkbox", {
        name: "Confirmo que quiero dar de baja esta membresía",
      }),
    ).not.toBeChecked();
    expect(screen.queryByText(CONFIRMACION_MEMBRESIA_OBLIGATORIA)).not.toBeInTheDocument();
  });

  it("muestra errores de campo del servidor y los limpia al editar", async () => {
    const user = userEvent.setup();
    accionMock.mockResolvedValue({
      ok: false,
      message: "No se pudo validar el cambio de membresía.",
      fieldErrors: {
        motivo: "El motivo fue rechazado por el servidor.",
        confirmado: "El servidor exige la confirmación.",
      },
    });
    render(<AdminMembresiaAcciones socioId={SOCIO_ID} estadoActual="activa" />);

    await user.click(screen.getByRole("button", { name: "Inactivar membresía" }));
    const motivoInput = screen.getByLabelText("Motivo de inactivación (obligatorio)");
    const checkbox = screen.getByRole("checkbox", {
      name: "Confirmo que quiero inactivar esta membresía",
    });
    await user.type(motivoInput, "Motivo enviado");
    await user.click(checkbox);
    await user.click(screen.getByRole("button", { name: "Confirmar inactivación" }));

    expect(
      await screen.findByText("No se pudo validar el cambio de membresía."),
    ).toBeInTheDocument();
    expect(screen.getByText("El motivo fue rechazado por el servidor.")).toBeInTheDocument();
    expect(screen.getByText("El servidor exige la confirmación.")).toBeInTheDocument();
    expect(motivoInput).toHaveAttribute("aria-invalid", "true");
    expect(checkbox).toHaveAttribute("aria-invalid", "true");
    expect(motivoInput).toHaveFocus();
    expect(refreshMock).not.toHaveBeenCalled();

    await user.type(motivoInput, " ampliado");
    expect(screen.queryByText("El motivo fue rechazado por el servidor.")).not.toBeInTheDocument();
    expect(
      screen.queryByText("No se pudo validar el cambio de membresía."),
    ).not.toBeInTheDocument();
    expect(screen.getByText("El servidor exige la confirmación.")).toBeInTheDocument();

    await user.click(checkbox);
    expect(screen.queryByText("El servidor exige la confirmación.")).not.toBeInTheDocument();
    expect(refreshMock).not.toHaveBeenCalled();
  });

  it("mantiene el formulario abierto y muestra un error seguro si el servidor rechaza el cambio", async () => {
    const user = userEvent.setup();
    accionMock.mockResolvedValue({ ok: false, message: "No autorizado." });
    render(<AdminMembresiaAcciones socioId={SOCIO_ID} estadoActual="activa" />);

    await user.click(screen.getByRole("button", { name: "Inactivar membresía" }));
    const motivoInput = screen.getByLabelText("Motivo de inactivación (obligatorio)");
    await user.type(motivoInput, "Decisión");
    await user.click(
      screen.getByRole("checkbox", {
        name: "Confirmo que quiero inactivar esta membresía",
      }),
    );
    await user.click(screen.getByRole("button", { name: "Confirmar inactivación" }));

    expect(await screen.findByText("No autorizado.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirmar inactivación" })).toBeEnabled();
    expect(motivoInput).toBeEnabled();
    expect(refreshMock).not.toHaveBeenCalled();

    await user.type(motivoInput, " actualizada");
    expect(screen.queryByText("No autorizado.")).not.toBeInTheDocument();
  });

  it("deshabilita los controles mientras guarda y evita dobles envíos", async () => {
    const user = userEvent.setup();
    let resolver: (value: Awaited<ReturnType<typeof cambiarEstadoMembresiaAction>>) => void =
      () => {};
    accionMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolver = resolve;
        }),
    );
    render(<AdminMembresiaAcciones socioId={SOCIO_ID} estadoActual="activa" />);

    await user.click(screen.getByRole("button", { name: "Inactivar membresía" }));
    const motivoInput = screen.getByLabelText("Motivo de inactivación (obligatorio)");
    const checkbox = screen.getByRole("checkbox", {
      name: "Confirmo que quiero inactivar esta membresía",
    });
    await user.type(motivoInput, "Decisión");
    await user.click(checkbox);
    await user.click(screen.getByRole("button", { name: "Confirmar inactivación" }));

    const submit = await screen.findByRole("button", { name: "Guardando..." });
    expect(submit).toBeDisabled();
    expect(motivoInput).toBeDisabled();
    expect(checkbox).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled();
    const form = submit.closest("form");
    expect(form).not.toBeNull();
    expect(form).toHaveAttribute("aria-busy", "true");

    fireEvent.submit(form as HTMLFormElement);
    expect(accionMock).toHaveBeenCalledTimes(1);

    resolver({ ok: true, message: "Membresía inactivada.", estado: "inactiva" });

    expect(await screen.findByText("Membresía inactivada.")).toBeInTheDocument();
    expect(accionMock).toHaveBeenCalledTimes(1);
    expect(refreshMock).toHaveBeenCalledTimes(1);
  });

  it("muestra un error seguro ante una excepción y permite reintentar", async () => {
    const user = userEvent.setup();
    accionMock.mockRejectedValueOnce(new Error("detalle interno de red"));
    render(<AdminMembresiaAcciones socioId={SOCIO_ID} estadoActual="activa" />);

    await user.click(screen.getByRole("button", { name: "Inactivar membresía" }));
    await user.type(screen.getByLabelText("Motivo de inactivación (obligatorio)"), "Decisión");
    await user.click(
      screen.getByRole("checkbox", {
        name: "Confirmo que quiero inactivar esta membresía",
      }),
    );
    await user.click(screen.getByRole("button", { name: "Confirmar inactivación" }));

    expect(
      await screen.findByText(
        "No pudimos actualizar la membresía. Intentá nuevamente en unos minutos.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText("detalle interno de red")).not.toBeInTheDocument();
    expect(refreshMock).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Confirmar inactivación" })).toBeEnabled();

    accionMock.mockResolvedValueOnce({
      ok: true,
      message: "Membresía inactivada.",
      estado: "inactiva",
    });
    await user.click(screen.getByRole("button", { name: "Confirmar inactivación" }));

    expect(await screen.findByText("Membresía inactivada.")).toBeInTheDocument();
    expect(accionMock).toHaveBeenCalledTimes(2);
    expect(refreshMock).toHaveBeenCalledTimes(1);
  });
});
