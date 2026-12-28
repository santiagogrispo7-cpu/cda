import { AdminSimpleHeader } from "@/components/layout/admin-simple-header";
import { Alert } from "@/components/ui/alert";
import { TextLink } from "@/components/ui/text-link";

export default function PagoNoEncontrado() {
  return (
    <div className="min-h-dvh bg-background">
      <AdminSimpleHeader
        marcaHref="/admin/socios"
        accion={
          <TextLink href="/admin/socios/pagos" className="inline-flex min-h-11 items-center">
            Volver a pagos
          </TextLink>
        }
      />

      <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        <Alert variant="info" title="Pago no encontrado">
          No existe un pago con el identificador solicitado o ya no está disponible.{" "}
          <TextLink href="/admin/socios/pagos">Ir al historial de pagos</TextLink>
        </Alert>
      </main>
    </div>
  );
}
