import { describe, expect, it } from "vitest";
import {
  PERMISOS_POR_ROL,
  ROLES,
  ROLES_PERSONAL,
  esRol,
  esRolPersonal,
  obtenerPermisos,
  obtenerRolPersonalDeAppMetadata,
  puedeGestionarContenido,
  puedeGestionarContenidoDesdeAppMetadata,
  puedeGestionarSocios,
  puedeGestionarSociosDesdeAppMetadata,
  tieneAccesoCompleto,
  validarRolPersonal,
  type Permisos,
  type Rol,
} from "./roles";

const MATRIZ_ESPERADA: Record<Rol, Permisos> = {
  admin_general: {
    accesoCompleto: true,
    gestionarSocios: true,
    gestionarContenido: true,
    accederCuentaSocio: false,
  },
  admin_socios: {
    accesoCompleto: false,
    gestionarSocios: true,
    gestionarContenido: false,
    accederCuentaSocio: false,
  },
  admin_contenido: {
    accesoCompleto: false,
    gestionarSocios: false,
    gestionarContenido: true,
    accederCuentaSocio: false,
  },
  socio: {
    accesoCompleto: false,
    gestionarSocios: false,
    gestionarContenido: false,
    accederCuentaSocio: true,
  },
};

const PERMISOS_VACIOS: Permisos = {
  accesoCompleto: false,
  gestionarSocios: false,
  gestionarContenido: false,
  accederCuentaSocio: false,
};

