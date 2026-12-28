"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Text } from "@/components/ui/typography";
import { ETIQUETAS_ESTADO_CUOTA } from "@/features/cuotas/admin-cuotas";
import { nombreCompletoSocio, type SocioResumen } from "@/features/socios/socio-resumen";
import { formatearFecha } from "@/lib/formatting/fecha";
import { formatearMoneda } from "@/lib/formatting/moneda";
import { formatearPeriodo } from "@/lib/formatting/periodo";
import { formatearCentavosAImporteDecimal } from "@/lib/validation/montos";
import type { SaldosSocio } from "@/types/pagos";
import {
  CONFIRMACION_PAGO_OBLIGATORIA,
  cuotasConSaldoPendiente,
  evaluarResumenPagoFormulario,
  validarFormularioRegistroPago,
  type ErrorAplicacion,
} from "./formulario-pago";
import type { RegistrarPagoData } from "./pagos-schema";
import { registrarPagoAction } from "./pagos-actions";

type Feedback = { ok: boolean; message: string };

type CampoRegistroPago =
  | "socioId"
  | "importe"
  | "fechaPago"
  | "observaciones"
  | "aplicaciones"
  | "confirmado";

export type AdminPagoFormularioProps = {
  socio: SocioResumen;
  saldos: SaldosSocio;
  fechaHoy: string;
};

