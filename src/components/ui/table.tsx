import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export type TableContainerProps = ComponentProps<"div"> & {
  /** Variante para tablas dentro de una tarjeta (sin sombra exterior). */
  inset?: boolean;
};

export function TableContainer({ inset = false, className, ...props }: TableContainerProps) {
  return (
    <div
      className={cn(
        "relative w-full max-w-full overflow-x-auto",
        inset
          ? "rounded-xl border border-line"
          : "rounded-2xl border border-line bg-surface shadow-card",
        className,
      )}
      {...props}
    />
  );
}

export function Table({ className, ...props }: ComponentProps<"table">) {
  return (
    <table
      className={cn("w-full border-collapse text-left text-sm", className)}
      {...props}
    />
  );
}

export function TableHeader({ className, ...props }: ComponentProps<"thead">) {
  return (
    <thead
      className={cn(
        "border-b border-line bg-background/70 text-xs tracking-wide text-muted uppercase",
        className,
      )}
      {...props}
    />
  );
}

export function TableBody({ className, ...props }: ComponentProps<"tbody">) {
  return <tbody className={cn("divide-y divide-line", className)} {...props} />;
}

export type TableRowProps = ComponentProps<"tr"> & {
  align?: "middle" | "top";
};

export function TableRow({ align = "middle", className, ...props }: TableRowProps) {
  return (
    <tr
      className={cn(
        "transition-colors hover:bg-background/60",
        align === "top" ? "[&>td]:align-top" : "[&>td]:align-middle",
        className,
      )}
      {...props}
    />
  );
}

export function TableHeadCell({ className, ...props }: ComponentProps<"th">) {
  return (
    <th
      scope="col"
      className={cn("px-3 py-3 font-semibold whitespace-nowrap lg:px-5", className)}
      {...props}
    />
  );
}

export function TableCell({ className, ...props }: ComponentProps<"td">) {
  return <td className={cn("px-3 py-3.5 text-ink lg:px-5", className)} {...props} />;
}
