"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ETIQUETAS_ESTADO_CUOTA } from "@/features/cuotas/admin-cuotas";
import { formatearFecha } from "@/lib/formatting/fecha";
import { formatearMoneda } from "@/lib/formatting/moneda";
import { formatearPeriodo } from "@/lib/formatting/periodo";
import { formatearCentavosAImporteDecimal } from "@/lib/validation/montos";
import type { CuotaSaldo } from "@/types/cuotas";
import {
  CONFIRMACION_APLICACION_OBLIGATORIA,
  evaluarResumenPagoFormulario,
  validarAplicacionPagoExistente,
  type ErrorAplicacion,
} from "./formulario-pago";
import { aplicarPagoAction } from "./pagos-actions";

type Feedback = { ok: boolean; message: string };

export type AdminPagoAplicarProps = {
  pagoId: string;
  saldoDisponible: string;
  cuotasDisponibles: readonly CuotaSaldo[];
};

export function AdminPagoAplicar({
  pagoId,
  saldoDisponible,
  cuotasDisponibles,
}: AdminPagoAplicarProps) {
  const router = useRouter();
  const checkboxRef = useRef<HTMLInputElement>(null);
  const submittingRef = useRef(false);

  const cuotasPorId = useMemo(
    () => new Map(cuotasDisponibles.map((cuota) => [cuota.id, cuota])),
    [cuotasDisponibles],
  );

  const [importesAplicados, setImportesAplicados] = useState<Record<string, string>>({});
  const [confirmado, setConfirmado] = useState(false);
  const [erroresAplicaciones, setErroresAplicaciones] = useState<ErrorAplicacion[]>([]);
  const [errorAplicaciones, setErrorAplicaciones] = useState<string | undefined>();
  const [errorConfirmacion, setErrorConfirmacion] = useState<string | undefined>();
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const aplicaciones = cuotasDisponibles.map((cuota) => ({
    cuotaId: cuota.id,
    importe: importesAplicados[cuota.id] ?? "",
  }));
  const resumen = evaluarResumenPagoFormulario(saldoDisponible, aplicaciones, cuotasPorId);

  useEffect(() => {
    if (errorConfirmacion && !isSubmitting) checkboxRef.current?.focus();
  }, [errorConfirmacion, isSubmitting]);

  if (cuotasDisponibles.length === 0) {
    return (
      <Alert variant="info">
        El socio no tiene cuotas con saldo pendiente disponibles para aplicar este pago.
      </Alert>
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingRef.current) return;

    setFeedback(null);
    setErrorAplicaciones(undefined);
    setErrorConfirmacion(undefined);

    const validacion = validarAplicacionPagoExistente({
      pagoId,
      saldoDisponible,
      aplicaciones,
      cuotasPorId,
    });

    if (!validacion.ok) {
      setErroresAplicaciones(validacion.erroresAplicaciones);
      if (validacion.erroresAplicaciones.length === 0) {
        setErrorAplicaciones(validacion.mensaje);
      }
      return;
    }

    if (!confirmado) {
      setErrorConfirmacion(CONFIRMACION_APLICACION_OBLIGATORIA);
      return;
    }

    setErroresAplicaciones([]);
    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      const formData = new FormData();
      formData.set("pagoId", pagoId);
      formData.set("aplicaciones", JSON.stringify(validacion.aplicaciones));
      formData.set("confirmado", "true");

      const result = await aplicarPagoAction(null, formData);
      if (result?.ok) {
        setImportesAplicados({});
        setConfirmado(false);
        setFeedback({ ok: true, message: result.message });
        router.refresh();
        return;
      }

      if (result) {
        setErrorAplicaciones(result.fieldErrors?.aplicaciones);
        setErrorConfirmacion(result.fieldErrors?.confirmado);
        setFeedback({ ok: false, message: result.message });
      }
    } catch {
      setFeedback({
        ok: false,
        message: "No pudimos aplicar el pago. Intentá nuevamente en unos minutos.",
      });
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <form
      noValidate
      onSubmit={handleSubmit}
      className="space-y-5"
      aria-busy={isSubmitting}
    >
      {feedback?.ok ? <Alert variant="success">{feedback.message}</Alert> : null}
      {feedback && !feedback.ok ? <Alert variant="error">{feedback.message}</Alert> : null}

      <ul className="space-y-3">
        {cuotasDisponibles.map((cuota) => {
          const errorCuota = erroresAplicaciones.find(
            (error) => error.cuotaId === cuota.id,
          )?.mensaje;
          const inputId = `aplicar-pago-cuota-${cuota.id}`;
          return (
            <li key={cuota.id} className="rounded-xl border border-line bg-background/60 p-4">
              <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_15rem] md:items-end md:gap-4">
                <div className="min-w-0 space-y-1 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-ink">
                      Cuota {formatearPeriodo(cuota.periodo)}
                    </p>
                    <Badge
                      variant={
                        cuota.estado === "vencida"
                          ? "danger"
                          : "neutral"
                      }
                      dot
                    >
                      {ETIQUETAS_ESTADO_CUOTA[cuota.estado]}
                    </Badge>
                  </div>
                  <p className="text-muted">
                    Vence {formatearFecha(cuota.fecha_vencimiento)} · Gracia hasta{" "}
                    {formatearFecha(cuota.fecha_gracia_hasta)}
                  </p>
                  <p className="text-ink">
                    Importe {formatearMoneda(cuota.importe)} · Pagado{" "}
                    {formatearMoneda(cuota.pagado)} · Saldo{" "}
                    <span className="font-semibold">{formatearMoneda(cuota.saldo)}</span>
                  </p>
                </div>

                <Field
                  id={inputId}
                  label={`Importe a aplicar a la cuota ${formatearPeriodo(cuota.periodo)}`}
                  error={errorCuota}
                >
                  <Input
                    id={inputId}
                    name={`importe-cuota-${cuota.id}`}
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder={`Hasta ${formatearMoneda(cuota.saldo)}`}
                    value={importesAplicados[cuota.id] ?? ""}
                    onChange={(event) => {
                      const valor = event.target.value;
                      setImportesAplicados((previos) => ({
                        ...previos,
                        [cuota.id]: valor,
                      }));
                      setErroresAplicaciones((previos) =>
                        previos.filter((error) => error.cuotaId !== cuota.id),
                      );
                      if (errorAplicaciones) setErrorAplicaciones(undefined);
                      if (feedback && !feedback.ok) setFeedback(null);
                    }}
                    disabled={isSubmitting}
                    aria-invalid={errorCuota ? true : undefined}
                    aria-describedby={errorCuota ? `${inputId}-error` : undefined}
                  />
                </Field>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="space-y-3 rounded-xl border border-line bg-background/60 p-4 sm:p-5">
        <h3 className="text-sm font-semibold text-ink">Resumen de la aplicación</h3>
        <dl className="grid gap-3 text-sm sm:grid-cols-3">
          <div className="min-w-0">
            <dt className="text-muted">Saldo disponible del pago</dt>
            <dd className="mt-0.5 font-medium text-ink">{formatearMoneda(saldoDisponible)}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-muted">Total a aplicar</dt>
            <dd className="mt-0.5 font-medium text-ink">
              {formatearMoneda(formatearCentavosAImporteDecimal(resumen.aplicadoCentavos))}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-muted">Saldo restante del pago</dt>
            <dd className="mt-0.5 font-medium text-ink">
              {resumen.excedeImporte
                ? "—"
                : formatearMoneda(
                    formatearCentavosAImporteDecimal(resumen.remanenteCentavos),
                  )}
            </dd>
          </div>
        </dl>

        {errorAplicaciones ? <Alert variant="error">{errorAplicaciones}</Alert> : null}
        {!errorAplicaciones && resumen.excedeImporte ? (
          <Alert variant="error">
            Las aplicaciones superan el saldo disponible del pago.
          </Alert>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="confirmar-aplicacion-pago"
          className="flex min-h-11 cursor-pointer items-start gap-2.5 py-2.5 text-sm leading-5 text-ink"
        >
          <Checkbox
            ref={checkboxRef}
            id="confirmar-aplicacion-pago"
            name="confirmado"
            checked={confirmado}
            onChange={(event) => {
              setConfirmado(event.target.checked);
              if (errorConfirmacion) setErrorConfirmacion(undefined);
              if (feedback && !feedback.ok) setFeedback(null);
            }}
            disabled={isSubmitting}
            aria-invalid={errorConfirmacion ? true : undefined}
            aria-describedby={
              errorConfirmacion ? "confirmar-aplicacion-pago-error" : undefined
            }
          />
          <span>Confirmo que quiero aplicar el saldo de este pago a las cuotas indicadas.</span>
        </label>
        {errorConfirmacion ? (
          <p
            id="confirmar-aplicacion-pago-error"
            role="alert"
            className="text-sm font-medium text-brand-700"
          >
            {errorConfirmacion}
          </p>
        ) : null}
      </div>

      <Button type="submit" disabled={isSubmitting}>
        {isSubmitting ? "Aplicando pago..." : "Aplicar pago a cuotas"}
      </Button>
    </form>
  );
}
