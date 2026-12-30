import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminFinanzasShell } from "@/components/layout/admin-finanzas-shell";
import { Text } from "@/components/ui/typography";
import { obtenerAccesoAdministrativo } from "@/lib/auth/admin-access";
import { puedeGestionarSocios } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Solicitudes",
};

export default async function SolicitudesPage() {
  const supabase = await createClient();
  const acceso = await obtenerAccesoAdministrativo(
    supabase,
    () => supabase.rpc("acceso_administrativo_bloqueado"),
    { permitirRol: puedeGestionarSocios },
  );

  if (!acceso.permitido) {
    redirect("/admin/login");
  }

  return (
    <AdminFinanzasShell
      seccion="solicitudes"
      titulo="Solicitudes"
      descripcion="Ver y gestionar solicitudes de membresía y administraciones."
    >
      <Text className="mx-auto max-w-2xl py-12 text-center" tone="muted">
        Página de solicitudes pendientes por procesar.
      </Text>
    </AdminFinanzasShell>
  );
}