describe("roles y permisos", () => {
  describe("validación de roles de personal", () => {
    it("acepta los tres roles de personal", () => {
      for (const rol of ROLES_PERSONAL) {
        expect(validarRolPersonal(rol)).toBe(rol);
        expect(esRolPersonal(rol)).toBe(true);
      }
    });

    it("rechaza socio como rol de personal", () => {
      expect(validarRolPersonal("socio")).toBeNull();
      expect(esRolPersonal("socio")).toBe(false);
    });

    it("rechaza roles legados y valores inválidos", () => {
      const invalidos = [
        "admin",
        "contadora",
        "secretaria",
        "",
        "ADMIN_GENERAL",
        null,
        undefined,
        1,
        {},
        [],
      ];

      for (const valor of invalidos) {
        expect(validarRolPersonal(valor)).toBeNull();
        expect(esRolPersonal(valor)).toBe(false);
      }
    });

    it("reconoce los cuatro roles definitivos", () => {
      expect(ROLES).toEqual(["admin_general", "admin_socios", "admin_contenido", "socio"]);

      for (const rol of ROLES) {
        expect(esRol(rol)).toBe(true);
      }

      expect(esRol("admin")).toBe(false);
    });
  });

  describe("lectura de app_metadata", () => {
    it("extrae el rol personal válido desde app_metadata", () => {
      for (const rol of ROLES_PERSONAL) {
        expect(obtenerRolPersonalDeAppMetadata({ role: rol })).toBe(rol);
      }
    });

    it("falla cerrado ante app_metadata ausente, inválida o con rol legado o desconocido", () => {
      const invalidos = [
        null,
        undefined,
        {},
        { role: "socio" },
        { role: "admin" },
        { role: "contadora" },
        { role: "secretaria" },
        { role: "desconocido" },
        { role: "" },
        "admin_general",
      ];

      for (const appMetadata of invalidos) {
        expect(obtenerRolPersonalDeAppMetadata(appMetadata)).toBeNull();
      }
    });
  });

  describe("permisos desde app_metadata", () => {
    it("separa gestión de socios y contenido para los roles especializados", () => {
      expect(puedeGestionarSociosDesdeAppMetadata({ role: "admin_general" })).toBe(true);
      expect(puedeGestionarContenidoDesdeAppMetadata({ role: "admin_general" })).toBe(true);

      expect(puedeGestionarSociosDesdeAppMetadata({ role: "admin_socios" })).toBe(true);
      expect(puedeGestionarContenidoDesdeAppMetadata({ role: "admin_socios" })).toBe(false);

      expect(puedeGestionarSociosDesdeAppMetadata({ role: "admin_contenido" })).toBe(false);
      expect(puedeGestionarContenidoDesdeAppMetadata({ role: "admin_contenido" })).toBe(true);
    });

    it("deniega todos los accesos a socio y a roles legados, ausentes o desconocidos", () => {
      const invalidos = [
        null,
        undefined,
        {},
        { role: "socio" },
        { role: "admin" },
        { role: "contadora" },
        { role: "secretaria" },
        { role: "desconocido" },
      ];

      for (const appMetadata of invalidos) {
        expect(puedeGestionarSociosDesdeAppMetadata(appMetadata)).toBe(false);
        expect(puedeGestionarContenidoDesdeAppMetadata(appMetadata)).toBe(false);
      }
    });
  });

  describe("matriz de permisos", () => {
    it("expone permisos para todos los roles sin faltantes", () => {
      expect(Object.keys(PERMISOS_POR_ROL).sort()).toEqual([...ROLES].sort());
    });

    it("asigna a cada rol los permisos esperados", () => {
      for (const rol of ROLES) {
        const permisos = MATRIZ_ESPERADA[rol];

        expect(obtenerPermisos(rol)).toEqual(permisos);
        expect(tieneAccesoCompleto(rol)).toBe(permisos.accesoCompleto);
        expect(puedeGestionarSocios(rol)).toBe(permisos.gestionarSocios);
        expect(puedeGestionarContenido(rol)).toBe(permisos.gestionarContenido);
      }
    });

    it("solo admin_general tiene acceso completo", () => {
      expect(ROLES.filter((rol) => tieneAccesoCompleto(rol))).toEqual(["admin_general"]);
    });

    it("solo admin_general y admin_socios pueden gestionar socios", () => {
      expect(ROLES.filter((rol) => puedeGestionarSocios(rol))).toEqual([
        "admin_general",
        "admin_socios",
      ]);
    });

    it("solo admin_general y admin_contenido pueden gestionar contenido", () => {
      expect(ROLES.filter((rol) => puedeGestionarContenido(rol))).toEqual([
        "admin_general",
        "admin_contenido",
      ]);
    });

    it("solo el rol socio accede a la cuenta de socio", () => {
      expect(ROLES.filter((rol) => obtenerPermisos(rol).accederCuentaSocio)).toEqual(["socio"]);
    });

    it("admin_general conserva los permisos específicos de gestión", () => {
      const permisos = obtenerPermisos("admin_general");

      expect(permisos.accesoCompleto).toBe(true);
      expect(permisos.gestionarSocios).toBe(true);
      expect(permisos.gestionarContenido).toBe(true);
    });
  });

  describe("fallo cerrado", () => {
    it("no otorga permisos ante rol ausente, desconocido o legado", () => {
      const invalidos = [
        null,
        undefined,
        "admin",
        "contadora",
        "secretaria",
        "desconocido",
        "",
      ] as Array<Rol | null | undefined>;

      for (const rol of invalidos) {
        expect(obtenerPermisos(rol)).toEqual(PERMISOS_VACIOS);
        expect(tieneAccesoCompleto(rol)).toBe(false);
        expect(puedeGestionarSocios(rol)).toBe(false);
        expect(puedeGestionarContenido(rol)).toBe(false);
      }
    });

    it("socio no obtiene permisos administrativos ni acceso completo", () => {
      const rol: Rol = "socio";

      expect(tieneAccesoCompleto(rol)).toBe(false);
      expect(puedeGestionarSocios(rol)).toBe(false);
      expect(puedeGestionarContenido(rol)).toBe(false);
      expect(obtenerPermisos(rol).accederCuentaSocio).toBe(true);
    });
  });
});
