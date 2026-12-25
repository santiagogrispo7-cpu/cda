import Link from "next/link";
import { ClubBrand } from "@/components/layout/club-brand";
import { Alert } from "@/components/ui/alert";
import { TextLink } from "@/components/ui/text-link";

export default function PagoNoEncontrado() {
  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-5 py-4 sm:px-8">
          <ClubBrand tone="default" />
          <Link
            href="/admin/socios/pagos"
            className="text-sm font-medium text-brand-700 underline-offset-4 hover:underline"
          >
            Volver a pagos
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-5 py-10 sm:px-8">
        <Alert variant="info" title="Pago no encontrado">
          No existe un pago con el identificador solicitado o ya no está disponible.{" "}
          <TextLink href="/admin/socios/pagos">Ir al historial de pagos</TextLink>
        </Alert>
      </main>
    </div>
  );
}
