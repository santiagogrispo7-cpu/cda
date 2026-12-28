import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

type AlertVariant = "error" | "info" | "success";

export type AlertProps = ComponentProps<"div"> & {
  variant?: AlertVariant;
  title?: string;
};

const variantClasses: Record<AlertVariant, string> = {
  error: "border-brand-600/25 bg-brand-50 text-brand-800",
  info: "border-line bg-surface text-ink shadow-[0_1px_2px_rgb(32_35_42_/_0.03)]",
  success: "border-emerald-600/25 bg-emerald-50 text-emerald-800",
};

const iconColorClasses: Record<AlertVariant, string> = {
  error: "text-brand-600",
  info: "text-muted",
  success: "text-emerald-600",
};

function AlertIcon({ variant }: { variant: AlertVariant }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      className={cn("mt-0.5 size-4 shrink-0", iconColorClasses[variant])}
      fill="none"
    >
      {variant === "success" ? (
        <>
          <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.5" />
          <path
            d="m5.25 8.25 1.75 1.75 3.75-4"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : variant === "info" ? (
        <>
          <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.5" />
          <path
            d="M8 7.25v4M8 4.75v.5"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </>
      ) : (
        <>
          <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.5" />
          <path
            d="M8 4.75v3.5M8 10.75v.5"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </>
      )}
    </svg>
  );
}

export function Alert({
  variant = "info",
  title,
  className,
  children,
  role,
  ...props
}: AlertProps) {
  return (
    <div
      role={role ?? (variant === "error" ? "alert" : "status")}
      className={cn(
        "flex items-start gap-3 rounded-xl border px-4 py-3.5 text-sm leading-6",
        variantClasses[variant],
        className,
      )}
      {...props}
    >
      <AlertIcon variant={variant} />
      <div className="min-w-0 flex-1">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div className={cn("break-words", title && "mt-0.5")}>{children}</div> : null}
      </div>
    </div>
  );
}
