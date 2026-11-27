export type IdiomaContenido = "es" | "en";

export const IDIOMA_CONTENIDO_DEFAULT: IdiomaContenido = "es";
export const IDIOMA_CONTENIDO_STORAGE_KEY = "techfeed:idioma-contenido";

export function esIdiomaContenido(valor: unknown): valor is IdiomaContenido {
  return valor === "es" || valor === "en";
}

export function normalizarIdiomaContenido(valor: unknown): IdiomaContenido {
  return esIdiomaContenido(valor) ? valor : IDIOMA_CONTENIDO_DEFAULT;
}
