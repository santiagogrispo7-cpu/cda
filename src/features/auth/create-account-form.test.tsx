import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CreateAccountForm } from "./create-account-form";
import { registrarCuenta } from "./registro-actions";

vi.mock("./registro-actions", () => ({
  registrarCuenta: vi.fn(),
}));

const registrarCuentaMock = vi.mocked(registrarCuenta);

function changeField(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

function fillForm() {
  changeField("Correo electrónico", "ana@club.org");
  changeField("Contraseña", "ClaveSegura1");
  changeField("Confirmar contraseña", "ClaveSegura1");
  fireEvent.click(screen.getByRole("checkbox"));
}

describe("CreateAccountForm", () => {
  beforeEach(() => {
    registrarCuentaMock.mockReset();
  });

  it("muestra un único paso con los campos de la cuenta personal", () => {
    render(<CreateAccountForm />);

    expect(screen.getByText("Cuenta personal")).toBeInTheDocument();
    expect(screen.getByLabelText("Correo electrónico")).toBeInTheDocument();
    expect(screen.getByLabelText("Contraseña")).toBeInTheDocument();
    expect(screen.getByLabelText("Confirmar contraseña")).toBeInTheDocument();
    expect(screen.getByRole("checkbox")).toBeInTheDocument();
    expect(screen.queryByLabelText("DNI")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Nombre")).not.toBeInTheDocument();
    expect(screen.queryByText(/paso 1 de 2/i)).not.toBeInTheDocument();
  });

  it("valida correo, contraseña, coincidencia y términos antes de enviar", async () => {
    const user = userEvent.setup();
    render(<CreateAccountForm />);

    changeField("Correo electrónico", "correo-invalido");
    changeField("Contraseña", "debil");
    changeField("Confirmar contraseña", "otra");
    await user.click(screen.getByRole("button", { name: "Crear cuenta" }));

    expect(screen.getByText("Ingresá un correo electrónico válido.")).toBeInTheDocument();
    expect(screen.getByText("La contraseña debe tener al menos 8 caracteres.")).toBeInTheDocument();
    expect(screen.getByText("Las contraseñas no coinciden.")).toBeInTheDocument();
    expect(screen.getByText("Tenés que aceptar los términos y condiciones.")).toBeInTheDocument();
    expect(registrarCuentaMock).not.toHaveBeenCalled();
  });

  it("envía los datos de la cuenta al servidor y muestra la confirmación de correo", async () => {
    const user = userEvent.setup();
    registrarCuentaMock.mockResolvedValue({
      ok: true,
      message: "Te enviamos un correo de confirmación.",
    });
    render(<CreateAccountForm />);
    fillForm();
    await user.click(screen.getByRole("button", { name: "Crear cuenta" }));

    expect(registrarCuentaMock).toHaveBeenCalledWith({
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
    registrarCuentaMock.mockResolvedValue({
      ok: false,
      message: "Revisá los datos ingresados.",
      fieldErrors: { email: "Ya existe una cuenta con ese correo electrónico." },
    });
    render(<CreateAccountForm />);
    fillForm();
    await user.click(screen.getByRole("button", { name: "Crear cuenta" }));

    expect(
      await screen.findByText("Ya existe una cuenta con ese correo electrónico."),
    ).toBeInTheDocument();
    expect(screen.getByText("Revisá los datos ingresados.")).toBeInTheDocument();
  });

  it("deshabilita el botón mientras la solicitud está en curso", async () => {
    const user = userEvent.setup();
    let resolveRequest: (value: Awaited<ReturnType<typeof registrarCuenta>>) => void =
      () => {};
    registrarCuentaMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRequest = resolve;
        }),
    );
    render(<CreateAccountForm />);
    fillForm();
    await user.click(screen.getByRole("button", { name: "Crear cuenta" }));

    expect(await screen.findByRole("button", { name: "Creando cuenta..." })).toBeDisabled();

    resolveRequest({ ok: true, message: "Listo." });
    expect(await screen.findByText("Listo.")).toBeInTheDocument();
  });
});
