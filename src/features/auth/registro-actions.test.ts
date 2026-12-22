import { beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/server";
import { registrarSocio } from "./registro-actions";

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ origin: "http://localhost:3000" })),
}));

const createClientMock = vi.mocked(createClient);

const validInput = {
  dni: "30123456",
  nombre: "Ana",
  apellido: "Pérez",
  fechaNacimiento: "1990-05-10",
  telefono: "11 2345-6789",
  email: "ana@club.org",
  password: "ClaveSegura1",
  confirmPassword: "ClaveSegura1",
  aceptaTerminos: true,
};

function mockSupabase(options: {
  dniResult?: { data: boolean | null; error: unknown };
  dniResults?: Array<{ data: boolean | null; error: unknown }>;
  signUpResult?: { data: unknown; error: unknown };
}) {
  const rpc = options.dniResults
    ? vi.fn().mockImplementation(async () => options.dniResults!.shift())
    : vi.fn().mockResolvedValue(options.dniResult ?? { data: true, error: null });
  const signUp = vi
    .fn()
    .mockResolvedValue(
      options.signUpResult ?? { data: { user: { identities: [{ id: "1" }] } }, error: null },
    );

  createClientMock.mockResolvedValue({ rpc, auth: { signUp } } as never);
  return { rpc, signUp };
}

describe("registrarSocio", () => {
  beforeEach(() => {
    createClientMock.mockReset();
  });

  it("rechaza datos inválidos en el servidor sin llamar a Supabase", async () => {
    const result = await registrarSocio({ ...validInput, aceptaTerminos: false });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.fieldErrors?.aceptaTerminos).toBe(
        "Tenés que aceptar los términos y condiciones.",
      );
    }
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("devuelve error en DNI si ya existe una solicitud", async () => {
    const { signUp } = mockSupabase({ dniResult: { data: false, error: null } });

    const result = await registrarSocio(validInput);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.fieldErrors?.dni).toBe("Ya existe una solicitud registrada con ese DNI.");
    }
    expect(signUp).not.toHaveBeenCalled();
  });

  it("registra en Supabase Auth con metadata y redirección al callback", async () => {
    const { signUp } = mockSupabase({});

    const result = await registrarSocio(validInput);

    expect(result.ok).toBe(true);
    expect(signUp).toHaveBeenCalledWith({
      email: "ana@club.org",
      password: "ClaveSegura1",
      options: {
        data: {
          dni: "30123456",
          nombre: "Ana",
          apellido: "Pérez",
          fecha_nacimiento: "1990-05-10",
          telefono: "11 2345-6789",
        },
        emailRedirectTo: "http://localhost:3000/auth/callback",
      },
    });
  });

  it("detecta DNI duplicado cuando otra solicitud simultánea lo tomó", async () => {
    const { rpc } = mockSupabase({
      dniResults: [
        { data: true, error: null },
        { data: false, error: null },
      ],
      signUpResult: {
        data: null,
        error: { status: 500, message: "Database error saving new user" },
      },
    });

    const result = await registrarSocio(validInput);

    expect(rpc).toHaveBeenCalledTimes(2);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.fieldErrors?.dni).toBe("Ya existe una solicitud registrada con ese DNI.");
    }
  });

  it("informa correo duplicado cuando Supabase devuelve identidades vacías", async () => {
    mockSupabase({
      signUpResult: { data: { user: { identities: [] } }, error: null },
    });

    const result = await registrarSocio(validInput);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.fieldErrors?.email).toBe("Ya existe una cuenta con ese correo electrónico.");
    }
  });
});
