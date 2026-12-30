import { PersonalLoading } from "@/components/layout/personal-loading";

export default function PerfilLoading() {
  return (
    <PersonalLoading
      etiqueta="Cargando tu perfil"
      seccionActiva="perfil"
      permitirPortal
      variante="contenido"
    />
  );
}
