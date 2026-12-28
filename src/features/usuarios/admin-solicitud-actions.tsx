"use client";

import { useActionState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  aprobarSolicitudAction,
  rechazarSolicitudAction,
  type SolicitudActionState,
} from "./solicitudes-actions";

const initialState: SolicitudActionState = null;

export function AdminSolicitudActions({ socioId }: { socioId: string }) {
  const [aprobarState, aprobarAction, aprobarPending] = useActionState(
    aprobarSolicitudAction,
    initialState,
  );
  const [rechazarState, rechazarAction, rechazarPending] = useActionState(
    rechazarSolicitudAction,
    initialState,
  );

  return (
    <div className="space-y-4 border-t border-line pt-4">
      <form action={aprobarAction} className="space-y-2">
        <input type="hidden" name="socioId" value={socioId} />
        <Button type="submit" size="md" fullWidth disabled={aprobarPending}>
          {aprobarPending ? "Aprobando..." : "Aprobar solicitud"}
        </Button>
        {aprobarState && !aprobarState.ok ? (
          <Alert variant="error">{aprobarState.message}</Alert>
        ) : null}
      </form>

      <form
        action={rechazarAction}
        className="space-y-3 rounded-xl border border-line bg-background/60 p-4"
      >
        <input type="hidden" name="socioId" value={socioId} />
        <div className="space-y-1.5">
          <label htmlFor={`motivo-${socioId}`} className="block text-sm font-medium text-ink">
            Motivo de rechazo (opcional)
          </label>
          <Input
            id={`motivo-${socioId}`}
            name="motivo"
            type="text"
            maxLength={300}
            placeholder="Ej.: datos incompletos"
          />
        </div>
        <Button type="submit" variant="secondary" size="md" fullWidth disabled={rechazarPending}>
          {rechazarPending ? "Rechazando..." : "Rechazar solicitud"}
        </Button>
        {rechazarState && !rechazarState.ok ? (
          <Alert variant="error">{rechazarState.message}</Alert>
        ) : null}
      </form>
    </div>
  );
}
