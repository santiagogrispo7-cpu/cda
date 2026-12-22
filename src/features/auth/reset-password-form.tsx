"use client";

import { useRef, useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { PasswordInput } from "@/components/ui/password-input";
import { getRequiredError } from "./validation";

type FieldErrors = {
  password?: string;
  confirmPassword?: string;
};

export function ResetPasswordForm() {
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmPasswordRef = useRef<HTMLInputElement>(null);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [done, setDone] = useState(false);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const nextErrors: FieldErrors = {
      password: getRequiredError(password, "Ingresá una contraseña nueva."),
      confirmPassword: getRequiredError(confirmPassword, "Repetí tu contraseña nueva."),
    };

    if (!nextErrors.confirmPassword && password !== confirmPassword) {
      nextErrors.confirmPassword = "Las contraseñas no coinciden.";
    }

    setErrors(nextErrors);

    if (nextErrors.password) {
      passwordRef.current?.focus();
      return;
    }

    if (nextErrors.confirmPassword) {
      confirmPasswordRef.current?.focus();
      return;
    }

    setDone(true);
  }

  if (done) {
    return (
      <Alert variant="success" title="Contraseña actualizada">
        Ya podés iniciar sesión con tu nueva contraseña.
      </Alert>
    );
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="space-y-5">
      <Field id="password" label="Contraseña nueva" error={errors.password}>
        <PasswordInput
          ref={passwordRef}
          id="password"
          name="password"
          autoComplete="new-password"
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            if (errors.password) setErrors((previous) => ({ ...previous, password: undefined }));
          }}
          aria-invalid={errors.password ? true : undefined}
          aria-describedby={errors.password ? "password-error" : undefined}
        />
      </Field>

      <Field id="confirmPassword" label="Confirmar contraseña nueva" error={errors.confirmPassword}>
        <PasswordInput
          ref={confirmPasswordRef}
          id="confirmPassword"
          name="confirmPassword"
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(event) => {
            setConfirmPassword(event.target.value);
            if (errors.confirmPassword) {
              setErrors((previous) => ({ ...previous, confirmPassword: undefined }));
            }
          }}
          aria-invalid={errors.confirmPassword ? true : undefined}
          aria-describedby={errors.confirmPassword ? "confirmPassword-error" : undefined}
        />
      </Field>

      <Button type="submit" size="lg" fullWidth>
        Guardar contraseña
      </Button>
    </form>
  );
}
