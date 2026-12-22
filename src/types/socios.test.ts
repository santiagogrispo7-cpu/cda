import { describe, expect, it } from "vitest";
import { estadoSolicitudSchema, socioEventoSchema, tipoEventoSocioSchema } from "./socios";

describe("tipos de socios", () => {
  it("acepta los cuatro estados de solicitud, incluido expirada", () => {
    for (const estado of ["pendiente", "aprobada", "rechazada", "expirada"]) {
      expect(estadoSolicitudSchema.safeParse(estado).success).toBe(true);
    }
  });

  it("rechaza estados de solicitud desconocidos", () => {
    expect(estadoSolicitudSchema.safeParse("cancelada").success).toBe(false);
  });

  it("acepta todos los tipos de evento de auditoría", () => {
    const tipos = [
      "creada",
      "correo_confirmado",
      "expirada",
      "aprobada",
      "rechazada",
      "reabierta_usuario",
      "reabierta_admin",
    ];

    for (const tipo of tipos) {
      expect(tipoEventoSocioSchema.safeParse(tipo).success).toBe(true);
    }
  });

  it("valida un evento de reapertura administrativa", () => {
    const parsed = socioEventoSchema.safeParse({
      id: "12",
      socio_id: "socio-1",
      tipo_evento: "reabierta_admin",
      estado_anterior: "rechazada",
      estado_nuevo: "pendiente",
      actor_user_id: "admin-1",
      actor_tipo: "admin",
      motivo: "Documentación verificada",
      creado_en: "2026-12-22T12:00:00.000Z",
    });

    expect(parsed.success).toBe(true);
  });

  it("rechaza un motivo de evento mayor a 300 caracteres", () => {
    const parsed = socioEventoSchema.safeParse({
      id: 1,
      socio_id: "socio-1",
      tipo_evento: "rechazada",
      estado_anterior: "pendiente",
      estado_nuevo: "rechazada",
      actor_user_id: "admin-1",
      actor_tipo: "admin",
      motivo: "x".repeat(301),
      creado_en: "2026-12-22T12:00:00.000Z",
    });

    expect(parsed.success).toBe(false);
  });
});
