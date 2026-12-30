"use client";

import { useRef, useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { registrarCuenta } from "./registro-actions";
import {
  extractFieldErrors,
  registrationSchema,
  type RegistrationFieldErrors,
} from "./registration-schema";

type RegistrationValues = {
  email: string;
  password: string;
  confirmPassword: string;
  aceptaTerminos: boolean;
};

const initialValues: RegistrationValues = {
  email: "",
  password: "",
  confirmPassword: "",
  aceptaTerminos: false,
};

type RegistrationField = keyof RegistrationValues;

export function CreateAccountForm() {
  const fieldRefs = useRef<Partial<Record<RegistrationField, HTMLInputElement | null>>>({});
  const [values, setValues] = useState<RegistrationValues>(initialValues);
  const [errors, setErrors] = useState<RegistrationFieldErrors>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function updateField<K extends RegistrationField>(field: K, value: RegistrationValues[K]) {
    setValues((previous) => ({ ...previous, [field]: value }));
    setGeneralError(null);

    if (errors[field]) {
      setErrors((previous) => ({ ...previous, [field]: undefined }));
    }
  }

  function focusFirstError(fieldErrors: RegistrationFieldErrors) {
    const firstField = (Object.keys(fieldErrors) as RegistrationField[]).find(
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

    const parsed = registrationSchema.safeParse(values);

    if (!parsed.success) {
      const fieldErrors = extractFieldErrors(parsed.error);
      setErrors(fieldErrors);
      focusFirstError(fieldErrors);
      return;
    }

    setErrors({});
    setIsSubmitting(true);

    try {
      const result = await registrarCuenta(parsed.data);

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
      setGeneralError("No pudimos completar el registro. Intentá nuevamente en unos minutos.");
    } finally {
      setIsSubmitting(false);
    }
  }

  if (successMessage) {
    return (
      <Alert variant="success" title="Revisá tu correo electrónico">
        {successMessage}
      </Alert>
    );
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="space-y-5" aria-busy={isSubmitting}>
      <div className="space-y-1">
        <h2 className="font-display text-lg font-semibold text-ink">Cuenta personal</h2>
        <p className="text-sm text-muted">
          Elegí el correo y la contraseña con los que vas a ingresar. No necesitás ser socio
          para tener tu cuenta.
        </p>
      </div>

      <Field id="email" label="Correo electrónico" error={errors.email}>
        <Input
          ref={(element) => {
            fieldRefs.current.email = element;
          }}
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          placeholder="nombre@correo.com"
          value={values.email}
          onChange={(event) => updateField("email", event.target.value)}
          disabled={isSubmitting}
          aria-invalid={errors.email ? true : undefined}
          aria-describedby={errors.email ? "email-error" : undefined}
        />
      </Field>

      <Field
        id="password"
        label="Contraseña"
        error={errors.password}
        hint="Al menos 8 caracteres, con mayúscula, minúscula y número."
      >
        <PasswordInput
          ref={(element) => {
            fieldRefs.current.password = element;
          }}
          id="password"
          name="password"
          autoComplete="new-password"
          value={values.password}
          onChange={(event) => updateField("password", event.target.value)}
          disabled={isSubmitting}
          aria-invalid={errors.password ? true : undefined}
          aria-describedby={errors.password ? "password-error" : "password-hint"}
        />
      </Field>

      <Field id="confirmPassword" label="Confirmar contraseña" error={errors.confirmPassword}>
        <PasswordInput
          ref={(element) => {
            fieldRefs.current.confirmPassword = element;
          }}
          id="confirmPassword"
          name="confirmPassword"
          autoComplete="new-password"
          value={values.confirmPassword}
          onChange={(event) => updateField("confirmPassword", event.target.value)}
          disabled={isSubmitting}
          aria-invalid={errors.confirmPassword ? true : undefined}
          aria-describedby={errors.confirmPassword ? "confirmPassword-error" : undefined}
        />
      </Field>

      <div className="space-y-2">
        <label
          htmlFor="aceptaTerminos"
          className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg py-2 text-sm text-ink"
        >
          <Checkbox
            ref={(element) => {
              fieldRefs.current.aceptaTerminos = element;
            }}
            id="aceptaTerminos"
            name="aceptaTerminos"
            checked={values.aceptaTerminos}
            onChange={(event) => updateField("aceptaTerminos", event.target.checked)}
            disabled={isSubmitting}
            aria-invalid={errors.aceptaTerminos ? true : undefined}
            aria-describedby={errors.aceptaTerminos ? "aceptaTerminos-error" : undefined}
            className="mt-0.5"
          />
          <span>Acepto los términos y condiciones del Club Deportivo Alsina.</span>
        </label>
        {errors.aceptaTerminos ? (
          <p
            id="aceptaTerminos-error"
            role="alert"
            className="text-sm font-medium text-brand-700"
          >
            {errors.aceptaTerminos}
          </p>
        ) : null}
      </div>

      {generalError ? <Alert variant="error">{generalError}</Alert> : null}

      <Button type="submit" size="lg" fullWidth disabled={isSubmitting}>
        {isSubmitting ? "Creando cuenta..." : "Crear cuenta"}
      </Button>
    </form>
  );
}
