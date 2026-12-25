// Test script para verificar el schema Zod de configuracionCuotaAdmin
const z = require('zod');

// Schema actualizado (copiado de admin-cuotas.ts)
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
  actualizado_por: z
    .union([z.string(), z.number()])
    .nullable()
    .refine(
      (val) =>
        val === null || (typeof val === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val)),
      "El usuario actualizador debe ser un UUID válido o nulo"
    ),
});

// Caso 1: Número importe_mensual, timestamp numérico, string actualizado_por
console.log("=== CASO 1: número importe, timestamp ms, string UUID ===");
const datos1 = {
  importe_mensual: 1500.50,      // número
  actualizado_en: 1735689600000, // timestamp ms
  actualizado_por: "user-1234"  // string
};
const resultado1 = configuracionCuotaAdminSchema.safeParse(datos1);
console.log("Resultado:", resultado1.success ? "OK" : "FAIL");
if (!resultado1.success) {
  console.log("Errores:");
  for (const issue of resultado1.error.issues) {
    console.log(`  path: [${issue.path.join(".")}]`);
    console.log(`  expected: ${issue.expected}`);
    console.log(`  received: ${typeof issue.received} (${String(issue.received).substring(0, 30)})`);
    console.log(`  message: ${issue.message}`);
  }
}

// Caso 2: String importe_mensual, string ISO, null actualizado_por
console.log("\n=== CASO 2: string importe, string ISO, null UUID ===");
const datos2 = {
  importe_mensual: "1500.50",     // string
  actualizado_en: "2025-01-01T00:00:00.000Z", // string ISO
  actualizado_por: null            // null
};
const resultado2 = configuracionCuotaAdminSchema.safeParse(datos2);
console.log("Resultado:", resultado2.success ? "OK" : "FAIL");
if (!resultado2.success) {
  console.log("Errores:");
  for (const issue of resultado2.error.issues) {
    console.log(`  path: [${issue.path.join(".")}]`);
    console.log(`  expected: ${issue.expected}`);
    console.log(`  received: ${typeof issue.received}`);
    console.log(`  message: ${issue.message}`);
  }
}

// Caso 3: importte_mensual inválido
console.log("\n=== CASO 3: importe inválido ===");
const datos3 = {
  importe_mensual: "abc",  // inválido
  actualizado_en: "2025-01-01T00:00:00.000Z",
  actualizado_por: "user-1234"
};
const resultado3 = configuracionCuotaAdminSchema.safeParse(datos3);
console.log("Resultado:", resultado3.success ? "OK" : "FAIL");
if (!resultado3.success) {
  console.log("Errores (esperado):");
  for (const issue of resultado3.error.issues) {
    console.log(`  path: [${issue.path.join(".")}], message: ${issue.message}`);
  }
}

// Caso 4: actualizado_por inválido
console.log("\n=== CASO 4: actualizado_por inválido ===");
const datos4 = {
  importe_mensual: 1500.50,
  actualizado_en: "2025-01-01T00:00:00.000Z",
  actualizado_por: "inv-uuid"  // UUID inválido
};
const resultado4 = configuracionCuotaAdminSchema.safeParse(datos4);
console.log("Resultado:", resultado4.success ? "OK" : "FAIL");
if (!resultado4.success) {
  console.log("Errores (esperado):");
  for (const issue of resultado4.error.issues) {
    console.log(`  path: [${issue.path.join(".")}], message: ${issue.message}`);
  }
}

console.log("\n=== TEST COMPLETADO ===");