export function AdminPagoFormulario({ socio, saldos, fechaHoy }: AdminPagoFormularioProps) {
  const router = useRouter();
  const importeRef = useRef<HTMLInputElement>(null);
  const fechaRef = useRef<HTMLInputElement>(null);
  const confirmacionRef = useRef<HTMLInputElement>(null);
  const submittingRef = useRef(false);
  const focoPendienteRef = useRef<"importe" | "fecha" | "confirmacion" | null>(null);

  const cuotas = useMemo(() => cuotasConSaldoPendiente(saldos.cuotas), [saldos.cuotas]);
  const cuotasPorId = useMemo(
    () => new Map(saldos.cuotas.map((cuota) => [cuota.id, cuota])),
    [saldos.cuotas],
  );

  const [fechaPago, setFechaPago] = useState(fechaHoy);
  const [importe, setImporte] = useState("");
  const [observaciones, setObservaciones] = useState("");
  const [importesAplicados, setImportesAplicados] = useState<Record<string, string>>({});
  const [paso, setPaso] = useState<"edicion" | "confirmacion">("edicion");
  const [confirmado, setConfirmado] = useState(false);
  const [datosConfirmacion, setDatosConfirmacion] = useState<RegistrarPagoData | null>(null);
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<CampoRegistroPago, string>>
  >({});
  const [erroresAplicaciones, setErroresAplicaciones] = useState<ErrorAplicacion[]>([]);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const aplicacionesFormulario = cuotas.map((cuota) => ({
    cuotaId: cuota.id,
    importe: importesAplicados[cuota.id] ?? "",
  }));
  const resumen = evaluarResumenPagoFormulario(importe, aplicacionesFormulario, cuotasPorId);

  useEffect(() => {
    if (isSubmitting) return;

    const objetivo = focoPendienteRef.current;
    if (!objetivo) return;

    focoPendienteRef.current = null;
    if (objetivo === "confirmacion") {
      if (fieldErrors.confirmado) confirmacionRef.current?.focus();
    } else if (objetivo === "importe") {
      if (fieldErrors.importe) importeRef.current?.focus();
    } else if (fieldErrors.fechaPago) {
      fechaRef.current?.focus();
    }
  }, [fieldErrors, isSubmitting, paso]);

  if (socio.estado !== "aprobada") {
    return (
      <Alert variant="info" title="Socio no habilitado para pagos">
        Solo se pueden registrar pagos para socios con solicitud aprobada.
      </Alert>
    );
  }

  function limpiarError(campo: CampoRegistroPago) {
    setFieldErrors((previos) => {
      if (!(campo in previos)) return previos;
      const copia = { ...previos };
      delete copia[campo];
      return copia;
    });
  }

  function handleRevisar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingRef.current) return;

    setFeedback(null);
    const resultado = validarFormularioRegistroPago({
      socioId: socio.id,
      importe,
      fechaPago,
      observaciones,
      aplicaciones: aplicacionesFormulario,
      cuotasPorId,
    });

    if (!resultado.ok) {
      focoPendienteRef.current = resultado.fieldErrors.importe
        ? "importe"
        : resultado.fieldErrors.fechaPago
          ? "fecha"
          : null;
      setFieldErrors(resultado.fieldErrors);
      setErroresAplicaciones(resultado.erroresAplicaciones);
      return;
    }

    focoPendienteRef.current = null;
    setFieldErrors({});
    setErroresAplicaciones([]);
    setDatosConfirmacion(resultado.datos);
    setConfirmado(false);
    setPaso("confirmacion");
  }

  async function handleConfirmar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingRef.current || paso !== "confirmacion" || !datosConfirmacion) return;

    setFeedback(null);
    if (!confirmado) {
      focoPendienteRef.current = "confirmacion";
      setFieldErrors((previos) => ({
        ...previos,
        confirmado: CONFIRMACION_PAGO_OBLIGATORIA,
      }));
      return;
    }

    focoPendienteRef.current = null;
    setFieldErrors({});
    submittingRef.current = true;
    setIsSubmitting(true);
    let registrado = false;

    try {
      const formData = new FormData();
      formData.set("socioId", socio.id);
      formData.set("importe", formatearCentavosAImporteDecimal(datosConfirmacion.importe));
      formData.set("fechaPago", datosConfirmacion.fechaPago);
      formData.set("observaciones", datosConfirmacion.observaciones ?? "");
      formData.set(
        "aplicaciones",
        JSON.stringify(
          datosConfirmacion.aplicaciones.map((aplicacion) => ({
            cuotaId: aplicacion.cuotaId,
            importe: formatearCentavosAImporteDecimal(aplicacion.importe),
          })),
        ),
      );
      formData.set("confirmado", "true");

      const result = await registrarPagoAction(null, formData);

      if (result?.ok) {
        registrado = true;
        router.push(`/admin/socios/pagos/${result.pago.id}`);
        router.refresh();
        return;
      }

      if (result) {
        setFieldErrors(result.fieldErrors ?? {});
        setFeedback({ ok: false, message: result.message });
        const requiereEdicion = Boolean(
          result.fieldErrors?.socioId ||
            result.fieldErrors?.importe ||
            result.fieldErrors?.fechaPago ||
            result.fieldErrors?.observaciones ||
            result.fieldErrors?.aplicaciones,
        );
        if (requiereEdicion) {
          focoPendienteRef.current = result.fieldErrors?.importe
            ? "importe"
            : result.fieldErrors?.fechaPago
              ? "fecha"
              : null;
          setPaso("edicion");
          setConfirmado(false);
        } else if (result.fieldErrors?.confirmado) {
          focoPendienteRef.current = "confirmacion";
        }
      }
    } catch {
      setFeedback({
        ok: false,
        message: "No pudimos registrar el pago. Intentá nuevamente en unos minutos.",
      });
    } finally {
      if (!registrado) {
        submittingRef.current = false;
        setIsSubmitting(false);
      }
    }
  }

  function volverAEditar() {
    if (submittingRef.current) return;
    focoPendienteRef.current = null;
    setPaso("edicion");
    setConfirmado(false);
    setFieldErrors({});
    setFeedback(null);
  }

  if (paso === "confirmacion" && datosConfirmacion) {
    const aplicadoConfirmacion = datosConfirmacion.aplicaciones.reduce(
      (total, aplicacion) => total + aplicacion.importe,
      0,
    );
    const remanenteConfirmacion = Math.max(
      datosConfirmacion.importe - aplicadoConfirmacion,
      0,
    );

    return (
      <form
        noValidate
        onSubmit={handleConfirmar}
        className="space-y-5 rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-6"
        aria-busy={isSubmitting}
      >
        <div className="space-y-1">
          <h2 className="font-display text-xl font-semibold text-ink">Confirmar registro de pago</h2>
          <Text size="sm" tone="muted">
            Revisá los datos antes de registrar el pago. Esta acción queda registrada en la
            auditoría y no se puede eliminar físicamente.
          </Text>
        </div>

        {feedback && !feedback.ok ? <Alert variant="error">{feedback.message}</Alert> : null}

        <dl className="grid gap-4 rounded-xl border border-line bg-background/60 p-4 text-sm sm:grid-cols-2 sm:p-5">
          <div className="min-w-0">
            <dt className="font-medium text-muted">Socio</dt>
            <dd className="mt-0.5 break-words text-ink">
              {nombreCompletoSocio(socio)} · DNI {socio.dni}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="font-medium text-muted">Fecha de pago</dt>
            <dd className="mt-0.5 text-ink">
              {formatearFecha(datosConfirmacion.fechaPago)}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="font-medium text-muted">Importe recibido</dt>
            <dd className="mt-0.5 font-semibold text-ink">
              {formatearMoneda(formatearCentavosAImporteDecimal(datosConfirmacion.importe))}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="font-medium text-muted">Remanente sin aplicar</dt>
            <dd className="mt-0.5 text-ink">
              {formatearMoneda(formatearCentavosAImporteDecimal(remanenteConfirmacion))}
            </dd>
          </div>
          <div className="min-w-0 sm:col-span-2">
            <dt className="font-medium text-muted">Observaciones</dt>
            <dd className="mt-0.5 break-words text-ink">
              {datosConfirmacion.observaciones ?? "Sin observaciones"}
            </dd>
          </div>
        </dl>

        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-ink">Aplicación a cuotas</h3>
          {datosConfirmacion.aplicaciones.length === 0 ? (
            <Text size="sm" tone="muted">
              No se aplicarán importes a cuotas en este paso. El pago quedará como saldo disponible
              para aplicar más adelante.
            </Text>
          ) : (
            <ul className="divide-y divide-line rounded-xl border border-line">
              {datosConfirmacion.aplicaciones.map((aplicacion) => {
                const cuota = cuotasPorId.get(aplicacion.cuotaId);
                return (
                  <li
                    key={aplicacion.cuotaId}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
                  >
                    <span className="text-ink">
                      Cuota {cuota ? formatearPeriodo(cuota.periodo) : aplicacion.cuotaId}
                    </span>
                    <span className="font-medium text-ink">
                      {formatearMoneda(formatearCentavosAImporteDecimal(aplicacion.importe))}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          <Text size="sm" tone="muted">
            Total aplicado:{" "}
            {formatearMoneda(formatearCentavosAImporteDecimal(aplicadoConfirmacion))}.
          </Text>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="confirmar-registro-pago"
            className="flex min-h-11 cursor-pointer items-start gap-2.5 py-2.5 text-sm leading-5 text-ink"
          >
            <Checkbox
              ref={confirmacionRef}
              id="confirmar-registro-pago"
              name="confirmado"
              checked={confirmado}
              onChange={(event) => {
                setConfirmado(event.target.checked);
                limpiarError("confirmado");
                if (feedback && !feedback.ok) setFeedback(null);
              }}
              disabled={isSubmitting}
              aria-invalid={fieldErrors.confirmado ? true : undefined}
              aria-describedby={
                fieldErrors.confirmado ? "confirmar-registro-pago-error" : undefined
              }
            />
            <span>Confirmo que quiero registrar este pago con los datos revisados.</span>
          </label>
          {fieldErrors.confirmado ? (
            <p
              id="confirmar-registro-pago-error"
              role="alert"
              className="text-sm font-medium text-brand-700"
            >
              {fieldErrors.confirmado}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Registrando pago..." : "Confirmar y registrar pago"}
          </Button>
          <Button type="button" variant="secondary" onClick={volverAEditar} disabled={isSubmitting}>
            Volver y editar
          </Button>
        </div>
      </form>
    );
  }

  return (
    <form
      noValidate
      onSubmit={handleRevisar}
      className="space-y-6 rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-6"
      aria-busy={isSubmitting}
    >
      <div className="space-y-1">
        <h2 className="font-display text-xl font-semibold text-ink">Datos del pago</h2>
        <Text size="sm" tone="muted">
          Ingresá el importe recibido y, si corresponde, distribuilo entre las cuotas pendientes
          del socio. Antes de registrar vas a revisar y confirmar el pago.
        </Text>
      </div>

      {feedback && !feedback.ok ? <Alert variant="error">{feedback.message}</Alert> : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="fecha-pago" label="Fecha de pago" error={fieldErrors.fechaPago}>
          <Input
            ref={fechaRef}
            id="fecha-pago"
            name="fechaPago"
            type="date"
            max={fechaHoy}
            value={fechaPago}
            onChange={(event) => {
              setFechaPago(event.target.value);
              limpiarError("fechaPago");
              if (feedback && !feedback.ok) setFeedback(null);
            }}
            disabled={isSubmitting}
            aria-invalid={fieldErrors.fechaPago ? true : undefined}
            aria-describedby={fieldErrors.fechaPago ? "fecha-pago-error" : undefined}
          />
        </Field>

        <Field
          id="importe-recibido"
          label="Importe recibido"
          hint="Monto total entregado por el socio, con hasta dos decimales."
          error={fieldErrors.importe}
        >
          <Input
            ref={importeRef}
            id="importe-recibido"
            name="importe"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder="5200.00"
            value={importe}
            onChange={(event) => {
              setImporte(event.target.value);
              limpiarError("importe");
              if (feedback && !feedback.ok) setFeedback(null);
            }}
            disabled={isSubmitting}
            aria-invalid={fieldErrors.importe ? true : undefined}
            aria-describedby={
              fieldErrors.importe ? "importe-recibido-error" : "importe-recibido-hint"
            }
          />
        </Field>
      </div>

      <Field
        id="observaciones-pago"
        label="Observaciones (opcional)"
        error={fieldErrors.observaciones}
      >
        <Textarea
          id="observaciones-pago"
          name="observaciones"
          maxLength={500}
          placeholder="Ej.: pago en efectivo en sede"
          value={observaciones}
          onChange={(event) => {
            setObservaciones(event.target.value);
            limpiarError("observaciones");
            if (feedback && !feedback.ok) setFeedback(null);
          }}
          disabled={isSubmitting}
          aria-invalid={fieldErrors.observaciones ? true : undefined}
          aria-describedby={fieldErrors.observaciones ? "observaciones-pago-error" : undefined}
        />
      </Field>

      <div className="space-y-3">
        <div className="space-y-1">
          <h3 className="text-base font-semibold text-ink">Cuotas con saldo pendiente</h3>
          <Text size="sm" tone="muted">
            Dejá vacía una cuota si no querés aplicarle parte de este pago.
          </Text>
        </div>

        {cuotas.length === 0 ? (
          <Alert variant="info">
            El socio no tiene cuotas con saldo pendiente. Podés registrar el pago igualmente:
            quedará como saldo disponible para aplicar más adelante.
          </Alert>
        ) : (
          <ul className="space-y-3">
            {cuotas.map((cuota) => {
              const errorCuota = erroresAplicaciones.find(
                (error) => error.cuotaId === cuota.id,
              )?.mensaje;
              const inputId = `importe-cuota-${cuota.id}`;
              return (
                <li
                  key={cuota.id}
                  className="rounded-xl border border-line bg-background/60 p-4"
                >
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
                          limpiarError("aplicaciones");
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
        )}
      </div>

      <div className="space-y-3 rounded-xl border border-line bg-background/60 p-4 sm:p-5">
        <h3 className="text-sm font-semibold text-ink">Resumen del pago</h3>
        <dl className="grid gap-3 text-sm sm:grid-cols-3">
          <div className="min-w-0">
            <dt className="text-muted">Importe recibido</dt>
            <dd className="mt-0.5 font-medium text-ink">
              {resumen.importeRecibidoCentavos !== null
                ? formatearMoneda(
                    formatearCentavosAImporteDecimal(resumen.importeRecibidoCentavos),
                  )
                : "—"}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-muted">Total a aplicar</dt>
            <dd className="mt-0.5 font-medium text-ink">
              {formatearMoneda(formatearCentavosAImporteDecimal(resumen.aplicadoCentavos))}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-muted">Remanente sin aplicar</dt>
            <dd className="mt-0.5 font-medium text-ink">
              {resumen.excedeImporte
                ? "—"
                : formatearMoneda(
                    formatearCentavosAImporteDecimal(resumen.remanenteCentavos),
                  )}
            </dd>
          </div>
        </dl>

        {fieldErrors.aplicaciones ? (
          <Alert variant="error">{fieldErrors.aplicaciones}</Alert>
        ) : null}
        {!fieldErrors.aplicaciones && resumen.excedeImporte ? (
          <Alert variant="error">
            Las aplicaciones no pueden superar el importe recibido.
          </Alert>
        ) : null}
        {!fieldErrors.aplicaciones && !resumen.excedeImporte ? (
          <Text size="sm" tone="muted">
            El remanente sin aplicar quedará disponible para aplicarlo luego desde el detalle
            del pago.
          </Text>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={isSubmitting}>
          Revisar pago
        </Button>
      </div>
    </form>
  );
}
