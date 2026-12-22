-- Migración A: agrega el estado expirada al enum de solicitudes.
-- Debe aplicarse en una migración/transacción separada y no usarse el nuevo
-- valor dentro de este archivo (restricción de ALTER TYPE ... ADD VALUE).

alter type public.estado_solicitud add value if not exists 'expirada';
