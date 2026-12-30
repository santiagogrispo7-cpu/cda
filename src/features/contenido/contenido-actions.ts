"use server";

import { revalidatePath } from "next/cache";
import { requerirGestionContenido } from "@/lib/auth/require-admin";
import { extractFieldErrors } from "@/lib/validation/field-errors";
import type { PublicacionAdmin } from "@/types/contenido";
import {
  MENSAJES_CONTENIDO,
  actualizarContenidoSchema,
  contenidoInputSchema,
  despublicarContenidoSchema,
  publicarContenidoSchema,
  type CampoContenidoFormulario,
} from "./contenido-schema";
import {
  MENSAJE_ERROR_GENERAL_CONTENIDO,
  actualizarContenido,
  crearContenido,
  despublicarContenido,
  publicarContenido,
} from "./contenido-service";

export type ContenidoMutationActionState =
  | { ok: true; message: string; publicacion: PublicacionAdmin }
  | {
      ok: false;
      message: string;
      fieldErrors?: Partial<Record<CampoContenidoFormulario, string>>;
    };

function leerTexto(formData: FormData, campo: string): string {
  const value = formData.get(campo);
  return typeof value === "string" ? value : "";
}

function leerCamposContenido(formData: FormData) {
  return {
    tipo: leerTexto(formData, "tipo"),
    titulo: leerTexto(formData, "titulo"),
    resumen: leerTexto(formData, "resumen"),
    cuerpo: leerTexto(formData, "cuerpo"),
    fecha_evento: leerTexto(formData, "fecha_evento"),
    hora_evento: leerTexto(formData, "hora_evento"),
    lugar: leerTexto(formData, "lugar"),
    enlace_externo: leerTexto(formData, "enlace_externo"),
  };
}

function mensajeValidacion(fieldErrors: Partial<Record<CampoContenidoFormulario, string>>): string {
  return (
    fieldErrors.tipo ??
    fieldErrors.titulo ??
    fieldErrors.resumen ??
    fieldErrors.cuerpo ??
    fieldErrors.fecha_evento ??
    fieldErrors.hora_evento ??
    fieldErrors.lugar ??
    fieldErrors.enlace_externo ??
    fieldErrors.publicado_hasta ??
    fieldErrors.id ??
    MENSAJES_CONTENIDO.revisarDatos
  );
}

function revalidarContenido() {
  revalidatePath("/admin/contenido");
  revalidatePath("/inicio");
}

export async function crearContenidoAction(
  formData: FormData,
): Promise<ContenidoMutationActionState> {
  const acceso = await requerirGestionContenido();
  if (!acceso.ok) return { ok: false, message: acceso.error };

  const datos = leerCamposContenido(formData);
  const parsed = contenidoInputSchema.safeParse(datos);
  if (!parsed.success) {
    const fieldErrors = extractFieldErrors<CampoContenidoFormulario>(parsed.error);
    return { ok: false, message: mensajeValidacion(fieldErrors), fieldErrors };
  }

  try {
    const resultado = await crearContenido(parsed.data);
    if (!resultado.ok) {
      return {
        ok: false,
        message: resultado.error,
        fieldErrors: resultado.fieldErrors as
          Partial<Record<CampoContenidoFormulario, string>> | undefined,
      };
    }

    revalidarContenido();
    return {
      ok: true,
      message: "Publicación creada como borrador.",
      publicacion: resultado.data,
    };
  } catch {
    console.error("Error inesperado al crear una publicación de contenido.");
    return { ok: false, message: MENSAJE_ERROR_GENERAL_CONTENIDO };
  }
}

export async function actualizarContenidoAction(
  formData: FormData,
): Promise<ContenidoMutationActionState> {
  const acceso = await requerirGestionContenido();
  if (!acceso.ok) return { ok: false, message: acceso.error };

  const datos = {
    id: leerTexto(formData, "id"),
    ...leerCamposContenido(formData),
    ...(formData.has("publicado_hasta")
      ? { publicado_hasta: leerTexto(formData, "publicado_hasta") }
      : {}),
  };
  const parsed = actualizarContenidoSchema.safeParse(datos);
  if (!parsed.success) {
    const fieldErrors = extractFieldErrors<CampoContenidoFormulario>(parsed.error);
    return { ok: false, message: mensajeValidacion(fieldErrors), fieldErrors };
  }

  try {
    const resultado = await actualizarContenido(parsed.data);
    if (!resultado.ok) {
      return {
        ok: false,
        message: resultado.error,
        fieldErrors: resultado.fieldErrors as
          Partial<Record<CampoContenidoFormulario, string>> | undefined,
      };
    }

    revalidarContenido();
    return {
      ok: true,
      message: "Cambios guardados.",
      publicacion: resultado.data,
    };
  } catch {
    console.error("Error inesperado al actualizar una publicación de contenido.");
    return { ok: false, message: MENSAJE_ERROR_GENERAL_CONTENIDO };
  }
}

export async function publicarContenidoAction(
  formData: FormData,
): Promise<ContenidoMutationActionState> {
  const acceso = await requerirGestionContenido();
  if (!acceso.ok) return { ok: false, message: acceso.error };

  const datos = {
    id: leerTexto(formData, "id"),
    ...(formData.has("publicado_hasta")
      ? { publicado_hasta: leerTexto(formData, "publicado_hasta") }
      : {}),
  };
  const parsed = publicarContenidoSchema.safeParse(datos);
  if (!parsed.success) {
    const fieldErrors = extractFieldErrors<CampoContenidoFormulario>(parsed.error);
    return { ok: false, message: mensajeValidacion(fieldErrors), fieldErrors };
  }

  try {
    const resultado = await publicarContenido(parsed.data);
    if (!resultado.ok) {
      return {
        ok: false,
        message: resultado.error,
        fieldErrors: resultado.fieldErrors as
          Partial<Record<CampoContenidoFormulario, string>> | undefined,
      };
    }

    revalidarContenido();
    return {
      ok: true,
      message: "Publicación publicada. Ya está visible en el inicio.",
      publicacion: resultado.data,
    };
  } catch {
    console.error("Error inesperado al publicar una publicación de contenido.");
    return { ok: false, message: MENSAJE_ERROR_GENERAL_CONTENIDO };
  }
}

export async function despublicarContenidoAction(
  formData: FormData,
): Promise<ContenidoMutationActionState> {
  const acceso = await requerirGestionContenido();
  if (!acceso.ok) return { ok: false, message: acceso.error };

  const parsed = despublicarContenidoSchema.safeParse({ id: leerTexto(formData, "id") });
  if (!parsed.success) {
    const fieldErrors = extractFieldErrors<CampoContenidoFormulario>(parsed.error);
    return { ok: false, message: mensajeValidacion(fieldErrors), fieldErrors };
  }

  try {
    const resultado = await despublicarContenido(parsed.data);
    if (!resultado.ok) {
      return {
        ok: false,
        message: resultado.error,
        fieldErrors: resultado.fieldErrors as
          Partial<Record<CampoContenidoFormulario, string>> | undefined,
      };
    }

    revalidarContenido();
    return {
      ok: true,
      message: "Publicación despublicada. Ahora es un borrador y no se muestra en el inicio.",
      publicacion: resultado.data,
    };
  } catch {
    console.error("Error inesperado al despublicar una publicación de contenido.");
    return { ok: false, message: MENSAJE_ERROR_GENERAL_CONTENIDO };
  }
}
