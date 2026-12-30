import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  SeccionEventos,
  SeccionFiestas,
  SeccionNoticias,
  SeccionNovedades,
  SeccionPublicidades,
} from "./secciones-institucionales";

const noticiaBase = {
  id: "noticia-1",
  titulo: "Noticia de prueba",
  resumen: "Resumen de prueba para la tarjeta.",
  cuerpo: "Cuerpo completo de la noticia en texto plano.",
  fecha: "2026-12-20T12:00:00.000Z",
};

describe("SeccionNoticias", () => {
  it("muestra tarjetas sin imágenes con título, fecha, resumen y cuerpo desplegable", () => {
    const { container } = render(<SeccionNoticias noticias={[noticiaBase]} />);

    expect(screen.getByRole("heading", { level: 2, name: "Últimas noticias" })).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 3, name: "Noticia de prueba" }),
    ).toBeInTheDocument();
    expect(screen.getByText("20/12/2026")).toHaveAttribute("datetime", "2026-12-20T12:00:00.000Z");
    expect(screen.getByText("Resumen de prueba para la tarjeta.")).toBeInTheDocument();
    expect(screen.getByText("Leer más")).toBeInTheDocument();
    expect(screen.getByText("Cuerpo completo de la noticia en texto plano.")).toBeInTheDocument();
    expect(container.querySelector("img")).toBeNull();
  });

  it("muestra el cuerpo como texto plano seguro sin interpretar HTML", () => {
    const { container } = render(
      <SeccionNoticias
        noticias={[
          {
            ...noticiaBase,
            cuerpo: "<script>alert(1)</script> texto seguro",
          },
        ]}
      />,
    );

    expect(container.querySelector("script")).toBeNull();
    expect(screen.getByText("<script>alert(1)</script> texto seguro")).toBeInTheDocument();
  });

  it("muestra un estado vacío cuando no hay noticias", () => {
    render(<SeccionNoticias noticias={[]} />);

    expect(screen.getByText("Todavía no hay noticias publicadas")).toBeInTheDocument();
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
  });
});

