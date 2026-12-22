import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSocioActual } from "@/lib/auth/socio-actual";
import InicioPage from "./page";

vi.mock("@/lib/auth/socio-actual", () => ({
  getSocioActual: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));

const getSocioActualMock = vi.mocked(getSocioActual);

const socioAprobado = {
  id: "socio-1",
  user_id: "user-1",
  nombre: "Ana",
  apellido: "Pérez",
  email: "ana@club.org",
  rol: "socio" as const,
  estado: "aprobada" as const,
  motivo_rechazo: null,
  confirmado_en: "2026-12-01T10:00:00.000Z",
  expira_en: null,
};

describe("InicioPage", () => {
  beforeEach(() => {
    getSocioActualMock.mockReset();
  });

  it("muestra el inicio de la app para socios aprobados con la identidad del club", async () => {
    getSocioActualMock.mockResolvedValue(socioAprobado);

    const element = await InicioPage();
    render(element);

    expect(screen.getByRole("heading", { level: 1, name: "Inicio" })).toBeInTheDocument();
    expect(screen.getAllByText(/club deportivo alsina/i).length).toBeGreaterThan(0);
    expect(screen.getByText("Portal de socios")).toBeInTheDocument();
  });

  it("permite cerrar sesión y volver al login", async () => {
    getSocioActualMock.mockResolvedValue(socioAprobado);

    const element = await InicioPage();
    render(element);

    expect(screen.getByRole("link", { name: "Cerrar sesión" })).toHaveAttribute("href", "/login");
  });

  it("redirige al login si no hay sesión", async () => {
    getSocioActualMock.mockResolvedValue(null);

    await expect(InicioPage()).rejects.toThrow("REDIRECT:/login");
  });

  it("no muestra información privada si la solicitud está pendiente", async () => {
    getSocioActualMock.mockResolvedValue({ ...socioAprobado, estado: "pendiente" });

    await expect(InicioPage()).rejects.toThrow("REDIRECT:/solicitud-pendiente");
  });
});
