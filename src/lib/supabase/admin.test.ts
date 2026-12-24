import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { crearClienteSupabaseAdmin } from "./admin";

vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn(),
}));

const createClientMock = vi.mocked(createClient);

describe("crearClienteSupabaseAdmin", () => {
  beforeEach(() => {
    createClientMock.mockReset();
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://club.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-role-secreta");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    ["sin URL", "", "service-role-secreta"],
    ["sin service_role", "https://club.supabase.co", ""],
    ["URL inválida", "no-es-una-url", "service-role-secreta"],
    ["protocolo no permitido", "ftp://club.supabase.co", "service-role-secreta"],
    ["URL con credenciales", "https://user:pass@club.supabase.co", "service-role-secreta"],
  ])("devuelve null sin crear cliente con %s", (_caso, url, key) => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", url);
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", key);

    expect(crearClienteSupabaseAdmin()).toBeNull();
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("crea un cliente administrativo sin persistir sesión ni refrescar tokens", () => {
    const cliente = { auth: {} };
    createClientMock.mockReturnValue(cliente as never);

    const resultado = crearClienteSupabaseAdmin();

    expect(resultado).toBe(cliente);
    expect(createClientMock).toHaveBeenCalledWith(
      "https://club.supabase.co",
      "service-role-secreta",
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
          detectSessionInUrl: false,
        },
      },
    );
  });

  it("devuelve null si la creación del cliente lanza una excepción", () => {
    createClientMock.mockImplementation(() => {
      throw new Error("configuración inválida");
    });

    expect(crearClienteSupabaseAdmin()).toBeNull();
  });
});
