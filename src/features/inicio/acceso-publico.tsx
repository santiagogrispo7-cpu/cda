import { ButtonLink } from "@/components/ui/button-link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/typography";
import { EncabezadoSeccion } from "./encabezado-seccion";

/**
 * Accesos públicos de la portada institucional: invita a ingresar con una
 * cuenta existente o a crear una cuenta nueva sin exponer funciones privadas.
 */
export function AccesoPublico() {
  return (
    <section
      id="acceso-publico"
      aria-labelledby="acceso-publico-titulo"
      className="scroll-mt-24 space-y-5"
    >
      <EncabezadoSeccion
        id="acceso-publico-titulo"
        eyebrow="Tu cuenta"
        titulo="Ingresá al sitio del club"
        descripcion="Accedé con tu cuenta personal para consultar tu membresía y tu espacio personal."
      />

      <Card>
        <CardHeader>
          <CardTitle>Cuenta personal</CardTitle>
          <CardDescription>
            Si ya tenés una cuenta, ingresá. Si todavía no tenés una, podés crearla.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Text size="sm" tone="muted">
            La cuenta personal te permite enviar tu solicitud de membresía y, una vez aprobada y
            activa, acceder al espacio personal del socio.
          </Text>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <ButtonLink href="/login" size="lg" fullWidth className="sm:w-auto">
              Ingresar
            </ButtonLink>
            <ButtonLink
              href="/crear-cuenta"
              variant="secondary"
              size="lg"
              fullWidth
              className="sm:w-auto"
            >
              Crear cuenta
            </ButtonLink>
          </div>
        </CardContent>
      </Card>
    </section>
  );
}
