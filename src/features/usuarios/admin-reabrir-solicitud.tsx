"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { extractFieldErrors } from "@/lib/validation/field-errors";
import {
  reabrirSolicitudSchema,
  type ReabrirSolicitudField,
} from "./solicitud-admin-schema";
import { reabrirSolicitudAction } from "./solicitudes-actions";

type Feedback = { ok: boolean; message: string };

export function AdminReabrirSolicitud({ socioId }: { socioId: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [focusRequest, setFocusRequest] = useState(0);

  useEffect(() => {
    if (focusRequest > 0 && error && !isSubmitting) {
      inputRef.current?.focus();
    }
  }, [focusRequest, error, isSubmitting]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;

    setFeedback(null);
    const parsed = reabrirSolicitudSchema.safeParse({ socioId, motivo });

    if (!parsed.success) {
      const fieldErrors = extractFieldErrors<ReabrirSolicitudField>(parsed.error);
      setError(fieldErrors.motivo ?? "Revisá el motivo de reapertura.");
      setFocusRequest((current) => current + 1);
      return;
    }

    setError(undefined);
    setIsSubmitting(true);

    try {
      const formData = new FormData();
      formData.set("socioId", parsed.data.socioId);
      formData.set("motivo", parsed.data.motivo);
      const result = await reabrirSolicitudAction(null, formData);

      if (result?.ok) {
        setFeedback({ ok: true, message: result.message });
        setMotivo("");
        return;
      }

      if (result) {
        if (result.fieldErrors?.motivo) {
          setError(result.fieldErrors.motivo);
          setFocusRequest((current) => current + 1);
        }
        setFeedback({ ok: false, message: result.message });
      }
    } catch {
      setFeedback({
        ok: false,
        message: "No pudimos reabrir la solicitud. Intentá nuevamente en unos minutos.",
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="space-y-3 border-t border-line pt-4">
      <form noValidate onSubmit={handleSubmit} className="space-y-3" aria-busy={isSubmitting}>
        <Field
          id={`motivo-reapertura-${socioId}`}
          label="Motivo de reapertura (obligatorio)"
          error={error}
        >
          <Input
            ref={inputRef}
            id={`motivo-reapertura-${socioId}`}
            name="motivo"
            type="text"
            maxLength={300}
            placeholder="Ej.: el socio regularizó la documentación"
            value={motivo}
            onChange={(event) => {
              setMotivo(event.target.value);
              if (error) setError(undefined);
              if (feedback && !feedback.ok) setFeedback(null);
            }}
            disabled={isSubmitting}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `motivo-reapertura-${socioId}-error` : undefined}
          />
        </Field>

        <Button type="submit" variant="secondary" size="md" fullWidth disabled={isSubmitting}>
          {isSubmitting ? "Reabriendo..." : "Reabrir solicitud"}
        </Button>
      </form>

      {feedback && !feedback.ok ? <Alert variant="error">{feedback.message}</Alert> : null}
      {feedback?.ok ? <Alert variant="success">{feedback.message}</Alert> : null}
    </div>
  );
}
