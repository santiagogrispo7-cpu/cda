import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AdminLoginPage from "./page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

describe("AdminLoginPage", () => {
  it("muestra el acceso administrativo para el personal del club", async () => {
    render(await AdminLoginPage());

    expect(
      screen.getByRole("heading", { level: 1, name: "Acceso administrativo" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Correo electrónico")).toBeInTheDocument();
    expect(screen.getByLabelText("Contraseña")).toBeInTheDocument();
    expect(
      screen.getByText(
        /administración general, administración de socios o administración de contenido/i,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText("Contraseña actualizada")).not.toBeInTheDocument();
  });

  it("enlaza la recuperación al contexto administrativo, el reenvío y no ofrece crear cuenta", async () => {
    render(await AdminLoginPage());

    expect(screen.getByRole("link", { name: "¿Olvidaste tu contraseña?" })).toHaveAttribute(
      "href",
      "/recuperar-contrasena?acceso=admin",
    );
    expect(screen.getByRole("link", { name: "Reenviar confirmación" })).toHaveAttribute(
      "href",
      "/reenviar-confirmacion?acceso=admin",
    );
    expect(screen.getByRole("link", { name: "Ir al portal de socios" })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(screen.queryByRole("link", { name: "Crear cuenta" })).not.toBeInTheDocument();
  });

  it("no ofrece inicio de sesión con Google", async () => {
    render(await AdminLoginPage());

    expect(screen.queryByRole("button", { name: "Continuar con Google" })).not.toBeInTheDocument();
  });

  it("muestra la confirmación de contraseña actualizada", async () => {
    render(
      await AdminLoginPage({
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

  it("no muestra la confirmación sin el parámetro correspondiente", async () => {
    render(
      await AdminLoginPage({
        searchParams: Promise.resolve({ "contrasena-actualizada": "0" }),
      }),
    );

    expect(screen.queryByText("Contraseña actualizada")).not.toBeInTheDocument();
  });
});
