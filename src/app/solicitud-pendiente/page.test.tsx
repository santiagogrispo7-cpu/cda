import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSocioActual } from "@/lib/auth/socio-actual";
import SolicitudPendientePage from "./page";

vi.mock("@/lib/auth/socio-actual", () => ({
  getSocioActual: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));

const getSocioActualMock = vi.mocked(getSocioActual);

const socioBase = {
  id: "socio-1",
  user_id: "user-1",
  nombre: "Ana",
  apellido: "Pérez",
  email: "ana@club.org",
  rol: "socio" as const,
  estado: "pendiente" as const,
  motivo_rechazo: null,
  confirmado_en: "2026-12-01T10:00:00.000Z",
  expira_en: null,
};

describe("SolicitudPendientePage", () => {
  beforeEach(() => {
    getSocioActualMock.mockReset();
  });

  it("redirige al login si no hay sesión", async () => {
    getSocioActualMock.mockResolvedValue(null);

    await expect(SolicitudPendientePage()).rejects.toThrow("REDIRECT:/login");
  });

  it("redirige al inicio si la solicitud ya está aprobada", async () => {
    getSocioActualMock.mockResolvedValue({ ...socioBase, estado: "aprobada" });

    await expect(SolicitudPendientePage()).rejects.toThrow("REDIRECT:/inicio");
  });

  it("muestra el estado pendiente con cierre de sesión y sin recuperación", async () => {
    getSocioActualMock.mockResolvedValue(socioBase);

    render(await SolicitudPendientePage());

    expect(
      screen.getByRole("heading", { level: 1, name: "Solicitud pendiente" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Estado: pendiente")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cerrar sesión" })).toBeInTheDocument();
    expect(screen.getByDisplayValue("socio")).toHaveAttribute("name", "destino");
    expect(
      screen.queryByRole("button", { name: "Recuperar solicitud" }),
    ).not.toBeInTheDocument();
  });

  it("muestra el motivo cuando la solicitud fue rechazada", async () => {
    getSocioActualMock.mockResolvedValue({
      ...socioBase,
      estado: "rechazada",
      motivo_rechazo: "Documentación incompleta",
    });

    render(await SolicitudPendientePage());

    expect(
      screen.getByRole("heading", { level: 1, name: "Solicitud rechazada" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Estado: rechazada")).toBeInTheDocument();
    expect(screen.getByText("Motivo: Documentación incompleta")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Recuperar solicitud" }),
    ).not.toBeInTheDocument();
  });

  it("muestra un mensaje alternativo cuando la solicitud rechazada no tiene motivo", async () => {
    getSocioActualMock.mockResolvedValue({
      ...socioBase,
      estado: "rechazada",
      motivo_rechazo: null,
    });

    render(await SolicitudPendientePage());

    expect(
      screen.getByText("No se indicó un motivo. Consultá con la administración del club."),
    ).toBeInTheDocument();
  });

  it("explica la expiración y ofrece recuperar la solicitud", async () => {
    getSocioActualMock.mockResolvedValue({
      ...socioBase,
      estado: "expirada",
      confirmado_en: null,
      expira_en: "2026-12-05T10:00:00.000Z",
    });

    render(await SolicitudPendientePage());

    expect(
      screen.getByRole("heading", { level: 1, name: "Solicitud expirada" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Estado: expirada")).toBeInTheDocument();
    expect(
      screen.getByText(
        /el plazo para revisar tu solicitud venció y el dni volvió a quedar disponible/i,
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Recuperar solicitud" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cerrar sesión" })).toBeInTheDocument();
  });
});
