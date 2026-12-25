import { z } from "zod";
import { idUuidSchema } from "@/lib/validation/identificadores";
import { importeMonetarioInputSchema } from "@/lib/validation/montos";
import { periodoSchema } from "@/lib/validation/periodos";

export const configurarImporteCuotaSchema = z
  .object({
    importe: importeMonetarioInputSchema,
  })
  .strict();

export const generarCuotasMensualesSchema = z
  .object({
    periodo: periodoSchema,
  })
  .strict();

export const consultarSaldosSocioSchema = z
  .object({
    socioId: idUuidSchema,
  })
  .strict();

export type ConfigurarImporteCuotaData = z.output<typeof configurarImporteCuotaSchema>;
export type GenerarCuotasMensualesData = z.output<typeof generarCuotasMensualesSchema>;
export type ConsultarSaldosSocioData = z.output<typeof consultarSaldosSocioSchema>;
