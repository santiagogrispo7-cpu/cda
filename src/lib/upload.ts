import { validarArchivoSubido, formatBytes } from "@/types/archivo-contenido";

/** Configuración de buckets (definida en supabase/config.jsonc) */
const IMAGENES_BUCKET = "contenido-imagenes";
const DOCUMENTOS_BUCKET = "contenido-documentos";

/** Tipo de resultado de la subida de un archivo. */
export type UploadResultado = {
  exito: boolean;
  error?: string;
  archivo_id?: string;
  nombre_original?: string;
  mime_real?: string;
  tamanio_bytes?: number;
  hash_sha256?: string;
  url?: string;
  variante_urls?: {
    principal?: string;
    webp_480?: string;
    webp_1200?: string;
    webp_1920?: string;
  };
};

/** Procesa y sube un archivo subido. */
export async function procesarSubida(
  file: File,
  tipo: "imagen" | "documento",
  supabase: any,
  publicacionId?: string,
  esPrincipal = false
): Promise<UploadResultado> {
  const validacion = await validarArchivoSubido(file, tipo);
  if (!validacion.valido) {
    return { exito: false, error: validacion.error };
  }

  const uid = crypto.randomUUID();
  const extension = validacion.mime_real!.split("/")[1];
  const nombreFisico = `${uid}.${extension}`;

  const bucket = tipo === "imagen" ? IMAGENES_BUCKET : DOCUMENTOS_BUCKET;

  const { error: uploadError } = await supabase.storage
    .from(bucket)
    .upload(nombreFisico, file, {
      contentType: validacion.mime_real,
      cacheControl: "3600",
    });

  if (uploadError) {
    return { exito: false, error: "Error al subir a Storage: " + uploadError.message };
  }

  const { error: dbError } = await supabase.from("contenido_archivos").insert([
    {
      tipo,
      nombre_original: file.name,
      mime_real: validacion.mime_real!,
      tamanio_bytes: file.size,
      hash_sha256: validacion.hash_sha256!,
      estado: "activo",
      usuario_por: "admin-session",
      creado_en: new Date().toISOString(),
    },
  ]);

  if (dbError) {
    try {
      await supabase.storage.from(bucket).remove([nombreFisico]);
    } catch (_) {}
    return { exito: false, error: "Error al registrar en DB: " + dbError.message };
  }

  const archivoId = uid;

  if (tipo === "imagen" && publicacionId) {
    const tamanioPx = "0x0";
    await supabase.from("contenido_imagenes_variantes").insert([
      {
        archivo_id: archivoId,
        publicacion_id: publicacionId,
        tamanio_px: tamanioPx,
        url_almacenamiento: `/api/contenido/archivo/${archivoId}`,
        es_principal: esPrincipal,
      },
    ]);
  }

  return {
    exito: true,
    archivo_id: uid,
    nombre_original: file.name,
    mime_real: validacion.mime_real!,
    tamanio_bytes: file.size,
    hash_sha256: validacion.hash_sha256,
    url: `/api/contenido/archivo/${uid}`,
    variante_urls: esPrincipal
      ? {
          principal: `/api/contenido/archivo/${uid}?tipo=principal`,
          webp_480: `/api/contenido/archivo/${uid}?variante=480`,
          webp_1200: `/api/contenido/archivo/${uid}?variante=1200`,
          webp_1920: `/api/contenido/archivo/${uid}?variante=1920`,
        }
      : undefined,
  };
}