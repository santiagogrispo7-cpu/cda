import { render, screen } from "@testing-library/react";
import { vi, describe, it, expect, beforeEach } from "vitest";
import { mockPaginaAdmin } from "@/test/pagina-admin-fake";
import ContenidoPage from "./page";

// Mock de Supabase server
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));

describe("ContenidoPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("debe renderizar el panel de contenido para admin_contenido", async () => {
    mockPaginaAdmin({ role: "admin_contenido" });

    render(await ContenidoPage());

    // El panel debe cargarse sin redirigir (usuario con rol correcto)
    expect(screen.getByRole("heading", { name: "Panel de Contenido" })).toBeInTheDocument();
  });

  it("debe denegar acceso a admin_socios", async () => {
    mockPaginaAdmin({ role: "admin_socios" });

    // Debe redirigir al login para admin_socios
    await expect(ContenidoPage()).rejects.toThrow("REDIRECT:/admin/login");
  });

  it("debe denegar acceso a socio", async () => {
    mockPaginaAdmin({ role: "socio" });

    // Debe redirigir (no debe mostrar el panel)
    await expect(ContenidoPage()).rejects.toThrow("REDIRECT:/admin/login");
  });

  it("debe denegar acceso a acceso anónimo", async () => {
    mockPaginaAdmin({ role: null });

    // Debe redirigir
    await expect(ContenidoPage()).rejects.toThrow("REDIRECT:/admin/login");
  });

  it("debe permitir acceso a admin_general", async () => {
    mockPaginaAdmin({ role: "admin_general" });

    render(await ContenidoPage());

    // El panel debe cargarse (admin_general tiene acceso completo)
    expect(screen.getByRole("heading", { name: "Panel de Contenido" })).toBeInTheDocument();
  });
});
