import { describe, expect, it, vi } from "vitest";
import SolicitudPendientePage from "./page";

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));

describe("SolicitudPendientePage", () => {
  it("redirige siempre al espacio personal", () => {
    expect(() => SolicitudPendientePage()).toThrow("REDIRECT:/inicio");
  });
});
