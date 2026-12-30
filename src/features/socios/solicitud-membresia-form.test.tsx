import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SolicitudMembresiaForm } from "./solicitud-membresia-form";
import { solicitarMembresia } from "./solicitud-membresia-actions";

vi.mock("./solicitud-membresia-actions", () => ({
  solicitarMembresia: vi.fn(),
}));

const solicitarMembresiaMock = vi.mocked(solicitarMembresia);

function changeField(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

function fillFields() {
  changeField("DNI", "30.123.456");
  changeField("Nombre", "Ana");
  changeField("Apellido", "Pérez");
  changeField("Fecha de nacimiento", "1990-05-10");
  changeField("Teléfono", "11 2345-6789");
}

describe("SolicitudMembresiaForm", () => {
  beforeEach(() => {
    solicitarMembresiaMock.mockReset();
  });

  it("muestra los campos personales de la solicitud", () => {
    render(<SolicitudMembresiaForm />);

    expect(screen.getByLabelText("DNI")).toBeInTheDocument();
    expect(screen.getByLabelText("Nombre")).toBeInTheDocument();
    expect(screen.getByLabelText("Apellido")).toBeInTheDocument();
    expect(screen.getByLabelText("Fecha de nacimiento")).toBeInTheDocument();
    expect(screen.getByLabelText("Teléfono")).toBeInTheDocument();
  });

  it("valida todos los campos antes de llamar al servidor", async () => {
    const user = userEvent.setup();
    render(<SolicitudMembresiaForm />);

    await user.click(screen.getByRole("button", { name: "Enviar solicitud" }));

    expect(screen.getByText("Ingresá un DNI válido (7 u 8 dígitos).")).toBeInTheDocument();
    expect(screen.getByText("Ingresá tu nombre.")).toBeInTheDocument();
    expect(screen.getByText("Ingresá tu apellido.")).toBeInTheDocument();
    expect(screen.getByText("Ingresá tu fecha de nacimiento.")).toBeInTheDocument();
    expect(screen.getByText("Ingresá tu teléfono.")).toBeInTheDocument();
    expect(solicitarMembresiaMock).not.toHaveBeenCalled();
  });

  it("envía la solicitud normalizada y muestra la confirmación con enlace al inicio", async () => {
    const user = userEvent.setup();
    solicitarMembresiaMock.mockResolvedValue({
      ok: true,
      message: "Tu solicitud de membresía fue enviada. Quedó pendiente de revisión.",
    });
    render(<SolicitudMembresiaForm />);
    fillFields();
    await user.click(screen.getByRole("button", { name: "Enviar solicitud" }));

    expect(solicitarMembresiaMock).toHaveBeenCalledWith({
      dni: "30123456",
      nombre: "Ana",
      apellido: "Pérez",
      fechaNacimiento: "1990-05-10",
      telefono: "11 2345-6789",
    });
    expect(await screen.findByText("Solicitud enviada")).toBeInTheDocument();
    expect(
      screen.getByText("Tu solicitud de membresía fue enviada. Quedó pendiente de revisión."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ir a mi espacio personal" })).toHaveAttribute(
      "href",
      "/inicio",
    );
  });

  it("muestra los errores de servidor debajo del campo correspondiente", async () => {
    const user = userEvent.setup();
    solicitarMembresiaMock.mockResolvedValue({
      ok: false,
      message: "Revisá los datos ingresados.",
      fieldErrors: { dni: "El DNI ya está registrado en una solicitud o socio activo." },
    });
    render(<SolicitudMembresiaForm />);
    fillFields();
    await user.click(screen.getByRole("button", { name: "Enviar solicitud" }));

    expect(
      await screen.findByText("El DNI ya está registrado en una solicitud o socio activo."),
    ).toBeInTheDocument();
    expect(screen.getByText("Revisá los datos ingresados.")).toBeInTheDocument();
  });

  it("muestra un error general ante un fallo inesperado", async () => {
    const user = userEvent.setup();
    solicitarMembresiaMock.mockRejectedValue(new Error("fallo de red"));
    render(<SolicitudMembresiaForm />);
    fillFields();
    await user.click(screen.getByRole("button", { name: "Enviar solicitud" }));

    expect(
      await screen.findByText(
        "No pudimos enviar tu solicitud. Intentá nuevamente en unos minutos.",
      ),
    ).toBeInTheDocument();
  });

  it("deshabilita el envío mientras la solicitud está en curso", async () => {
    const user = userEvent.setup();
    let resolveRequest: (value: Awaited<ReturnType<typeof solicitarMembresia>>) => void =
      () => {};
    solicitarMembresiaMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRequest = resolve;
        }),
    );
    render(<SolicitudMembresiaForm />);
    fillFields();
    await user.click(screen.getByRole("button", { name: "Enviar solicitud" }));

    expect(await screen.findByRole("button", { name: "Enviando solicitud..." })).toBeDisabled();

    resolveRequest({ ok: true, message: "Solicitud recibida." });
    expect(await screen.findByText("Solicitud recibida.")).toBeInTheDocument();
  });
});
