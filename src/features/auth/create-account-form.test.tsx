import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CreateAccountForm } from "./create-account-form";
import { registrarSocio } from "./registro-actions";

vi.mock("./registro-actions", () => ({
  registrarSocio: vi.fn(),
}));

const registrarSocioMock = vi.mocked(registrarSocio);

function changeField(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

function fillStep1() {
  changeField("DNI", "30123456");
  changeField("Nombre", "Ana");
  changeField("Apellido", "Pérez");
  changeField("Fecha de nacimiento", "1990-05-10");
  changeField("Teléfono", "11 2345-6789");
}

async function goToStep2(user: ReturnType<typeof userEvent.setup>) {
  fillStep1();
  await user.click(screen.getByRole("button", { name: "Continuar" }));
}

function fillStep2() {
  changeField("Correo electrónico", "ana@club.org");
  changeField("Contraseña", "ClaveSegura1");
  changeField("Confirmar contraseña", "ClaveSegura1");
  fireEvent.click(screen.getByRole("checkbox"));
}

describe("CreateAccountForm", () => {
  beforeEach(() => {
    registrarSocioMock.mockReset();
  });

  it("muestra el paso 1 con los campos de identificación personal", () => {
    render(<CreateAccountForm />);

    expect(screen.getByText("Paso 1 de 2")).toBeInTheDocument();
    expect(screen.getByLabelText("DNI")).toBeInTheDocument();
    expect(screen.getByLabelText("Nombre")).toBeInTheDocument();
    expect(screen.getByLabelText("Apellido")).toBeInTheDocument();
    expect(screen.getByLabelText("Fecha de nacimiento")).toBeInTheDocument();
    expect(screen.getByLabelText("Teléfono")).toBeInTheDocument();
    expect(screen.queryByLabelText("Correo electrónico")).not.toBeInTheDocument();
  });

  it("valida los campos del paso 1 antes de continuar", async () => {
    const user = userEvent.setup();
    render(<CreateAccountForm />);

    await user.click(screen.getByRole("button", { name: "Continuar" }));

    expect(screen.getByText("Ingresá un DNI válido (7 u 8 dígitos).")).toBeInTheDocument();
    expect(screen.getByText("Ingresá tu nombre.")).toBeInTheDocument();
    expect(screen.getByText("Ingresá tu apellido.")).toBeInTheDocument();
    expect(screen.getByText("Ingresá tu fecha de nacimiento.")).toBeInTheDocument();
    expect(screen.getByText("Ingresá tu teléfono.")).toBeInTheDocument();
    expect(screen.getByText("Paso 1 de 2")).toBeInTheDocument();
  });

  it("avanza al paso 2 y conserva los datos si se vuelve al paso anterior", async () => {
    const user = userEvent.setup();
    render(<CreateAccountForm />);

    await goToStep2(user);

    expect(screen.getByText("Paso 2 de 2")).toBeInTheDocument();
    expect(screen.getByLabelText("Correo electrónico")).toBeInTheDocument();
    expect(screen.getByLabelText("Contraseña")).toBeInTheDocument();
    expect(screen.getByLabelText("Confirmar contraseña")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Volver" }));

    expect(screen.getByText("Paso 1 de 2")).toBeInTheDocument();
    expect(screen.getByLabelText("DNI")).toHaveValue("30123456");
    expect(screen.getByLabelText("Nombre")).toHaveValue("Ana");
    expect(screen.getByLabelText("Apellido")).toHaveValue("Pérez");
    expect(screen.getByLabelText("Fecha de nacimiento")).toHaveValue("1990-05-10");
    expect(screen.getByLabelText("Teléfono")).toHaveValue("11 2345-6789");
  });

  it("valida correo, contraseña, coincidencia y términos en el paso 2", async () => {
    const user = userEvent.setup();
    render(<CreateAccountForm />);
    await goToStep2(user);

    changeField("Correo electrónico", "correo-invalido");
    changeField("Contraseña", "debil");
    changeField("Confirmar contraseña", "otra");
    await user.click(screen.getByRole("button", { name: "Crear cuenta" }));

    expect(screen.getByText("Ingresá un correo electrónico válido.")).toBeInTheDocument();
    expect(screen.getByText("La contraseña debe tener al menos 8 caracteres.")).toBeInTheDocument();
    expect(screen.getByText("Las contraseñas no coinciden.")).toBeInTheDocument();
    expect(screen.getByText("Tenés que aceptar los términos y condiciones.")).toBeInTheDocument();
    expect(registrarSocioMock).not.toHaveBeenCalled();
  });

  it("envía la solicitud al servidor y muestra la confirmación de correo", async () => {
    const user = userEvent.setup();
    registrarSocioMock.mockResolvedValue({
      ok: true,
      message: "Te enviamos un correo de confirmación.",
    });
    render(<CreateAccountForm />);
    await goToStep2(user);
    fillStep2();
    await user.click(screen.getByRole("button", { name: "Crear cuenta" }));

    expect(registrarSocioMock).toHaveBeenCalledWith({
      dni: "30123456",
      nombre: "Ana",
      apellido: "Pérez",
      fechaNacimiento: "1990-05-10",
      telefono: "11 2345-6789",
      email: "ana@club.org",
      password: "ClaveSegura1",
      confirmPassword: "ClaveSegura1",
      aceptaTerminos: true,
    });
    expect(screen.getByText("Revisá tu correo electrónico")).toBeInTheDocument();
    expect(screen.getByText("Te enviamos un correo de confirmación.")).toBeInTheDocument();
  });

  it("muestra los errores de servidor debajo del campo correspondiente", async () => {
    const user = userEvent.setup();
    registrarSocioMock.mockResolvedValue({
      ok: false,
      message: "Revisá los datos ingresados.",
      fieldErrors: { email: "Ya existe una cuenta con ese correo electrónico." },
    });
    render(<CreateAccountForm />);
    await goToStep2(user);
    fillStep2();
    await user.click(screen.getByRole("button", { name: "Crear cuenta" }));

    expect(
      screen.getByText("Ya existe una cuenta con ese correo electrónico."),
    ).toBeInTheDocument();
    expect(screen.getByText("Revisá los datos ingresados.")).toBeInTheDocument();
  });
});
