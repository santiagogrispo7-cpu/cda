import Image from "next/image";
import type { ReactNode } from "react";
import { ClubBrand } from "./club-brand";

export type AuthShellProps = {
  children: ReactNode;
  subtitle?: string;
  footnote?: string;
};

/**
 * Estructura visual común para las pantallas de autenticación.
 * Panel institucional rojo con el escudo original + área de formulario.
 */
export function AuthShell({
  children,
  subtitle = "Gestión institucional",
  footnote = "Acceso privado",
}: AuthShellProps) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <aside className="brand-panel relative isolate flex overflow-hidden text-white lg:min-h-dvh">
        <div className="relative z-10 flex w-full items-center px-6 py-5 lg:hidden">
          <ClubBrand />
        </div>

        <div className="relative z-10 hidden w-full flex-col items-center justify-between p-12 lg:flex">
          <div aria-hidden="true" className="h-6" />

          <div className="flex flex-col items-center text-center">
            <div className="flex size-48 items-center justify-center rounded-[2rem] bg-white p-5 shadow-[0_24px_60px_-20px_rgb(0_0_0_/_0.5)] ring-1 ring-white/25">
              <Image
                src="/brand/logo-cda.png"
                alt="Escudo del Club Deportivo Alsina"
                width={558}
                height={627}
                priority
                className="h-full w-auto object-contain"
              />
            </div>
            <p className="mt-7 font-display text-2xl font-semibold tracking-tight">
              Club Deportivo Alsina
            </p>
            <p className="mt-1 text-sm text-white/70">{subtitle}</p>
          </div>

          <p className="flex items-center gap-3 text-sm text-white/70">
            <span aria-hidden="true" className="h-px w-8 bg-white/40" />
            {footnote}
          </p>
        </div>
      </aside>

      <main className="flex items-center justify-center px-5 py-10 sm:px-8 lg:py-12">
        <div className="w-full max-w-md">{children}</div>
      </main>
    </div>
  );
}
