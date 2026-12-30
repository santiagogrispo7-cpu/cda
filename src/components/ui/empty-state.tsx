import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export type EmptyStateProps = {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
  compact?: boolean;
};

/** Estado vacío accesible y consistente para listados y secciones sin datos. */
export function EmptyState({
  title,
  description,
  action,
  className,
  compact = false,
}: EmptyStateProps) {
  return (
    <div
      role="status"
      className={cn(
        "flex w-full flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-line bg-surface px-5 text-center",
        compact ? "py-6" : "py-10 sm:py-12",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="flex size-10 items-center justify-center rounded-full bg-brand-50 text-brand-600"
      >
        <svg viewBox="0 0 20 20" className="size-5" fill="none">
          <path
            d="M4.5 6.5h11M4.5 10h11M4.5 13.5h7"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
      </span>
      <p className="font-display text-base font-semibold text-ink sm:text-lg">{title}</p>
      {description ? (
        <p className="max-w-md text-sm leading-6 text-muted">{description}</p>
      ) : null}
      {action ? <div className="pt-1">{action}</div> : null}
    </div>
  );
}
