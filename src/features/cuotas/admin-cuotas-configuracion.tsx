"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/typography";
import { fechaActualClubISO, formatearFecha } from "@/lib/formatting/fecha";
import { formatearMoneda } from "@/lib/formatting/moneda";
import { formatearPeriodo } from "@/lib/formatting/periodo";
import { extractFieldErrors } from "@/lib/validation/field-errors";
import type { GeneracionCuotas } from "@/types/cuotas";
import type { ConfiguracionCuotaAdmin } from "./admin-cuotas";
import {
  configurarImporteCuotaAction,
  generarCuotasMensualesAction,
} from "./cuotas-actions";
import {
  configurarImporteCuotaSchema,
  generarCuotasMensualesSchema,
} from "./cuotas-schema";

type Feedback = { ok: boolean; message: string };

export type AdminCuotasConfiguracionProps = {
  configuracion: ConfiguracionCuotaAdmin | null;
  periodoInicial: string;
  fechaHoy?: string;
};

export function AdminCuotasConfiguracion({
  configuracion,
  periodoInicial,
  fechaHoy,
}: AdminCuotasConfiguracionProps) {
  const router = useRouter();
  const importeRef = useRef<HTMLInputElement>(null);
  const periodoRef = useRef<HTMLInputElement>(null);

  const [importe, setImporte] = useState(configuracion?.importeMensual ?? "");
  const [errorImporte, setErrorImporte] = useState<string | undefined>();
  const [feedbackImporte, setFeedbackImporte] = useState<Feedback | null>(null);
  const [enviandoImporte, setEnviandoImporte] = useState(false);

  const [periodo, setPeriodo] = useState(periodoInicial);
  const [errorPeriodo, setErrorPeriodo] = useState<string | undefined>();
  const [feedbackPeriodo, setFeedbackPeriodo] = useState<Feedback | null>(null);
  const [generacion, setGeneracion] = useState<GeneracionCuotas | null>(null);
  const [enviandoPeriodo, setEnviandoPeriodo] = useState(false);

  const fechaReferencia = fechaHoy ?? fechaActualClubISO();

  useEffect(() => {
    if (errorImporte && !enviandoImporte) importeRef.current?.focus();
  }, [errorImporte, enviandoImporte]);

  useEffect(() => {
    if (errorPeriodo && !enviandoPeriodo) periodoRef.current?.focus();
  }, [errorPeriodo, enviandoPeriodo]);

  async function handleConfigurar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (enviandoImporte) return;

    setFeedbackImporte(null);
    const parsed = configurarImporteCuotaSchema.safeParse({ importe });
    if (!parsed.success) {
      const fieldErrors = extractFieldErrors<"importe">(parsed.error);
      setErrorImporte(fieldErrors.importe);
      return;
    }

    setErrorImporte(undefined);
    setEnviandoImporte(true);
    try {
      const formData = new FormData();
      // El servicio espera el texto original; se envía tal como lo escribió la persona.
      formData.set("importe", importe);

      const result = await configurarImporteCuotaAction(null, formData);
      if (result?.ok) {
        setFeedbackImporte({ ok: true, message: result.message });
        setImporte(result.configuracion.importe_mensual);
        router.refresh();
        return;
      }

      if (result) {
        setErrorImporte(result.fieldErrors?.importe);
        setFeedbackImporte({ ok: false, message: result.message });
      }
    } catch {
      setFeedbackImporte({
        ok: false,
        message: "No pudimos actualizar el importe mensual. Intentá nuevamente en unos minutos.",
      });
    } finally {
      setEnviandoImporte(false);
    }
  }

  async function handleGenerar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (enviandoPeriodo) return;

    setFeedbackPeriodo(null);
    setGeneracion(null);
    const parsed = generarCuotasMensualesSchema.safeParse({ periodo });
    if (!parsed.success) {
      const fieldErrors = extractFieldErrors<"periodo">(parsed.error);
      setErrorPeriodo(fieldErrors.periodo);
      return;
    }

    setErrorPeriodo(undefined);
    setEnviandoPeriodo(true);
    try {
      const formData = new FormData();
      formData.set("periodo", parsed.data.periodo);
      const result = await generarCuotasMensualesAction(null, formData);
      if (result?.ok) {
        setFeedbackPeriodo({ ok: true, message: result.message });
        setGeneracion(result.generacion);
        setPeriodo(result.generacion.periodo);
        router.refresh();
        return;
      }

      if (result) {
        setErrorPeriodo(result.fieldErrors?.periodo);
        setFeedbackPeriodo({ ok: false, message: result.message });
      }
    } catch {
      setFeedbackPeriodo({
        ok: false,
        message: "No pudimos generar las cuotas. Intentá nuevamente en unos minutos.",
      });
    } finally {
      setEnviandoPeriodo(false);
    }
  }

  const importeActual = configuracion?.importeMensual ?? null;

  return (
    <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
      <Card>
        <CardHeader>
          <CardTitle>Importe mensual de la cuota</CardTitle>
          <CardDescription>
            Es el único parámetro configurable de cuotas. El importe se congela en cada cuota
            al generarla: los cambios solo afectan a las generaciones futuras.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <dl className="grid gap-4 rounded-xl border border-line bg-background/60 p-4 text-sm sm:grid-cols-2 sm:p-5">
            <div className="min-w-0">
              <dt className="font-medium text-muted">Importe vigente</dt>
              <dd className="mt-0.5 break-words text-ink">
                {importeActual ? formatearMoneda(importeActual) : "Sin configurar"}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="font-medium text-muted">Última actualización</dt>
              <dd className="mt-0.5 break-words text-ink">
                {configuracion ? formatearFecha(configuracion.actualizadoEn) : "—"}
              </dd>
            </div>
            <div className="min-w-0 sm:col-span-2">
              <dt className="font-medium text-muted">Actualizado por</dt>
              <dd className="mt-0.5 break-words text-ink">
                {configuracion?.actualizadoPor
                  ? `Administrador (${configuracion.actualizadoPor})`
                  : "—"}
              </dd>
            </div>
          </dl>

          <form
            noValidate
            onSubmit={handleConfigurar}
            className="space-y-4"
            aria-busy={enviandoImporte}
          >
            <Field
              id="importe-mensual"
              label="Nuevo importe mensual"
              hint="Ingresá un monto mayor a cero, con hasta dos decimales (por ejemplo, 5200 o 5200,50)."
              error={errorImporte}
              className="max-w-md"
            >
              <Input
                ref={importeRef}
                id="importe-mensual"
                name="importe"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                placeholder="5200.00"
                value={importe}
                onChange={(event) => {
                  setImporte(event.target.value);
                  if (errorImporte) setErrorImporte(undefined);
                  if (feedbackImporte && !feedbackImporte.ok) setFeedbackImporte(null);
                }}
                disabled={enviandoImporte}
                aria-invalid={errorImporte ? true : undefined}
                aria-describedby={
                  errorImporte ? "importe-mensual-error" : "importe-mensual-hint"
                }
              />
            </Field>

            {feedbackImporte?.ok ? (
              <Alert variant="success">{feedbackImporte.message}</Alert>
            ) : null}
            {feedbackImporte && !feedbackImporte.ok ? (
              <Alert variant="error">{feedbackImporte.message}</Alert>
            ) : null}

            <Button type="submit" disabled={enviandoImporte}>
              {enviandoImporte ? "Guardando..." : "Guardar importe mensual"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Generar cuotas de un período</CardTitle>
          <CardDescription>
            Genera la cuota mensual para todos los socios con membresía activa. La operación es
            idempotente: si una cuota del período ya existe, se conserva sin cambios.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <Text size="sm" tone="muted">
            Fecha de referencia del club: {formatearFecha(fechaReferencia)}. El vencimiento y el
            plazo de gracia se calculan según las reglas vigentes de la base.
          </Text>

          <form
            noValidate
            onSubmit={handleGenerar}
            className="space-y-4"
            aria-busy={enviandoPeriodo}
          >
            <Field
              id="periodo-generacion"
              label="Período"
              hint="Formato YYYY-MM (por ejemplo, 2026-12)."
              error={errorPeriodo}
              className="max-w-md"
            >
              <Input
                ref={periodoRef}
                id="periodo-generacion"
                name="periodo"
                type="month"
                placeholder="2026-12"
                value={periodo}
                onChange={(event) => {
                  setPeriodo(event.target.value);
                  if (errorPeriodo) setErrorPeriodo(undefined);
                  if (feedbackPeriodo && !feedbackPeriodo.ok) setFeedbackPeriodo(null);
                }}
                disabled={enviandoPeriodo}
                aria-invalid={errorPeriodo ? true : undefined}
                aria-describedby={
                  errorPeriodo ? "periodo-generacion-error" : "periodo-generacion-hint"
                }
              />
            </Field>

            {feedbackPeriodo?.ok ? (
              <Alert variant="success" title="Cuotas procesadas">
                {feedbackPeriodo.message}
              </Alert>
            ) : null}
            {feedbackPeriodo && !feedbackPeriodo.ok ? (
              <Alert variant="error">{feedbackPeriodo.message}</Alert>
            ) : null}

            <Button type="submit" disabled={enviandoPeriodo}>
              {enviandoPeriodo ? "Generando..." : "Generar cuotas del período"}
            </Button>
          </form>

          {generacion ? (
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-ink">Resumen de la generación</h3>
              <dl className="grid gap-4 rounded-xl border border-line bg-background/60 p-4 text-sm sm:grid-cols-2 sm:p-5">
                <div className="min-w-0">
                  <dt className="font-medium text-muted">Período</dt>
                  <dd className="mt-0.5 text-ink">{formatearPeriodo(generacion.periodo)}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="font-medium text-muted">Importe de la cuota</dt>
                  <dd className="mt-0.5 text-ink">{formatearMoneda(generacion.importe_mensual)}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="font-medium text-muted">Vencimiento</dt>
                  <dd className="mt-0.5 text-ink">{formatearFecha(generacion.fecha_vencimiento)}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="font-medium text-muted">Gracia hasta</dt>
                  <dd className="mt-0.5 text-ink">
                    {formatearFecha(generacion.fecha_gracia_hasta)}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="font-medium text-muted">Socios activos</dt>
                  <dd className="mt-0.5 text-ink">{generacion.socios_activos}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="font-medium text-muted">Generadas / existentes</dt>
                  <dd className="mt-0.5 text-ink">
                    {generacion.generadas} generadas · {generacion.existentes} ya existían
                  </dd>
                </div>
              </dl>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
