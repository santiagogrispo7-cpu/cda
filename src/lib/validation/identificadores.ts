import { z } from "zod";

export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const MENSAJE_IDENTIFICADOR_INVALIDO = "El identificador es inválido.";

export const idUuidSchema = z
  .string({ error: MENSAJE_IDENTIFICADOR_INVALIDO })
  .trim()
  .regex(UUID_PATTERN, MENSAJE_IDENTIFICADOR_INVALIDO);

export const idRegistroSchema = z.union([
  z.number().int().positive(),
  z.string().regex(/^[1-9]\d*$/),
]);
