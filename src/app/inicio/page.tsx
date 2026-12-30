import type { Metadata } from "next";
import { CuentaNoDisponible } from "@/components/layout/cuenta-no-disponible";
import { PersonalShell } from "@/components/layout/personal-shell";
import { Alert } from "@/components/ui/alert";
import { AccesoPersonal } from "@/features/inicio/acceso-personal";
import { AccesoPublico } from "@/features/inicio/acceso-publico";
import {
  CONTENIDO_PUBLICO_VACIO,
  obtenerContenidoPublico,
} from "@/features/inicio/contenido-publico";
import { HeroInstitucional } from "@/features/inicio/hero-institucional";
import { SeccionSponsors } from "@/features/inicio/seccion-sponsors";
import {
  SeccionEventos,
  SeccionFiestas,
  SeccionNoticias,
  SeccionNovedades,
  SeccionPublicidades,
} from "@/features/inicio/secciones-institucionales";
import { getCuentaActual } from "@/lib/auth/socio-actual";

export const metadata: Metadata = {
  title: "Inicio",
};

export default async function InicioPage() {
  const cuenta = await getCuentaActual();

  if (cuenta.estado === "error") {
    return <CuentaNoDisponible />;
  }

  const cuentaAutenticada =
    cuenta.estado === "personal" || cuenta.estado === "con_socio" ? cuenta : null;
  const esAnonima = cuentaAutenticada === null;
  const esCuentaPersonal = cuentaAutenticada?.estado === "personal";
  const esMembresiaActiva =
    cuentaAutenticada?.estado === "con_socio" &&
    cuentaAutenticada.socio.estado === "aprobada" &&
    cuentaAutenticada.socio.membresia_estado === "activa";

  const resultadoContenido = await obtenerContenidoPublico();
  const contenido = resultadoContenido.ok ? resultadoContenido.contenido : CONTENIDO_PUBLICO_VACIO;

  return (
    <PersonalShell
      autenticado={!esAnonima}
      seccionActiva="inicio"
      permitirSolicitud={esCuentaPersonal}
      permitirPortal={esMembresiaActiva}
    >
      <div className="space-y-10 sm:space-y-12 lg:space-y-16">
        <HeroInstitucional autenticado={!esAnonima} />

        {cuentaAutenticada ? <AccesoPersonal cuenta={cuentaAutenticada} /> : <AccesoPublico />}

        <SeccionSponsors />

        {resultadoContenido.ok ? (
          <>
            <SeccionNoticias noticias={contenido.noticias} />

            <SeccionEventos eventos={contenido.eventos} />

            <SeccionFiestas fiestas={contenido.fiestas} />

            <div className="grid gap-10 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-8">
              <SeccionNovedades novedades={contenido.novedades} />
              <SeccionPublicidades publicidades={contenido.publicidades} />
            </div>
          </>
        ) : (
          <Alert variant="error" title="No pudimos cargar las publicaciones">
            El contenido institucional no está disponible en este momento. Intentá recargar la
            página en unos minutos.
          </Alert>
        )}
      </div>
    </PersonalShell>
  );
}
