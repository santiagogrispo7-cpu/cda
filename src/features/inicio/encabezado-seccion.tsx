export type EncabezadoSeccionProps = {
  id: string;
  eyebrow: string;
  titulo: string;
  descripcion?: string;
};

/** Encabezado consistente para las secciones de la portada institucional. */
export function EncabezadoSeccion({ id, eyebrow, titulo, descripcion }: EncabezadoSeccionProps) {
  return (
    <div className="max-w-2xl">
      <p className="text-xs font-semibold tracking-[0.14em] text-brand-700 uppercase">{eyebrow}</p>
      <h2
        id={id}
        className="mt-1.5 font-display text-2xl leading-tight font-semibold tracking-tight text-ink sm:text-3xl"
      >
        {titulo}
      </h2>
      {descripcion ? (
        <p className="mt-2 text-sm leading-6 text-muted sm:text-base">{descripcion}</p>
      ) : null}
    </div>
  );
}
