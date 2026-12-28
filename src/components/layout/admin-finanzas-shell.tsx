import type { ReactNode } from "react";
import {
  ENLACES_ADMIN_SOCIOS,
  idActivoSocios,
  type SeccionSocios,
} from "@/components/layout/admin-nav";
import {
  AdminPanelShell,
  type AdminPanelVolver,
} from "@/components/layout/admin-panel-shell";

export type { SeccionSocios } from "@/components/layout/admin-nav";

export type AdminFinanzasShellProps = {
  /** Sección activa; `null` en la raíz y en la ficha de socio (sin enlace activo). */
  seccion: SeccionSocios | null;
  titulo: string;
  descripcion?: ReactNode;
  acciones?: ReactNode;
  volver?: AdminPanelVolver;
  children: ReactNode;
};

/** Panel administrativo de socios, cuotas, pagos, configuración y solicitudes. */
export function AdminFinanzasShell({
  seccion,
  titulo,
  descripcion,
  acciones,
  volver,
  children,
}: AdminFinanzasShellProps) {
  return (
    <AdminPanelShell
      marcaHref="/admin/socios"
      navLabel="Navegación de administración de socios"
      enlaces={ENLACES_ADMIN_SOCIOS}
      activoId={idActivoSocios(seccion)}
      navCentradaCompacta
      cerrarSesionEnBordeDerecho
      volver={volver}
      titulo={titulo}
      descripcion={descripcion}
      acciones={acciones}
    >
      {children}
    </AdminPanelShell>
  );
}
