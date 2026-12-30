import { z } from "zod";

export const MIME_IMAGEN = ["image/jpeg", "image/png", "image/webp"] as const;
export const MIME_DOCUMENTO = ["application/pdf"] as const;

export type MimeImagen = typeof MIME_IMAGEN[number];
export type MimeDocumento = typeof MIME_DOCUMENTO[number];
export type MimeArchivo = MimeImagen | MimeDocumento;

export const TAMANIO_MAX_IMAGEN = 8 * 1024 * 1024; // 8 MiB
export const TAMANIO_MAX_DOCUMENTO = 15 * 1024 * 1024; // 15 MiB

export const MAX_IMAGENES_PUBLICACION = 10;
export const MAX_PDF_POR_PUBLICACION = 5;

export const MAX_MEGAPIXELES = 40; // ancho * alto <= 40MP

export type TipoArchivo = "imagen" | "documento";

export const tipoArchivoSchema = z.enum(["imagen", "documento"]);

export const enumEstadoArchivo = ["activo", "eliminado"] as const;
export type EstadoArchivo = typeof enumEstadoArchivo[number];

export const enumEstadoArchivoSchema = z.enum(["activo", "eliminado"]);

export type ArchivoMetadata = {
  ancho_px?: number;
  alto_px?: number;
  megapixeles?: number;
  necesidad_original?: boolean; // si guardar el original aparte
};

export type ArchivoFormInput = {
  tipo: TipoArchivo;
  archivo: File; // input type=file del cliente
  nombre_original?: string;
};

export type ArchivoValidacionResultado = {
  valido: boolean;
  error?: string;
  mime_real: string;
  tamanio_bytes: number;
  hash_sha256?: string;
  tamanio_px?: { ancho: number; alto: number };
};

/**
 * Validación del lado del servidor de un archivo subido.
 * No confía en el Content-Type ni nombre del cliente.
 * Retorna el resultado de validación y opcionalmente el hash calculado.
 */
export async function validarArchivoSubido(
  file: File,
  tipoEsperado: TipoArchivo
): Promise<ArchivoValidacionResultado> {
  const resultado: ArchivoValidacionResultado = {
    valido: false,
    mime_real: "",
    tamanio_bytes: file.size,
  };

  // 1. Tamaño básico
  if (file.size === 0) {
    resultado.error = "El archivo está vacío.";
    return resultado;
  }

  if (tipoEsperado === "imagen" && file.size > TAMANIO_MAX_IMAGEN) {
    resultado.error = `Imagen demasiado grande: ${formatBytes(file.size)}. Máximo ${formatBytes(TAMANIO_MAX_IMAGEN)}.`;
    return resultado;
  }

  if (tipoEsperado === "documento" && file.size > TAMANIO_MAX_DOCUMENTO) {
    resultado.error = `PDF demasiado grande: ${formatBytes(file.size)}. Máximo ${formatBytes(TAMANIO_MAX_DOCUMENTO)}.`;
    return resultado;
  }

  // 2. Leer archivo como ArrayBuffer para validación binaria (magic bytes)
  const arrayBuffer = await file.arrayBuffer();
  const buffer = new Uint8Array(arrayBuffer);

  // 3. Validar MIME real mediante magic bytes
  let mimeReal: string | undefined;

  // JPEG: empieza con 0xFF 0xD8 0xFF
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    mimeReal = "image/jpeg";
  }
  // PNG: empieza con 0x89 0x50 0x4E 0x47 0x0D 0x0A 0x1A 0x0A
  else if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4E &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0D &&
    buffer[5] === 0x0A &&
    buffer[6] === 0x1A &&
    buffer[7] === 0x0A
  ) {
    mimeReal = "image/png";
  }
  // WebP: comienza con "RIFF" en ASCII y "WEBP" en offset 8
  else if (
    buffer.length >= 12 &&
    // RIFF chunk
    new TextDecoder().decode(new Uint8Array(buffer.buffer, 0, 4)) === "RIFF" &&
    new TextDecoder().decode(new Uint8Array(buffer.buffer, 8, 4)) === "WEBP"
  ) {
    mimeReal = "image/webp";
  }
  // PDF: empieza con %PDF-
  else if (
    buffer.length >= 5 &&
    new TextDecoder().decode(new Uint8Array(buffer.buffer, 0, 5)) === "%PDF-"
  ) {
    mimeReal = "application/pdf";
  }

  if (!mimeReal) {
    resultado.error = "Formato de archivo no reconocido (magic bytes inválidos).";
    return resultado;
  }

  // 4. Verificar que el MIME solicitado coincide con el real
  const imagenesPermitidas = ["image/jpeg", "image/png", "image/webp"];
  const pdfsPermitidos = ["application/pdf"];

  if (tipoEsperado === "imagen" && !imagenesPermitidas.includes(mimeReal)) {
    resultado.error = `El archivo no es una imagen compatible. MIME real: ${mimeReal}.`;
    return resultado;
  }

  if (tipoEsperado === "documento" && !pdfsPermitidos.includes(mimeReal)) {
    resultado.error = `El archivo no es un PDF compatible. MIME real: ${mimeReal}.`;
    return resultado;
  }

  resultado.valido = true;
  resultado.mime_real = mimeReal;
  resultado.tamanio_bytes = file.size;

  // 5. Calcular hash SHA-256 (usar subtipo crypto disponible)
  // Nota: en entorno browser/node con crypto module disponible.
  // Si no disponible, se puede calcular en el route handler servidor.
  if (typeof crypto !== "undefined" && "subtle" in (crypto as { subtle: any })) {
    try {
      const hashBuffer = await (crypto as Crypto).subtle.digest(
        "SHA-256",
        arrayBuffer
      );
      const hashArray = new Uint8Array(hashBuffer);
      const hashHex = Array.from(hashArray)
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
      resultado.hash_sha256 = hashHex;
    } catch (_error) {
      // Si falla hash, no bloquear la subida pero avisar
      resultado.error = "No se pudo calcular el hash SHA-256.";
    }
  }

  // 6. Para imágenes: validar megapíxeles si es necesario (puede deferirse a Sharp en route handler)
  if (tipoEsperado === "imagen" && buffer.length > 0) {
    // Approximado: width * height no debe exceder MAX_MEGAPIXELES
    // Se requiere procesamiento con Sharp para dimensiones exactas;
    // aquí solo registramos que pasó la validación básica.
    resultado.tamanio_px = { ancho: 0, alto: 0 }; // placeholder
  }

  return resultado;
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) {
    return (bytes / (1024 * 1024 * 1024)).toFixed(2) + " GB";
  }
  if (bytes >= 1024 * 1024) {
    return (bytes / (1024 * 1024)).toFixed(2) + " MB";
  }
  if (bytes >= 1024) {
    return (bytes / 1024).toFixed(2) + " KB";
  }
  return bytes + " bytes";
}

export { formatBytes };

export type ContenidoPublicacionArchivo = {
  id: string;
  tipo: TipoArchivo;
  nombre_original: string;
  mime_real: string;
  tamanio_bytes: number;
  hash_sha256: string;
  estado: EstadoArchivo;
  creado_en: string;
  usuario_por: string;
};

export type ImagenVariante = {
  id: number;
  archivo_id: string;
  publicacion_id: string;
  tamanio_px: string; // "WxH"
  url_almacenamiento: string; // ruta privada, nunca exponer directamente
  es_principal: boolean;
};

export type PdfAsociado = {
  id: string;
  nombre_original: string;
  tamanio_bytes: number;
  url_almacenamiento: string;
};
