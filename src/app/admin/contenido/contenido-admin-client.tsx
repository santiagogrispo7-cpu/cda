"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/cn";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

type ContenidoSection = "noticias" | "eventos" | "fiestas" | "publicidades" | "novedades";

const ETIQUETAS_SECCION: Record<ContenidoSection, string> = {
  noticias: "Noticias",
  eventos: "Eventos",
  fiestas: "Fiestas",
  publicidades: "Publicidades",
  novedades: "Novedades",
};

interface ContenidoItem {
  id: string;
  titulo: string;
  resumen: string;
  fecha: string;
}

export function ContenidoAdminClient({ section }: { section: ContenidoSection }) {
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<Array<ContenidoItem>>([]);

  useEffect(() => {
    // Simulación de carga de contenido
    // En un entorno real, esto haría una llamada RPC a Supabase
    const itemsSimulados: Array<ContenidoItem> = [
      {
        id: "1",
        titulo: "Bienvenido al sistema de gestión",
        resumen: "El sistema está operativo y listo para su uso.",
        fecha: "2024-01-15",
      },
    ];

    setItems(itemsSimulados);
    setIsLoading(false);
  }, [section]);

  if (isLoading) {
    return <p>Cargando contenido...</p>;
  }

  return (
    <section className="pt-2 pb-2">
      <div className="max-w-7xl mx-auto">
        {/* Nav horizontal solo en mobile (sobre el contenido) */}
        <nav
          aria-label="Navegación de secciones"
          className={cn(
            "hidden sm:flex items-center gap-2 border-b border-line pb-2 mb-4",
            "pb-2 mb-4"
          )}
        >
          {Object.entries(ETIQUETAS_SECCION).map(([key, etiqueta]) => (
            <Link
              key={key}
              href={`/admin/contenido?section=${key}`}
              className={cn(
                "inline-flex h-9 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                "border-b-2 border-brand-600"
              )}
            >
              {etiqueta}
            </Link>
          ))}
        </nav>

        <div className="pt-4">
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 max-w-7xl mx-auto">
            {items.map((item) => (
              <article
                key={item.id}
                className="group border rounded-lg p-5 hover:border-brand-600 transition-colors min-h-[220px] flex flex-col"
              >
                <h3 className="text-lg font-medium text-ink group-hover:text-brand-700 mb-2 flex-1">
                  {item.titulo}
                </h3>
                <p className="text-sm text-muted-foreground group-hover:text-ink mb-3 line-clamp-2 flex-1">
                  {item.resumen}
                </p>
                <p className="text-xs text-muted-foreground auto-start">{item.fecha}</p>
              </article>
            ))}

            {items.length === 0 && (
              <div className="mt-8 text-center text-muted-foreground">
                <p>
                  No hay{" "}{ETIQUETAS_SECCION[section as keyof typeof ETIQUETAS_SECCION].toLowerCase()}{" "}registradas.</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}