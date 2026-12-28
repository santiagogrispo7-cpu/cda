import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export type FieldProps = {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
};

/**
 * Campo de formulario accesible: etiqueta asociada y mensajes de ayuda/error.
 * El control hijo debe recibir `id` y, si corresponde, `aria-describedby`.
 */
export function Field({ id, label, error, hint, action, className, children }: FieldProps) {
  const hintId = hint && !error ? `${id}-hint` : undefined;

  return (
    <div className={cn("min-w-0 space-y-1.5", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="block text-sm leading-snug font-medium text-ink">
          {label}
        </label>
        {action}
      </div>
      {children}
      {hintId ? (
        <p id={hintId} className="text-xs leading-5 text-muted sm:text-sm">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p
          id={`${id}-error`}
          role="alert"
          className="flex items-start gap-1.5 text-sm font-medium text-brand-700"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            className="mt-0.5 size-4 shrink-0"
            fill="none"
          >
            <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.5" />
            <path
              d="M8 4.75v3.5M8 10.75v.5"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
          <span className="min-w-0">{error}</span>
        </p>
      ) : null}
    </div>
  );
}
