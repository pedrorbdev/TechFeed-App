import type { IdiomaContenido } from "@/types/idioma-contenido";

type NewsRecord = Record<string, unknown> | null | undefined;

function texto(valor: unknown): string | null {
  if (typeof valor !== "string") return null;
  const limpio = valor.trim();
  return limpio ? limpio : null;
}

function primero(...valores: unknown[]): string | null {
  for (const valor of valores) {
    const v = texto(valor);
    if (v) return v;
  }
  return null;
}

export function getTituloNoticia(
  item: NewsRecord,
  idioma: IdiomaContenido,
): string {
  if (!item) return "Sin título";

  const tituloEs = primero(
    item.titulo_es,
    item.headline_es,
  );
  const tituloOriginal = primero(
    item.title,
    item.titulo,
    item.name,
    item.nombre,
    item.headline,
    item.titular,
  );

  const titulo =
    idioma === "en"
      ? primero(tituloOriginal, tituloEs)
      : primero(tituloEs, tituloOriginal);

  if (titulo) return titulo;

  const id = item.id;
  if (typeof id === "string" || typeof id === "number") {
    return `Noticia ${id}`;
  }

  return "Sin título";
}

export function getResumenNoticia(
  item: NewsRecord,
  idioma: IdiomaContenido,
): string {
  if (!item) return "";

  const resumenEs = primero(item.resumen_es);
  const resumenOriginal = primero(
    item.summary,
    item.resumen,
    item.description,
    item.descripcion,
  );

  return (
    (idioma === "en"
      ? primero(resumenOriginal, resumenEs)
      : primero(resumenEs, resumenOriginal)) ?? ""
  );
}

export function getContenidoNoticia(
  item: NewsRecord,
  idioma: IdiomaContenido,
): string {
  if (!item) return "";

  const contenidoEs = primero(item.contenido_es);
  const contenidoOriginal = primero(item.contenido, item.content, item.body);
  const resumen = getResumenNoticia(item, idioma);

  const contenido =
    idioma === "en"
      ? primero(contenidoOriginal, contenidoEs)
      : primero(contenidoEs, contenidoOriginal);

  return contenido ?? resumen;
}
