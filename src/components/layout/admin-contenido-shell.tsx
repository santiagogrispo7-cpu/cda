import type { ReactNode } from "react";
import { ENLACES_ADMIN_CONTENIDO, type SeccionContenido } from "@/components/layout/admin-nav";
import { AdminPanelShell, type AdminPanelVolver } from "@/components/layout/admin-panel-shell";

export type AdminContenidoShellProps = {
  seccion: SeccionContenido | null;
  titulo: string;
  descripcion?: ReactNode;
  acciones?: ReactNode;
  volver?: AdminPanelVolver;
  children: ReactNode;
};

/** Panel administrativo de contenido: solo navega entre secciones de contenido. */
export function AdminContenidoShell({
  seccion,
  titulo,
  descripcion,
  acciones,
  volver,
  children,
}: AdminContenidoShellProps) {
  return (
    <AdminPanelShell
      marcaHref="/admin/contenido"
      navLabel="Secciones de contenido"
      enlaces={ENLACES_ADMIN_CONTENIDO}
      activoId={seccion}
      volver={volver}
      titulo={titulo}
      descripcion={descripcion}
      acciones={acciones}
    >
      {children}
    </AdminPanelShell>
  );
}
