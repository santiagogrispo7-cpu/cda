import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EventoContenidoAdmin, PublicacionAdmin } from "@/types/contenido";
import { AdminContenidoPanel } from "./admin-contenido-panel";

const { refreshMock, crearMock, actualizarMock, publicarMock, despublicarMock } = vi.hoisted(
  () => ({
    refreshMock: vi.fn(),
    crearMock: vi.fn(),
    actualizarMock: vi.fn(),
    publicarMock: vi.fn(),
    despublicarMock: vi.fn(),
  }),
);

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock }),
}));

vi.mock("./contenido-actions", () => ({
  crearContenidoAction: crearMock,
  actualizarContenidoAction: actualizarMock,
  publicarContenidoAction: publicarMock,
  despublicarContenidoAction: despublicarMock,
}));

const PUBLICACION_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const PUBLICACION_EVENTO_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ADMIN_ID = "10000000-0000-4000-8000-000000000003";

function publicacion(overrides: Partial<PublicacionAdmin> = {}): PublicacionAdmin {
  return {
    id: PUBLICACION_ID,
    tipo: "noticia",
    titulo: "Noticia existente",
    resumen: "Resumen existente.",
    cuerpo: "Cuerpo existente.",
    estado: "borrador",
    publicado_en: null,
    publicado_hasta: null,
    fecha_evento: null,
    hora_evento: null,
    lugar: null,
    enlace_externo: null,
    creado_por: ADMIN_ID,
    creado_en: "2026-12-20T12:00:00.000Z",
    actualizado_por: ADMIN_ID,
    actualizado_en: "2026-12-20T12:30:00.000Z",
    ...overrides,
  };
}

const EVENTO_HISTORIAL: EventoContenidoAdmin = {
  id: "1",
  publicacion_id: PUBLICACION_ID,
  accion: "publicado",
  actor_user_id: ADMIN_ID,
  detalle: { tipo: "noticia", campos: ["titulo"] },
  creado_en: "2026-12-20T12:30:00.000Z",
};

function renderPanel(
  opciones: {
    publicaciones?: PublicacionAdmin[];
    historial?: Record<string, EventoContenidoAdmin[]>;
    seccion?: "noticias" | "eventos" | "fiestas" | "publicidades" | "novedades";
    estadoFiltro?: "borrador" | "publicado" | null;
    errorCarga?: string | null;
    errorHistorial?: string | null;
  } = {},
) {
  return render(
    <AdminContenidoPanel
      seccion={opciones.seccion ?? "noticias"}
      estadoFiltro={opciones.estadoFiltro ?? null}
      publicacionesIniciales={opciones.publicaciones ?? []}
      historialInicial={opciones.historial ?? {}}
      errorCarga={opciones.errorCarga ?? null}
      errorHistorial={opciones.errorHistorial ?? null}
    />,
  );
}

function completarFormulario(campos: { titulo?: string; resumen?: string; cuerpo?: string }) {
  if (campos.titulo !== undefined) {
    fireEvent.change(screen.getByLabelText("Título"), { target: { value: campos.titulo } });
  }
  if (campos.resumen !== undefined) {
    fireEvent.change(screen.getByLabelText("Resumen"), { target: { value: campos.resumen } });
  }
  if (campos.cuerpo !== undefined) {
    fireEvent.change(screen.getByLabelText("Cuerpo"), { target: { value: campos.cuerpo } });
  }
}

