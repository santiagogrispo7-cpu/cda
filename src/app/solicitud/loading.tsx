import { PersonalLoading } from "@/components/layout/personal-loading";

export default function SolicitudLoading() {
  return (
    <PersonalLoading
      etiqueta="Cargando solicitud de membresía"
      seccionActiva="solicitud"
      permitirSolicitud
      variante="contenido"
    />
  );
}
