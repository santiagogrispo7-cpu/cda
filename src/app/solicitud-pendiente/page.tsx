import { redirect } from "next/navigation";

// Ruta histórica: el estado de la solicitud ahora se muestra en el espacio
// personal para todas las cuentas autenticadas.
export default function SolicitudPendientePage() {
  redirect("/inicio");
}
