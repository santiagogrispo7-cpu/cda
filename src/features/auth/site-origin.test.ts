import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getSiteOrigin } from "./site-origin";

const headersMock = vi.hoisted(() => vi.fn());

vi.mock("next/headers", () => ({
  headers: headersMock,
}));

describe("getSiteOrigin", () => {
  beforeEach(() => {
    headersMock.mockReset();
    headersMock.mockResolvedValue(new Headers());
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("prioriza NEXT_PUBLIC_SITE_URL válida y normaliza a su origen", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", " https://club.example.org/portal?x=1 ");

    await expect(getSiteOrigin()).resolves.toBe("https://club.example.org");
    expect(headersMock).not.toHaveBeenCalled();
  });

  it.each([
    "ftp://club.example.org",
    "javascript:alert(1)",
    "https://user:pass@club.example.org",
    "no-es-una-url",
  ])("ignora NEXT_PUBLIC_SITE_URL inválida %j y usa los headers", async (value) => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", value);
    headersMock.mockResolvedValue(new Headers({ origin: "http://localhost:3000" }));

    await expect(getSiteOrigin()).resolves.toBe("http://localhost:3000");
  });

  it("usa el header origin cuando es http o https", async () => {
    headersMock.mockResolvedValue(
      new Headers({
        origin: "https://club.example.org/app",
        host: "internal:3000",
      }),
    );

    await expect(getSiteOrigin()).resolves.toBe("https://club.example.org");
  });

  it("usa host reenviado con protocolo https", async () => {
    headersMock.mockResolvedValue(
      new Headers({
        "x-forwarded-host": "club.example.org",
        "x-forwarded-proto": "https, http",
        host: "internal:3000",
      }),
    );

    await expect(getSiteOrigin()).resolves.toBe("https://club.example.org");
  });

  it("usa http por defecto si el protocolo reenviado no es https", async () => {
    headersMock.mockResolvedValue(
      new Headers({
        "x-forwarded-host": "club.example.org:3000",
        "x-forwarded-proto": "http",
      }),
    );

    await expect(getSiteOrigin()).resolves.toBe("http://club.example.org:3000");
  });

  it("usa el header host cuando no hay origin ni host reenviado", async () => {
    headersMock.mockResolvedValue(new Headers({ host: "localhost:3000" }));

    await expect(getSiteOrigin()).resolves.toBe("http://localhost:3000");
  });

  it("devuelve undefined si no hay origen configurado ni headers utilizables", async () => {
    headersMock.mockResolvedValue(new Headers({ origin: "null" }));

    await expect(getSiteOrigin()).resolves.toBeUndefined();
  });
});
