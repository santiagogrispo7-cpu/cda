import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import LoginPage from "./page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

describe("LoginPage", () => {
  it("muestra la identidad del club, el escudo y el formulario de inicio de sesión", async () => {
    render(await LoginPage());

    expect(screen.getByRole("heading", { level: 1, name: "Iniciar sesión" })).toBeInTheDocument();
    expect(screen.getAllByText(/club deportivo alsina/i).length).toBeGreaterThan(0);
    expect(
      screen.getByRole("img", { name: "Escudo del Club Deportivo Alsina" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Correo electrónico")).toBeInTheDocument();
    expect(screen.getByLabelText("Contraseña")).toBeInTheDocument();
  });

  it("ofrece recuperación de contraseña, Google y acceso administrativo", async () => {
    render(await LoginPage());

    expect(screen.getByRole("link", { name: "¿Olvidaste tu contraseña?" })).toHaveAttribute(
      "href",
      "/recuperar-contrasena",
    );
    expect(screen.getByRole("button", { name: "Continuar con Google" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Acceso administrativo" })).toHaveAttribute(
      "href",
      "/admin/login",
    );
  });

  it("enlaza al registro de socios en dos pasos", async () => {
    render(await LoginPage());

    expect(screen.getByRole("link", { name: "Crear cuenta" })).toHaveAttribute(
      "href",
      "/crear-cuenta",
    );
    expect(screen.queryByText(/invitaci/i)).not.toBeInTheDocument();
  });

  it("muestra el error de confirmación cuando el enlace del correo no es válido", async () => {
    render(
      await LoginPage({
        searchParams: Promise.resolve({ error: "confirmacion" }),
      }),
    );

    expect(screen.getByText("No pudimos confirmar tu correo")).toBeInTheDocument();
    expect(
      screen.getByText(/el enlace de confirmación no es válido o venció/i),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Correo electrónico")).toBeInTheDocument();
  });

  it("muestra el error de registro cuando falta la solicitud asociada", async () => {
    render(
      await LoginPage({
        searchParams: Promise.resolve({ error: "registro" }),
      }),
    );

    expect(screen.getByText("No encontramos tu solicitud")).toBeInTheDocument();
    expect(
      screen.getByText(/confirmamos tu correo, pero no encontramos tu solicitud de socio/i),
    ).toBeInTheDocument();
  });

  it("no muestra avisos de callback para parámetros desconocidos", async () => {
    render(
      await LoginPage({
        searchParams: Promise.resolve({ error: "otro" }),
      }),
    );

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText("Contraseña actualizada")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Iniciar sesión" })).toBeInTheDocument();
  });

  it("muestra la confirmación cuando la contraseña se actualizó", async () => {
    render(
      await LoginPage({
        searchParams: Promise.resolve({ "contrasena-actualizada": "1" }),
      }),
    );

    expect(screen.getByText("Contraseña actualizada")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Tu contraseña se actualizó correctamente. Iniciá sesión con la nueva contraseña.",
      ),
    ).toBeInTheDocument();
  });

  it("enlaza al reenvío de confirmación de correo", async () => {
    render(await LoginPage());

    expect(screen.getByRole("link", { name: "Reenviar confirmación" })).toHaveAttribute(
      "href",
      "/reenviar-confirmacion",
    );
  });
});
