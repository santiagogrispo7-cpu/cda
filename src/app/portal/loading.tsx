import { PersonalLoading } from "@/components/layout/personal-loading";

export default function PortalLoading() {
  return (
    <PersonalLoading
      etiqueta="Cargando portal de socios"
      seccionActiva="portal"
      permitirPortal
      variante="contenido"
    />
  );
}
