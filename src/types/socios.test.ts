import { describe, expect, it } from "vitest";
import {
  ESTADOS_MEMBRESIA,
  actorTipoMembresiaSchema,
  estadoMembresiaSchema,
  estadoSolicitudSchema,
  socioEventoSchema,
  socioMembresiaEventoSchema,
  tipoEventoSocioSchema,
} from "./socios";

describe("tipos de socios", () => {
  it("acepta los cuatro estados de solicitud, incluido expirada", () => {
    for (const estado of ["pendiente", "aprobada", "rechazada", "expirada"]) {
      expect(estadoSolicitudSchema.safeParse(estado).success).toBe(true);
    }
  });

  it("rechaza estados de solicitud desconocidos", () => {
    expect(estadoSolicitudSchema.safeParse("cancelada").success).toBe(false);
  });

  it("no acepta estados de membresía como estados de solicitud", () => {
    for (const estadoMembresia of ESTADOS_MEMBRESIA) {
      expect(estadoSolicitudSchema.safeParse(estadoMembresia).success).toBe(false);
    }
  });

  it("acepta solo los estados de membresía definidos y rechaza estados de solicitud", () => {
    expect(ESTADOS_MEMBRESIA).toEqual(["activa", "inactiva", "baja"]);

    for (const estado of ESTADOS_MEMBRESIA) {
      expect(estadoMembresiaSchema.safeParse(estado).success).toBe(true);
    }

    for (const estadoSolicitud of ["pendiente", "aprobada", "rechazada", "expirada"]) {
      expect(estadoMembresiaSchema.safeParse(estadoSolicitud).success).toBe(false);
    }

    expect(estadoMembresiaSchema.safeParse(null).success).toBe(false);
    expect(estadoMembresiaSchema.safeParse("suspendida").success).toBe(false);
  });

  it("acepta solo actores admin o sistema en eventos de membresía", () => {
    expect(actorTipoMembresiaSchema.safeParse("admin").success).toBe(true);
    expect(actorTipoMembresiaSchema.safeParse("sistema").success).toBe(true);
    expect(actorTipoMembresiaSchema.safeParse("usuario").success).toBe(false);
  });

  it("valida un evento de cambio de membresía con motivo opcional", () => {
    const parsed = socioMembresiaEventoSchema.safeParse({
      id: 1,
      estado_anterior: "activa",
      estado_nuevo: "inactiva",
      actor_user_id: "admin-1",
      actor_tipo: "admin",
      motivo: "Decisión de la comisión directiva",
      creado_en: "2026-12-22T12:00:00.000Z",
    });

    expect(parsed.success).toBe(true);
  });

  it("valida la activación inicial sin estado anterior y con actor sistema", () => {
    const parsed = socioMembresiaEventoSchema.safeParse({
      id: "5",
      estado_anterior: null,
      estado_nuevo: "activa",
      actor_user_id: null,
      actor_tipo: "sistema",
      motivo: null,
      creado_en: "2026-12-22T12:00:00.000Z",
    });

    expect(parsed.success).toBe(true);
  });

  it("rechaza eventos de membresía con estados o motivos inválidos", () => {
    const base = {
      id: 1,
      estado_anterior: "activa",
      estado_nuevo: "baja",
      actor_user_id: "admin-1",
      actor_tipo: "admin",
      motivo: "Motivo válido",
      creado_en: "2026-12-22T12:00:00.000Z",
    };

    expect(
      socioMembresiaEventoSchema.safeParse({ ...base, estado_nuevo: "aprobada" }).success,
    ).toBe(false);
    expect(
      socioMembresiaEventoSchema.safeParse({ ...base, estado_anterior: "pendiente" }).success,
    ).toBe(false);
    expect(
      socioMembresiaEventoSchema.safeParse({ ...base, motivo: "x".repeat(301) }).success,
    ).toBe(false);
    expect(
      socioMembresiaEventoSchema.safeParse({ ...base, actor_tipo: "usuario" }).success,
    ).toBe(false);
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
