"use client";

import { useRef, useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { solicitarMembresia } from "./solicitud-membresia-actions";
import {
  extractFieldErrors,
  solicitudMembresiaSchema,
  type SolicitudMembresiaFieldErrors,
} from "./solicitud-membresia-schema";

type SolicitudValues = {
  dni: string;
  nombre: string;
  apellido: string;
  fechaNacimiento: string;
  telefono: string;
};

const initialValues: SolicitudValues = {
  dni: "",
  nombre: "",
  apellido: "",
  fechaNacimiento: "",
  telefono: "",
};

type SolicitudField = keyof SolicitudValues;

export function SolicitudMembresiaForm() {
  const fieldRefs = useRef<Partial<Record<SolicitudField, HTMLInputElement | null>>>({});
  const [values, setValues] = useState<SolicitudValues>(initialValues);
  const [errors, setErrors] = useState<SolicitudMembresiaFieldErrors>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function updateField<K extends SolicitudField>(field: K, value: SolicitudValues[K]) {
    setValues((previous) => ({ ...previous, [field]: value }));
    setGeneralError(null);

    if (errors[field]) {
      setErrors((previous) => ({ ...previous, [field]: undefined }));
    }
  }

  function focusFirstError(fieldErrors: SolicitudMembresiaFieldErrors) {
    const firstField = (Object.keys(fieldErrors) as SolicitudField[]).find(
      (field) => fieldErrors[field],
    );

    if (firstField) {
      fieldRefs.current[firstField]?.focus();
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;

    setGeneralError(null);

    const parsed = solicitudMembresiaSchema.safeParse(values);

    if (!parsed.success) {
      const fieldErrors = extractFieldErrors(parsed.error);
      setErrors(fieldErrors);
      focusFirstError(fieldErrors);
      return;
    }

    setErrors({});
    setIsSubmitting(true);

    try {
      const result = await solicitarMembresia(parsed.data);

      if (result.ok) {
        setSuccessMessage(result.message);
        return;
      }

      setErrors(result.fieldErrors ?? {});
      setGeneralError(result.message);

      if (result.fieldErrors) {
        focusFirstError(result.fieldErrors);
      }
    } catch {
      setGeneralError("No pudimos enviar tu solicitud. Intentá nuevamente en unos minutos.");
    } finally {
      setIsSubmitting(false);
    }
  }

  if (successMessage) {
    return (
      <div className="space-y-4">
        <Alert variant="success" title="Solicitud enviada">
          {successMessage}
        </Alert>
        <ButtonLink href="/inicio" size="lg" fullWidth>
          Ir a mi espacio personal
        </ButtonLink>
      </div>
    );
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="space-y-5" aria-busy={isSubmitting}>
      <Field id="dni" label="DNI" error={errors.dni} hint="Sin puntos, de 7 u 8 dígitos.">
        <Input
          ref={(element) => {
            fieldRefs.current.dni = element;
          }}
          id="dni"
          name="dni"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={values.dni}
          onChange={(event) => updateField("dni", event.target.value)}
          disabled={isSubmitting}
          aria-invalid={errors.dni ? true : undefined}
          aria-describedby={errors.dni ? "dni-error" : "dni-hint"}
        />
      </Field>

      <Field id="nombre" label="Nombre" error={errors.nombre}>
        <Input
          ref={(element) => {
            fieldRefs.current.nombre = element;
          }}
          id="nombre"
          name="nombre"
          type="text"
          autoComplete="given-name"
          value={values.nombre}
          onChange={(event) => updateField("nombre", event.target.value)}
          disabled={isSubmitting}
          aria-invalid={errors.nombre ? true : undefined}
          aria-describedby={errors.nombre ? "nombre-error" : undefined}
        />
      </Field>

      <Field id="apellido" label="Apellido" error={errors.apellido}>
        <Input
          ref={(element) => {
            fieldRefs.current.apellido = element;
          }}
          id="apellido"
          name="apellido"
          type="text"
          autoComplete="family-name"
          value={values.apellido}
          onChange={(event) => updateField("apellido", event.target.value)}
          disabled={isSubmitting}
          aria-invalid={errors.apellido ? true : undefined}
          aria-describedby={errors.apellido ? "apellido-error" : undefined}
        />
      </Field>

      <Field id="fechaNacimiento" label="Fecha de nacimiento" error={errors.fechaNacimiento}>
        <Input
          ref={(element) => {
            fieldRefs.current.fechaNacimiento = element;
          }}
          id="fechaNacimiento"
          name="fechaNacimiento"
          type="date"
          autoComplete="bday"
          value={values.fechaNacimiento}
          onChange={(event) => updateField("fechaNacimiento", event.target.value)}
          disabled={isSubmitting}
          aria-invalid={errors.fechaNacimiento ? true : undefined}
          aria-describedby={errors.fechaNacimiento ? "fechaNacimiento-error" : undefined}
        />
      </Field>

      <Field id="telefono" label="Teléfono" error={errors.telefono}>
        <Input
          ref={(element) => {
            fieldRefs.current.telefono = element;
          }}
          id="telefono"
          name="telefono"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="Ej.: 11 2345-6789"
          value={values.telefono}
          onChange={(event) => updateField("telefono", event.target.value)}
          disabled={isSubmitting}
          aria-invalid={errors.telefono ? true : undefined}
          aria-describedby={errors.telefono ? "telefono-error" : undefined}
        />
      </Field>

      {generalError ? <Alert variant="error">{generalError}</Alert> : null}

      <Button type="submit" size="lg" fullWidth disabled={isSubmitting}>
        {isSubmitting ? "Enviando solicitud..." : "Enviar solicitud"}
      </Button>
    </form>
  );
}