describe("AdminContenidoPanel", () => {
  beforeEach(() => {
    refreshMock.mockReset();
    crearMock.mockReset();
    actualizarMock.mockReset();
    publicarMock.mockReset();
    despublicarMock.mockReset();
  });

  it("muestra el estado vacío y abre el formulario de alta con campos según el tipo", () => {
    renderPanel();

    expect(screen.getByText("No hay publicaciones en Noticias")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Nueva publicación" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Nueva publicación" }));

    expect(screen.getByRole("heading", { name: "Nueva publicación" })).toBeInTheDocument();
    const tipo = screen.getByLabelText("Tipo de contenido");
    expect(tipo).toHaveValue("noticia");
    expect(screen.queryByLabelText("Fecha del evento")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Enlace externo (opcional)")).not.toBeInTheDocument();

    fireEvent.change(tipo, { target: { value: "evento" } });
    expect(screen.getByLabelText("Fecha del evento")).toBeInTheDocument();
    expect(screen.getByLabelText("Hora del evento (opcional)")).toBeInTheDocument();
    expect(screen.getByLabelText("Lugar (opcional)")).toBeInTheDocument();
    expect(screen.queryByLabelText("Enlace externo (opcional)")).not.toBeInTheDocument();

    fireEvent.change(tipo, { target: { value: "fiesta" } });
    expect(screen.getByText("Datos de la fiesta")).toBeInTheDocument();
    expect(screen.getByLabelText("Fecha del evento")).toBeInTheDocument();

    fireEvent.change(tipo, { target: { value: "publicidad" } });
    expect(screen.getByLabelText("Enlace externo (opcional)")).toBeInTheDocument();
    expect(screen.queryByLabelText("Fecha del evento")).not.toBeInTheDocument();
  });

  it("valida en el cliente y muestra errores por campo sin llamar al servidor", async () => {
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Nueva publicación" }));

    fireEvent.click(screen.getByRole("button", { name: "Guardar como borrador" }));

    expect(await screen.findByText("El título es obligatorio.")).toBeInTheDocument();
    expect(screen.getByText("El resumen es obligatorio.")).toBeInTheDocument();
    expect(screen.getByText("El cuerpo es obligatorio.")).toBeInTheDocument();
    expect(crearMock).not.toHaveBeenCalled();
    expect(refreshMock).not.toHaveBeenCalled();
  });

  it("crea un borrador, actualiza la lista y refresca la vista", async () => {
    const creada = publicacion({ titulo: "Noticia nueva", resumen: "Resumen nuevo." });
    crearMock.mockResolvedValue({
      ok: true,
      message: "Publicación creada como borrador.",
      publicacion: creada,
    });

    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Nueva publicación" }));
    completarFormulario({
      titulo: "Noticia nueva",
      resumen: "Resumen nuevo.",
      cuerpo: "Cuerpo nuevo.",
    });

    fireEvent.click(screen.getByRole("button", { name: "Guardar como borrador" }));

    await waitFor(() => {
      expect(crearMock).toHaveBeenCalledTimes(1);
    });
    const formData = crearMock.mock.calls[0]?.[0] as FormData;
    expect(formData.get("tipo")).toBe("noticia");
    expect(formData.get("titulo")).toBe("Noticia nueva");
    expect(formData.get("resumen")).toBe("Resumen nuevo.");
    expect(formData.get("cuerpo")).toBe("Cuerpo nuevo.");
    expect(formData.has("id")).toBe(false);

    expect(
      await screen.findByRole("heading", { level: 3, name: "Noticia nueva" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Publicación creada como borrador.")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Nueva publicación" })).not.toBeInTheDocument();
    expect(refreshMock).toHaveBeenCalledTimes(1);
  });

  it("deshabilita el envío mientras se guarda y evita dobles envíos", async () => {
    let resolver: (valor: unknown) => void = () => {};
    crearMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolver = resolve;
        }),
    );

    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Nueva publicación" }));
    completarFormulario({ titulo: "Noticia", resumen: "Resumen", cuerpo: "Cuerpo" });
    fireEvent.click(screen.getByRole("button", { name: "Guardar como borrador" }));

    const guardando = await screen.findByRole("button", { name: "Guardando..." });
    expect(guardando).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled();
    fireEvent.click(guardando);
    expect(crearMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolver({
        ok: true,
        message: "Publicación creada como borrador.",
        publicacion: publicacion(),
      });
    });
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Guardando..." })).not.toBeInTheDocument();
    });
  });

  it("muestra el error del servidor en el alta sin cerrar el formulario", async () => {
    crearMock.mockResolvedValue({
      ok: false,
      message: "El título admite hasta 200 caracteres.",
      fieldErrors: { titulo: "El título admite hasta 200 caracteres." },
    });

    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Nueva publicación" }));
    completarFormulario({ titulo: "Título", resumen: "Resumen", cuerpo: "Cuerpo" });
    fireEvent.click(screen.getByRole("button", { name: "Guardar como borrador" }));

    expect(
      (await screen.findAllByText("El título admite hasta 200 caracteres.")).length,
    ).toBeGreaterThan(0);
    expect(screen.getByRole("heading", { name: "Nueva publicación" })).toBeInTheDocument();
    expect(refreshMock).not.toHaveBeenCalled();
  });

  it("edita una publicación existente con sus valores precargados", async () => {
    const existente = publicacion();
    const actualizada = publicacion({
      titulo: "Título actualizado",
      resumen: "Resumen actualizado.",
      actualizado_en: "2026-12-21T12:00:00.000Z",
    });
    actualizarMock.mockResolvedValue({
      ok: true,
      message: "Cambios guardados.",
      publicacion: actualizada,
    });

    renderPanel({ publicaciones: [existente] });

    fireEvent.click(screen.getByRole("button", { name: "Editar" }));

    expect(screen.getByRole("heading", { name: "Editar publicación" })).toBeInTheDocument();
    expect(screen.getByLabelText("Título")).toHaveValue("Noticia existente");
    expect(screen.getByLabelText("Resumen")).toHaveValue("Resumen existente.");
    expect(screen.getByLabelText("Cuerpo")).toHaveValue("Cuerpo existente.");
    expect(screen.queryByLabelText("Fecha de finalización (opcional)")).not.toBeInTheDocument();

    completarFormulario({
      titulo: "Título actualizado",
      resumen: "Resumen actualizado.",
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));

    await waitFor(() => {
      expect(actualizarMock).toHaveBeenCalledTimes(1);
    });
    const formData = actualizarMock.mock.calls[0]?.[0] as FormData;
    expect(formData.get("id")).toBe(PUBLICACION_ID);
    expect(formData.get("titulo")).toBe("Título actualizado");
    expect(formData.get("resumen")).toBe("Resumen actualizado.");
    expect(formData.has("publicado_hasta")).toBe(false);

    expect(
      await screen.findByRole("heading", { level: 3, name: "Título actualizado" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Cambios guardados.")).toBeInTheDocument();
    expect(refreshMock).toHaveBeenCalledTimes(1);
  });

  it("permite cancelar la edición sin llamar al servidor", () => {
    renderPanel({ publicaciones: [publicacion()] });

    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(screen.queryByRole("heading", { name: "Editar publicación" })).not.toBeInTheDocument();
    expect(actualizarMock).not.toHaveBeenCalled();
  });

  it("publica con confirmación explícita y fecha de finalización opcional", async () => {
    const borrador = publicacion();
    const publicada = publicacion({
      estado: "publicado",
      publicado_en: "2026-12-21T12:00:00.000Z",
      publicado_hasta: "2027-01-01T00:00:00.000Z",
      actualizado_en: "2026-12-21T12:00:00.000Z",
    });
    publicarMock.mockResolvedValue({
      ok: true,
      message: "Publicación publicada. Ya está visible en el inicio.",
      publicacion: publicada,
    });

    renderPanel({ publicaciones: [borrador] });

    fireEvent.click(screen.getByRole("button", { name: "Publicar" }));

    const dialogo = screen.getByRole("alertdialog", { name: "¿Publicar «Noticia existente»?" });
    expect(
      within(dialogo).getByText(
        "La publicación se mostrará en el inicio para todas las personas mientras esté vigente.",
      ),
    ).toBeInTheDocument();

    fireEvent.change(within(dialogo).getByLabelText("Fecha de finalización (opcional)"), {
      target: { value: "2026-12-31T21:00" },
    });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Sí, publicar" }));

    await waitFor(() => {
      expect(publicarMock).toHaveBeenCalledTimes(1);
    });
    const formData = publicarMock.mock.calls[0]?.[0] as FormData;
    expect(formData.get("id")).toBe(PUBLICACION_ID);
    expect(formData.get("publicado_hasta")).toBe("2026-12-31T21:00");

    expect((await screen.findAllByText("Publicada")).length).toBeGreaterThan(0);
    expect(
      screen.getByText("Publicación publicada. Ya está visible en el inicio."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Despublicar" })).toBeInTheDocument();
    expect(screen.getByText("Finaliza")).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(refreshMock).toHaveBeenCalledTimes(1);
  });

  it("publica sin enviar fecha de finalización cuando se deja vacía", async () => {
    publicarMock.mockResolvedValue({
      ok: true,
      message: "Publicación publicada. Ya está visible en el inicio.",
      publicacion: publicacion({
        estado: "publicado",
        publicado_en: "2026-12-21T12:00:00.000Z",
      }),
    });

    renderPanel({ publicaciones: [publicacion()] });
    fireEvent.click(screen.getByRole("button", { name: "Publicar" }));
    fireEvent.click(screen.getByRole("button", { name: "Sí, publicar" }));

    await waitFor(() => {
      expect(publicarMock).toHaveBeenCalledTimes(1);
    });
    const formData = publicarMock.mock.calls[0]?.[0] as FormData;
    expect(formData.has("publicado_hasta")).toBe(false);
    expect(refreshMock).toHaveBeenCalledTimes(1);
  });

  it("quita la publicación de la vista filtrada al publicar un borrador", async () => {
    publicarMock.mockResolvedValue({
      ok: true,
      message: "Publicación publicada. Ya está visible en el inicio.",
      publicacion: publicacion({
        estado: "publicado",
        publicado_en: "2026-12-21T12:00:00.000Z",
      }),
    });

    renderPanel({ publicaciones: [publicacion()], estadoFiltro: "borrador" });
    fireEvent.click(screen.getByRole("button", { name: "Publicar" }));
    fireEvent.click(screen.getByRole("button", { name: "Sí, publicar" }));

    expect(
      await screen.findByText(
        "No hay publicaciones con el estado seleccionado. Probá cambiar el filtro.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { level: 3, name: "Noticia existente" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver todas" })).toHaveAttribute(
      "href",
      "/admin/contenido?section=noticias",
    );
  });

  it("muestra errores de la RPC al publicar y mantiene la confirmación abierta", async () => {
    publicarMock.mockResolvedValue({
      ok: false,
      message: "La fecha de finalización debe ser posterior al momento actual.",
      fieldErrors: {
        publicado_hasta: "La fecha de finalización debe ser posterior al momento actual.",
      },
    });

    renderPanel({ publicaciones: [publicacion()] });
    fireEvent.click(screen.getByRole("button", { name: "Publicar" }));
    fireEvent.change(screen.getByLabelText("Fecha de finalización (opcional)"), {
      target: { value: "2026-12-31T21:00" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sí, publicar" }));

    expect(
      await screen.findAllByText("La fecha de finalización debe ser posterior al momento actual."),
    ).not.toHaveLength(0);
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(refreshMock).not.toHaveBeenCalled();
  });

  it("despublica con confirmación y actualiza la publicación a borrador", async () => {
    const publicada = publicacion({
      estado: "publicado",
      publicado_en: "2026-12-20T12:00:00.000Z",
    });
    despublicarMock.mockResolvedValue({
      ok: true,
      message: "Publicación despublicada. Ahora es un borrador y no se muestra en el inicio.",
      publicacion: publicacion({
        estado: "borrador",
        publicado_en: null,
        actualizado_en: "2026-12-21T12:00:00.000Z",
      }),
    });

    renderPanel({ publicaciones: [publicada] });

    fireEvent.click(screen.getByRole("button", { name: "Despublicar" }));

    const dialogo = screen.getByRole("alertdialog", {
      name: "¿Despublicar «Noticia existente»?",
    });
    expect(
      within(dialogo).queryByLabelText("Fecha de finalización (opcional)"),
    ).not.toBeInTheDocument();
    fireEvent.click(within(dialogo).getByRole("button", { name: "Sí, despublicar" }));

    await waitFor(() => {
      expect(despublicarMock).toHaveBeenCalledTimes(1);
    });
    const formData = despublicarMock.mock.calls[0]?.[0] as FormData;
    expect(formData.get("id")).toBe(PUBLICACION_ID);

    expect(await screen.findByText("Borrador")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publicar" })).toBeInTheDocument();
    expect(
      screen.getByText(
        "Publicación despublicada. Ahora es un borrador y no se muestra en el inicio.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(refreshMock).toHaveBeenCalledTimes(1);
  });

  it("permite cancelar la confirmación de publicación", () => {
    renderPanel({ publicaciones: [publicacion()] });

    fireEvent.click(screen.getByRole("button", { name: "Publicar" }));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(publicarMock).not.toHaveBeenCalled();
  });

  it("muestra el historial de auditoría con acción, detalle, actor y fecha", () => {
    renderPanel({
      publicaciones: [publicacion()],
      historial: { [PUBLICACION_ID]: [EVENTO_HISTORIAL] },
    });

    const resumenHistorial = screen.getByText("Historial de cambios (1)");
    const historial = resumenHistorial.closest("details");
    expect(historial).not.toBeNull();
    if (!historial) return;

    expect(within(historial).getByText("Publicación")).toBeInTheDocument();
    expect(within(historial).getByText("Campos: Título · Tipo: Noticia")).toBeInTheDocument();
    expect(within(historial).getByText(ADMIN_ID)).toBeInTheDocument();
    expect(within(historial).getByText(/20\/12\/2026/)).toBeInTheDocument();
  });

  it("muestra los datos específicos de eventos y publicidades", () => {
    const evento = publicacion({
      id: PUBLICACION_EVENTO_ID,
      tipo: "evento",
      titulo: "Evento del club",
      fecha_evento: "2026-12-31",
      hora_evento: "19:30",
      lugar: "Sede del club",
    });
    renderPanel({ publicaciones: [evento], seccion: "eventos" });

    expect(screen.getByText("Fecha del evento")).toBeInTheDocument();
    const fechaEvento = screen.getByText("Fecha del evento").closest("div")?.querySelector("dd");
    expect(fechaEvento).toHaveTextContent("31/12/2026 · 19:30");
    expect(screen.getByText("Lugar")).toBeInTheDocument();
    expect(screen.getByText("Sede del club")).toBeInTheDocument();
    expect(screen.getByText("Evento", { selector: "span" })).toBeInTheDocument();
  });

  it("muestra error de carga sin renderizar la lista", () => {
    renderPanel({ errorCarga: "No pudimos cargar las publicaciones." });

    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos cargar las publicaciones.");
    expect(screen.queryByRole("button", { name: "Nueva publicación" })).not.toBeInTheDocument();
  });

  it("muestra el error de historial junto a la lista de publicaciones", () => {
    renderPanel({
      publicaciones: [publicacion()],
      errorHistorial: "No pudimos cargar el historial de cambios.",
    });

    expect(
      screen.getByRole("heading", { level: 3, name: "Noticia existente" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "No pudimos cargar el historial de cambios.",
    );
  });

  it("se adapta a la sección de fiestas y publicidades", () => {
    const fiesta = publicacion({
      tipo: "fiesta",
      titulo: "Fiesta del club",
      fecha_evento: "2026-12-31",
    });
    const { rerender } = renderPanel({ publicaciones: [fiesta], seccion: "fiestas" });
    expect(screen.getByRole("heading", { name: "Publicaciones de Fiestas" })).toBeInTheDocument();
    expect(screen.getByText("Fiesta", { selector: "span" })).toBeInTheDocument();

    rerender(
      <AdminContenidoPanel
        key="publicidades-todos"
        seccion="publicidades"
        estadoFiltro={null}
        publicacionesIniciales={[
          publicacion({
            tipo: "publicidad",
            titulo: "Auspiciante",
            enlace_externo: "https://example.org",
          }),
        ]}
        historialInicial={{}}
      />,
    );
    expect(
      screen.getByRole("heading", { name: "Publicaciones de Publicidades" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Enlace externo")).toBeInTheDocument();
    expect(screen.getByText("https://example.org")).toBeInTheDocument();
  });
});
