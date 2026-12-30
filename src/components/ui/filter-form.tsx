import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export type FilterFormProps = ComponentProps<"form">;

/** Contenedor uniforme para formularios de búsqueda y filtros. */
export function FilterForm({ className, ...props }: FilterFormProps) {
  return (
    <form
      className={cn(
        "rounded-2xl border border-line bg-surface p-4 shadow-card-sm sm:p-5",
        className,
      )}
      {...props}
    />
  );
}
