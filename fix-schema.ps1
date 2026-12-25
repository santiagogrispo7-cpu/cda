$file = "C:\cda\src\features\cuotas\admin-cuotas.ts"
$lines = Get-Content $file
$newLines = []

for ($i = 0; $i -lt $lines.Length; $i++) {
    $line = $lines[$i]
    # Reemplazar la línea del import_mensual
    if ($line -match 'import_mensual: z\.union\(\[z\.string\(\)\), z\.number\(\)\)\)\\.refine\(') {
        # Esta línea es difícil de hacer con regex, hagamos lo siguiente:
        # Detectar la línea que tiene "import_mensual" y reemplazarla
        if ($line -match 'import_mensual') {
            $newLines += "import_mensual: z.union([z.string(), z.number()]).transform((val) => (typeof val === `"number` ? formatearCentavosAImporteDecimal(val) : val)).refine("
            # Saltar las próximas 5 líneas (el refine viejo)
            $i += 5
            continue
        }
    }
    $newLines += $line
}

# Ahora arreglar el refine que viene después
# El refine viejo tenía: (val) => { if (typeof val === "number") return true; ... }
# Necesitamos reemplazar las líneas después
$content = ($newLines -join "`n")

# Escribir
Set-Content -Path $file -Value $content -Encoding utf8
Write-Host "Hecho"
"@