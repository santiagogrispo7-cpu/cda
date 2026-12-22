import { cn } from "@/lib/cn";

const steps = [
  { number: 1, title: "Identificación personal" },
  { number: 2, title: "Creación de cuenta" },
] as const;

export function RegistrationStepIndicator({ current }: { current: 1 | 2 }) {
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-ink">
        Paso {current} de {steps.length}
      </p>
      <ol className="flex items-center gap-2" aria-label="Pasos del registro">
        {steps.map((step, index) => {
          const isCurrent = step.number === current;
          const isCompleted = step.number < current;

          return (
            <li
              key={step.number}
              className="flex flex-1 items-center gap-2"
              aria-current={isCurrent ? "step" : undefined}
            >
              <span
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold",
                  isCurrent && "border-brand-600 bg-brand-600 text-white",
                  isCompleted && "border-brand-600 bg-brand-50 text-brand-700",
                  !isCurrent && !isCompleted && "border-line bg-white text-muted",
                )}
              >
                {step.number}
              </span>
              <span
                className={cn(
                  "min-w-0 truncate text-xs font-medium sm:text-sm",
                  isCurrent ? "text-ink" : "text-muted",
                )}
              >
                {step.title}
              </span>
              {index < steps.length - 1 ? (
                <span aria-hidden="true" className="hidden h-px flex-1 bg-line sm:block" />
              ) : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
