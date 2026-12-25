// Test parcial: solo importe y actualizado_en, sin actualizado_por
const z = require('zod');

const configuracionCuotaAdminSchema = z.object({
  importe_mensual: z
    .union([z.string(), z.number()])
    .refine(
      (val) => {
        if (typeof val === "number") return true;
        if (typeof val === "string") return /^\d+(\.\d{1,2})?$/.test(val);
        return false;
      },
      "El importe mensual debe ser un número decimal positivo"
    ),
  actualizado_en: z
    .union([z.string(), z.number()])
    .transform((val) => {
      if (typeof val === "number") return new Date(val).toISOString();
      if (typeof val === "string") return val;
      return String(val);
    }),
  // Sin actualizado_por para probar solo los primeros dos campos
});

console.log("=== TEST: importe + actualizado_en (sin actualizado_por) ===");

// Caso A: número importe, timestamp ms
console.log("\nCaso A: numero importe 1500.50, timestamp 1735689600000");
const datosA = {
  importe_mensual: 1500.50,
  actualizado_en: 1735689600000
};
const rA = configuracionCuotaAdminSchema.safeParse(datosA);
console.log("Resultado:", rA.success ? "OK" : "FAIL");
if (!rA.success) {
  for (const issue of rA.error.issues) {
    console.log("  error path:", issue.path.join("."), "msg:", issue.message);
  }
}

// Caso B: string importe "1500.50", string ISO
console.log("\nCaso B: string importe '1500.50', string ISO '2025-01-01T00:00:00.000Z'");
const datosB = {
  importe_mensual: "1500.50",
  actualizado_en: "2025-01-01T00:00:00.000Z"
};
const rB = configuracionCuotaAdminSchema.safeParse(datosB);
console.log("Resultado:", rB.success ? "OK" : "FAIL");
if (!rB.success) {
  for (const issue of rB.error.issues) {
    console.log("  error path:", issue.path.join("."), "msg:", issue.message);
  }
}

// Caso C: número importe 2000, timestamp ms largo
console.log("\nCaso C: numero 2000, timestamp 1704067200000");
const datosC = {
  importe_mensual: 2000,
  actualizado_en: 1704067200000
};
const rC = configuracionCuotaAdminSchema.safeParse(datosC);
console.log("Resultado:", rC.success ? "OK" : "FAIL");
if (!rC.success) {
  for (const issue of rC.error.issues) {
    console.log("  error path:", issue.path.join("."), "msg:", issue.message);
  }
}

pause