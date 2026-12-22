"use client";

import { useRef, useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { registrarSocio } from "./registro-actions";
import {
  extractFieldErrors,
  registrationSchema,
  step1Schema,
  type RegistrationFieldErrors,
} from "./registration-schema";
import { RegistrationStepIndicator } from "./registration-step-indicator";

type RegistrationValues = {
  dni: string;
  nombre: string;
  apellido: string;
  fechaNacimiento: string;
  telefono: string;
  email: string;
  password: string;
  confirmPassword: string;
  aceptaTerminos: boolean;
};

const initialValues: RegistrationValues = {
  dni: "",
  nombre: "",
  apellido: "",
  fechaNacimiento: "",
  telefono: "",
  email: "",
  password: "",
  confirmPassword: "",
  aceptaTerminos: false,
};

export function CreateAccountForm() {
  const fieldRefs = useRef<Partial<Record<keyof RegistrationValues, HTMLInputElement | null>>>({});
  const [step, setStep] = useState<1 | 2>(1);
  const [values, setValues] = useState<RegistrationValues>(initialValues);
  const [errors, setErrors] = useState<RegistrationFieldErrors>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function updateField<K extends keyof RegistrationValues>(field: K, value: RegistrationValues[K]) {
    setValues((previous) => ({ ...previous, [field]: value }));
    setGeneralError(null);

    if (errors[field]) {
      setErrors((previous) => ({ ...previous, [field]: undefined }));
    }
  }

  function focusFirstError(fieldErrors: RegistrationFieldErrors) {
    const firstField = (Object.keys(fieldErrors) as (keyof RegistrationValues)[]).find(
      (field) => fieldErrors[field],
    );

    if (firstField) {
      fieldRefs.current[firstField]?.focus();
    }
  }

  function handleContinue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setGeneralError(null);

    const result = step1Schema.safeParse({
      dni: values.dni,
      nombre: values.nombre,
      apellido: values.apellido,
      fechaNacimiento: values.fechaNacimiento,
      telefono: values.telefono,
    });

    if (!result.success) {
      const fieldErrors = extractFieldErrors(result.error);
      setErrors(fieldErrors);
      focusFirstError(fieldErrors);
      return;
    }

    setValues((previous) => ({
      ...previous,
      dni: result.data.dni,
      nombre: result.data.nombre,
      apellido: result.data.apellido,
      fechaNacimiento: result.data.fechaNacimiento,
      telefono: result.data.telefono,
    }));
    setErrors({});
    setStep(2);
  }

  function handleBack() {
    setGeneralError(null);
    setErrors((previous) => {
      const next = { ...previous };
      delete next.email;
      delete next.password;
      delete next.confirmPassword;
      delete next.aceptaTerminos;
      return next;
    });
    setStep(1);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setGeneralError(null);

    const parsed = registrationSchema.safeParse(values);

    if (!parsed.success) {
      const fieldErrors = extractFieldErrors(parsed.error);
      setErrors(fieldErrors);
      focusFirstError(fieldErrors);
      return;
    }

    setIsSubmitting(true);

    try {
      const result = await registrarSocio(parsed.data);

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
    <div className="space-y-5">
      <RegistrationStepIndicator current={step} />

      {step === 1 ? (
        <form noValidate onSubmit={handleContinue} className="space-y-5">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-semibold text-ink">Identificación personal</h2>
            <p className="text-sm text-muted">
              Completá tus datos personales para iniciar la solicitud de socio.
            </p>
          </div>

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
              aria-invalid={errors.telefono ? true : undefined}
              aria-describedby={errors.telefono ? "telefono-error" : undefined}
            />
          </Field>

          {generalError ? <Alert variant="error">{generalError}</Alert> : null}

          <Button type="submit" size="lg" fullWidth>
            Continuar
          </Button>
        </form>
      ) : (
        <form noValidate onSubmit={handleSubmit} className="space-y-5">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-semibold text-ink">Creación de cuenta</h2>
            <p className="text-sm text-muted">
              Definí el correo y la contraseña con los que vas a ingresar.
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

          <div className="flex flex-col-reverse gap-3 sm:flex-row">
            <Button
              type="button"
              variant="secondary"
              size="lg"
              fullWidth
              onClick={handleBack}
              disabled={isSubmitting}
            >
              Volver
            </Button>
            <Button type="submit" size="lg" fullWidth disabled={isSubmitting}>
              {isSubmitting ? "Enviando solicitud..." : "Crear cuenta"}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