describe("SeccionEventos", () => {
  it("muestra los eventos con fecha, hora, lugar, resumen y cuerpo", () => {
    render(
      <SeccionEventos
        eventos={[
          {
            id: "evento-1",
            titulo: "Evento de prueba",
            resumen: "Resumen de prueba del evento.",
            cuerpo: "Cuerpo de prueba del evento.",
            fecha: "2026-12-21",
            hora: "19:00",
            lugar: "Sede del club",
          },
        ]}
      />,
    );

    expect(screen.getByRole("heading", { level: 2, name: "Próximos eventos" })).toBeInTheDocument();
    expect(screen.getByText("21/12/2026")).toHaveAttribute("datetime", "2026-12-21");
    expect(screen.getByText(/19:00/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Evento de prueba" })).toBeInTheDocument();
    expect(screen.getByText("Sede del club")).toBeInTheDocument();
    expect(screen.getByText("Resumen de prueba del evento.")).toBeInTheDocument();
    expect(screen.getByText("Cuerpo de prueba del evento.")).toBeInTheDocument();
  });

  it("muestra un estado vacío cuando no hay eventos", () => {
    render(<SeccionEventos eventos={[]} />);

    expect(screen.getByText("Todavía no hay eventos publicados")).toBeInTheDocument();
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
  });
});

describe("SeccionFiestas", () => {
  it("muestra las fiestas con fecha, hora, lugar, resumen y cuerpo", () => {
    render(
      <SeccionFiestas
        fiestas={[
          {
            id: "fiesta-1",
            titulo: "Fiesta de fin de año",
            resumen: "Resumen de la fiesta.",
            cuerpo: "Cuerpo de la fiesta.",
            fecha: "2026-12-31",
            hora: "21:00",
            lugar: "Salón del club",
          },
        ]}
      />,
    );

    expect(screen.getByRole("heading", { level: 2, name: "Fiestas del club" })).toBeInTheDocument();
    expect(screen.getByText("31/12/2026")).toHaveAttribute("datetime", "2026-12-31");
    expect(screen.getByText(/21:00/)).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 3, name: "Fiesta de fin de año" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Salón del club")).toBeInTheDocument();
    expect(screen.getByText("Resumen de la fiesta.")).toBeInTheDocument();
    expect(screen.getByText("Cuerpo de la fiesta.")).toBeInTheDocument();
  });

  it("muestra un estado vacío cuando no hay fiestas", () => {
    render(<SeccionFiestas fiestas={[]} />);

    expect(screen.getByText("Todavía no hay fiestas publicadas")).toBeInTheDocument();
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
  });
});

describe("SeccionNovedades", () => {
  it("muestra las novedades con fecha, título, resumen y cuerpo", () => {
    render(
      <SeccionNovedades
        novedades={[
          {
            id: "novedad-1",
            titulo: "Novedad de prueba",
            resumen: "Resumen de prueba de la novedad.",
            cuerpo: "Cuerpo de prueba de la novedad.",
            fecha: "2026-12-18T12:00:00.000Z",
          },
        ]}
      />,
    );

    expect(screen.getByRole("heading", { level: 2, name: "Novedades" })).toBeInTheDocument();
    expect(screen.getByText("18/12/2026")).toHaveAttribute("datetime", "2026-12-18T12:00:00.000Z");
    expect(
      screen.getByRole("heading", { level: 3, name: "Novedad de prueba" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Resumen de prueba de la novedad.")).toBeInTheDocument();
    expect(screen.getByText("Cuerpo de prueba de la novedad.")).toBeInTheDocument();
  });

  it("muestra un estado vacío cuando no hay novedades", () => {
    render(<SeccionNovedades novedades={[]} />);

    expect(screen.getByText("Sin novedades por ahora")).toBeInTheDocument();
  });
});

describe("SeccionPublicidades", () => {
  it("muestra publicidades sin imágenes con resumen, cuerpo y enlace externo seguro", () => {
    const { container } = render(
      <SeccionPublicidades
        publicidades={[
          {
            id: "publicidad-1",
            titulo: "Publicidad de prueba",
            resumen: "Resumen de prueba de la publicidad.",
            cuerpo: "Cuerpo de prueba de la publicidad.",
            fecha: "2026-12-17T12:00:00.000Z",
            enlace: "https://example.org/auspiciante",
          },
        ]}
      />,
    );

    expect(screen.getByRole("heading", { level: 2, name: "Publicidades" })).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 3, name: "Publicidad de prueba" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Resumen de prueba de la publicidad.")).toBeInTheDocument();
    expect(screen.getByText("Cuerpo de prueba de la publicidad.")).toBeInTheDocument();
    expect(container.querySelector("img")).toBeNull();

    const enlace = screen.getByRole("link", { name: /conocer más/i });
    expect(enlace).toHaveAttribute("href", "https://example.org/auspiciante");
    expect(enlace).toHaveAttribute("target", "_blank");
    expect(enlace).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("no genera enlaces para publicidades con URLs inseguras", () => {
    const { container } = render(
      <SeccionPublicidades
        publicidades={[
          {
            id: "publicidad-2",
            titulo: "Publicidad sin enlace seguro",
            resumen: "Resumen de prueba.",
            cuerpo: "Cuerpo de prueba.",
            fecha: "2026-12-17T12:00:00.000Z",
            enlace: "javascript:alert(1)",
          },
        ]}
      />,
    );

    expect(screen.getByText("Publicidad sin enlace seguro")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(container.querySelector("a")).toBeNull();
  });

  it("muestra un estado vacío cuando no hay publicidades", () => {
    render(<SeccionPublicidades publicidades={[]} />);

    expect(screen.getByText("Sin publicidades por ahora")).toBeInTheDocument();
  });
});
