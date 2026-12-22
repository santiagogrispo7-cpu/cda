# Pruebas end-to-end

Este directorio alojará las pruebas end-to-end cuando se incorpore Playwright.

La configuración base ya está preparada en `playwright.config.example.ts` (inactiva).
Para activarla:

1. Instalar la dependencia de desarrollo: `npm install -D @playwright/test`.
2. Renombrar `playwright.config.example.ts` a `playwright.config.ts`.
3. Quitar `playwright.config.example.ts` de `exclude` en `tsconfig.json`.
4. Agregar los scripts `e2e` / `e2e:ui` en `package.json`.
