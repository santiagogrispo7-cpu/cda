/** Página 1 por defecto; ignora valores inválidos, negativos o no numéricos. */
export function interpretarPagina(valor: string | string[] | undefined): number {
  const raw = Array.isArray(valor) ? valor[0] : valor;
  if (!raw || !/^\d+$/.test(raw.trim())) return 1;

  const numero = Number(raw.trim());
  return Number.isSafeInteger(numero) && numero >= 1 && numero <= 100_000 ? numero : 1;
}

export function rangoPagina(pagina: number, porPagina: number): { desde: number; hasta: number } {
  const desde = (pagina - 1) * porPagina;
  return { desde, hasta: desde + porPagina - 1 };
}

export function calcularTotalPaginas(total: number, porPagina: number): number {
  if (!Number.isSafeInteger(total) || total <= 0 || porPagina <= 0) return 0;
  return Math.ceil(total / porPagina);
}
