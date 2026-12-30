import { Alert } from "@/components/ui/alert";
import { ButtonLink } from "@/components/ui/button-link";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PersonalShell } from "./personal-shell";

/** Estado de error seguro y consistente para las páginas del espacio personal. */
export function CuentaNoDisponible() {
  return (
    <PersonalShell>
      <Card>
        <CardHeader>
          <CardTitle>No pudimos cargar tu cuenta</CardTitle>
          <CardDescription>
            Ocurrió un problema al consultar tus datos. Tu sesión sigue activa.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Alert variant="error">
            Intentá recargar la página en unos minutos. Si el problema continúa, cerrá sesión
            y volvé a ingresar.
          </Alert>
          <ButtonLink href="/inicio" variant="secondary">
            Recargar
          </ButtonLink>
        </CardContent>
      </Card>
    </PersonalShell>
  );
}
