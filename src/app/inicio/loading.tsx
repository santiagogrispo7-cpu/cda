import { PersonalLoading } from "@/components/layout/personal-loading";

export default function InicioLoading() {
  return (
    <PersonalLoading
      etiqueta="Cargando el inicio del club"
      variante="portada"
      autenticado={false}
    />
  );
}
