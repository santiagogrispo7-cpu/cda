"use client";

import { cn } from "@/lib/cn";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

/** Enlaces de navegación unificados para el admin de socios */
const ENLACES_ADMIN_SOCIOS = [
  { href: "/admin/socios/cuotas", label: "Cuotas y pagos", id: "cuotas" },
  { href: "/admin/socios/configuracion", label: "Configuración", id: "configuracion" },
  { href: "/admin/solicitudes", label: "Ver solicitudes", id: "solicitudes" },
];

/**
 * Componente Cliente: Determina qué enlace está activo basándose en la ruta actual.
 * usePathname es seguro para SSR porque solo se ejecuta en el navegador.
 */
export function AdminSociosNavCliente() {
  const pathname = usePathname();
  const [search] = useSearchParams();

  // Calculamos el enlace activo basándonos en la pathname actual
  // /admin/socios/cuotas -> cuotas está activo
  // /admin/socios/configuracion -> configuracion está activo
  // /admin/solicitudes -> solicitudes está activo
  // /admin/socios (raíz) -> ninguno activo específico (mostraríamos el primero o ninguno)

  const [activo, setActivo] = useState<"cuotas" | "configuracion" | "solicitudes" | null>(null);

  useEffect(() => {
    if (pathname === "/admin/socios/cuotas") {
      setActivo("cuotas");
    } else if (pathname === "/admin/socios/configuracion") {
      setActivo("configuracion");
    } else if (pathname === "/admin/solicitudes") {
      setActivo("solicitudes");
    } else if (pathname === "/admin/socios") {
      // En la raíz, no destacamos ninguno específico (o podríamos destacar el primero)
      setActivo(null);
    }
    // También manejar sub-rutas: /admin/socios/cuotas/[id], etc.
    if (pathname.startsWith("/admin/socios/cuotas/")) {
      setActivo("cuotas");
    }
    if (pathname.startsWith("/admin/socios/configuracion/")) {
      setActivo("configuracion");
    }
    if (pathname.startsWith("/admin/solicitudes/")) {
      setActivo("solicitudes");
    }
  }, [pathname]);

  return (
    <nav
      aria-label="Navegación principal del administrador de socios"
      className="border-b border-line bg-surface/50 backdrop-blur-sm sticky top-0 z-20 w-full max-w-5xl mx-auto"
    >
      <div className="mx-auto max-w-7xl px-2 sm:px-6 lg:px-8">
        <div className="flex items-center gap-2">
          <span className="hidden text-sm text-muted sm:inline-block">
            Administración de socios
          </span>

          <div className="flex items-center gap-2">
            {ENLACES_ADMIN_SOCIOS.map((enlace) => {
              const esActivo = activo === enlace.id;

              return (
                <Link
                  key={enlace.id}
                  href={enlace.href}
                  className={cn(
                    "inline-flex h-10 items-center rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                    // Estilo para el enlace activo
                    esActivo
                      ? "bg-brand-600 text-white"
                      : "text-ink hover:bg-brand-100/50",
                  )}
                  aria-current={esActivo ? "page" : undefined}
                >
                  {enlace.label}
                </Link>
              );
            })}
          </div>
        </div>
      </div>
    </nav>
  );
}