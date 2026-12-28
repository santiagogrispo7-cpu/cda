import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminFinanzasShell } from "@/components/layout/admin-finanzas-shell";
import { Alert } from "@/components/ui/alert";
import { ButtonLink } from "@/components/ui/button-link";
import { AdminCuotasConfiguracion } from "@/features/cuotas/admin-cuotas-configuracion";
import { obtenerConfiguracionCuotaAdmin } from "@/features/cuotas/admin-cuotas";
import { obtenerAccesoAdministrativo } from "@/lib/auth/admin-access";
import { puedeGestionarSocios } from "@/lib/auth/roles";
import { fechaActualClubISO } from "@/lib/formatting/fecha";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Configuración de cuotas",
};

export default async function ConfiguracionCuotasPage() {
  const supabase = await createClient();
  const acceso = await obtenerAccesoAdministrativo(
    supabase,
    () => supabase.rpc("acceso_administrativo_bloqueado"),
    { permitirRol: puedeGestionarSocios },
  );

  if (!acceso.permitido) {
    redirect("/admin/login");
  }

  const resultado = await obtenerConfiguracionCuotaAdmin(supabase);
  const configuracion = resultado.ok ? resultado.configuracion : null;
  const fechaHoy = fechaActualClubISO();
  const periodoInicial = fechaHoy.slice(0, 7);

  return (
    <AdminFinanzasShell
      seccion="configuracion"
      titulo="Configuración de cuotas"
      descripcion="Importe mensual vigente y generación de cuotas por período. Solo se muestran los parámetros existentes en la base."
      acciones={
        <ButtonLink href="/admin/socios/cuotas" variant="secondary">
          Ver cuotas
        </ButtonLink>
      }
    >
      {!resultado.ok ? (
        <Alert variant="error">
          No pudimos cargar la configuración de cuotas. Intentá nuevamente en unos minutos.
        </Alert>
      ) : (
        <AdminCuotasConfiguracion
          configuracion={configuracion}
          periodoInicial={periodoInicial}
          fechaHoy={fechaHoy}
        />
      )}
    </AdminFinanzasShell>
  );
}
