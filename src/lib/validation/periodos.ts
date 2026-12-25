import { z } from "zod";

export const PERIODO_MENSUAL_PATTERN = /^(20[0-9]{2})-(0[1-9]|1[0-2])$/;

export const MENSAJE_PERIODO_INVALIDO =
  "El período debe tener formato YYYY-MM (por ejemplo, 2026-12).";

export const periodoSchema = z
  .string({ error: MENSAJE_PERIODO_INVALIDO })
  .trim()
  .regex(PERIODO_MENSUAL_PATTERN, MENSAJE_PERIODO_INVALIDO);
