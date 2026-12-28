"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { Text } from "@/components/ui/typography";
import { validarFormularioAnulacionPago } from "./formulario-pago";
import { anularPagoAction } from "./pagos-actions";

type Feedback = { ok: boolean; message: string };

export type AdminPagoAnularProps = {
  pagoId: string;
};

export function AdminPagoAnular({ pagoId }: AdminPagoAnularProps) {
  const router = useRouter();
  const motivoRef = useRef<HTMLTextAreaElement>(null);
  const checkboxRef = useRef<HTMLInputElement>(null);
  const submittingRef = useRef(false);
  const focoPendienteRef = useRef<"motivo" | "confirmacion" | null>(null);

  const [abierto, setAbierto] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [confirmado, setConfirmado] = useState(false);
  const [errorMotivo, setErrorMotivo] = useState<string | undefined>();
  const [errorConfirmacion, setErrorConfirmacion] = useState<string | undefined>();
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (abierto) motivoRef.current?.focus();
  }, [abierto]);

  useEffect(() => {
    if (isSubmitting) return;

    const objetivo = focoPendienteRef.current;
    if (!objetivo) return;

    if (objetivo === "motivo") {
      focoPendienteRef.current = null;
      if (errorMotivo) motivoRef.current?.focus();
    } else {
      focoPendienteRef.current = null;
      if (errorConfirmacion) checkboxRef.current?.focus();
    }
  }, [errorConfirmacion, errorMotivo, isSubmitting]);

  function abrir() {
    focoPendienteRef.current = null;
    setAbierto(true);
    setMotivo("");
    setConfirmado(false);
    setErrorMotivo(undefined);
    setErrorConfirmacion(undefined);
    setFeedback(null);
  }

  function cancelar() {
    if (isSubmitting) return;
    focoPendienteRef.current = null;
    setAbierto(false);
    setMotivo("");
    setConfirmado(false);
    setErrorMotivo(undefined);
    setErrorConfirmacion(undefined);
    setFeedback(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingRef.current) return;

    setFeedback(null);
    const validacion = validarFormularioAnulacionPago({ pagoId, motivo, confirmado });
    if (!validacion.ok) {
      focoPendienteRef.current = validacion.fieldErrors.motivo ? "motivo" : "confirmacion";
      setErrorMotivo(validacion.fieldErrors.motivo);
      setErrorConfirmacion(validacion.fieldErrors.confirmado);
      return;
    }

    focoPendienteRef.current = null;
    setErrorMotivo(undefined);
    setErrorConfirmacion(undefined);
    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      const formData = new FormData();
      formData.set("pagoId", pagoId);
      formData.set("motivo", motivo.trim());
      formData.set("confirmado", "true");

      const result = await anularPagoAction(null, formData);
      if (result?.ok) {
        setAbierto(false);
        setMotivo("");
        setConfirmado(false);
        setFeedback({ ok: true, message: result.message });
        router.refresh();
        return;
      }

      if (result) {
        focoPendienteRef.current = result.fieldErrors?.motivo
          ? "motivo"
          : result.fieldErrors?.confirmado
            ? "confirmacion"
            : null;
        setErrorMotivo(result.fieldErrors?.motivo);
        setErrorConfirmacion(result.fieldErrors?.confirmado);
        setFeedback({ ok: false, message: result.message });
      }
    } catch {
      setFeedback({
        ok: false,
        message: "No pudimos anular el pago. Intentá nuevamente en unos minutos.",
      });
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <div className="space-y-3">
      {feedback?.ok ? <Alert variant="success">{feedback.message}</Alert> : null}
      {feedback && !feedback.ok ? <Alert variant="error">{feedback.message}</Alert> : null}

      {!abierto ? (
        <div className="space-y-2">
          <Button type="button" variant="secondary" onClick={abrir}>
            Anular pago
          </Button>
          <Text size="sm" tone="muted">
            La anulación requiere motivo y confirmación explícita. No se elimina físicamente el
            pago.
          </Text>
        </div>
      ) : (
        <form
          noValidate
          onSubmit={handleSubmit}
          className="space-y-4 rounded-xl border border-brand-600/25 bg-brand-50/60 p-4"
          aria-busy={isSubmitting}
        >
          <div className="space-y-1">
            <p className="text-sm font-semibold text-ink">Confirmar anulación del pago</p>
            <Text size="sm" tone="muted">
              Al anular el pago se revierten todas sus aplicaciones activas y se recalcula el
              estado de las cuotas afectadas. La operación queda registrada en la auditoría con
              responsable, fecha y motivo.
            </Text>
          </div>

          <Field
            id="motivo-anulacion-pago"
            label="Motivo de anulación (obligatorio)"
            error={errorMotivo}
          >
            <Textarea
              ref={motivoRef}
              id="motivo-anulacion-pago"
              name="motivo"
              maxLength={300}
              placeholder="Ej.: pago registrado por error"
              value={motivo}
              onChange={(event) => {
                setMotivo(event.target.value);
                if (errorMotivo) setErrorMotivo(undefined);
                if (feedback && !feedback.ok) setFeedback(null);
              }}
              disabled={isSubmitting}
              aria-invalid={errorMotivo ? true : undefined}
              aria-describedby={errorMotivo ? "motivo-anulacion-pago-error" : undefined}
            />
          </Field>

          <div className="space-y-1.5">
            <label
              htmlFor="confirmar-anulacion-pago"
              className="flex min-h-11 cursor-pointer items-start gap-2.5 py-2.5 text-sm leading-5 text-ink"
            >
              <Checkbox
                ref={checkboxRef}
                id="confirmar-anulacion-pago"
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
                  errorConfirmacion ? "confirmar-anulacion-pago-error" : undefined
                }
              />
              <span>
                Confirmo que quiero anular este pago y revertir sus aplicaciones a cuotas.
              </span>
            </label>
            {errorConfirmacion ? (
              <p
                id="confirmar-anulacion-pago-error"
                role="alert"
                className="text-sm font-medium text-brand-700"
              >
                {errorConfirmacion}
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Anulando pago..." : "Confirmar anulación"}
            </Button>
            <Button type="button" variant="ghost" onClick={cancelar} disabled={isSubmitting}>
              Cancelar
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
