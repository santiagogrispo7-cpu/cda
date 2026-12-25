import Link from "next/link";
import { ClubBrand } from "@/components/layout/club-brand";
import { Alert } from "@/components/ui/alert";
import { TextLink } from "@/components/ui/text-link";

export default function CuotaNoEncontrada() {
  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-5 py-4 sm:px-8">
          <ClubBrand tone="default" />
          <Link
            href="/admin/socios/cuotas"
            className="text-sm font-medium text-brand-700 underline-offset-4 hover:underline"
          >
            Volver a cuotas
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-5 py-10 sm:px-8">
        <Alert variant="info" title="Cuota no encontrada">
          No existe una cuota con el identificador solicitado o ya no está disponible.{" "}
          <TextLink href="/admin/socios/cuotas">Ir al listado de cuotas</TextLink>
        </Alert>
      </main>
    </div>
  );
}
