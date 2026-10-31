// src/utils/notificaciones.ts
import type { EstadoNotificaciones, MensajeNotificacion } from "@/types/notificaciones";

export const CLAVE_ESTADO = "techfeed:notificaciones:v1";
export const VIGENCIA_ACTIVA_MS = 24 * 60 * 60 * 1000;
export const MAX_TITULOS = 3;
export const MAX_CARACTERES_TITULO = 90;
export const EPOCH = "1970-01-01T00:00:00.000Z";
export const CANAL_ANDROID = "noticias";

export function estadoInicial(): EstadoNotificaciones {
  return {
    version: 1,
    vistas_hasta: null,
    activa: null,
  };
}

export function esActiva(estado: EstadoNotificaciones, ahoraMs: number = Date.now()): boolean {
  if (!estado.activa || !estado.activa.enviada_at) {
    return false;
  }
  const enviadaMs = Date.parse(estado.activa.enviada_at);
  if (Number.isNaN(enviadaMs)) {
    return false;
  }
  return ahoraMs - enviadaMs < VIGENCIA_ACTIVA_MS;
}

export function normalizarTitulo(titulo: string): string {
  if (!titulo) return "";
  let t = titulo.replace(/\s+/g, " ").trim();
  if (t.length > MAX_CARACTERES_TITULO) {
    t = t.slice(0, MAX_CARACTERES_TITULO).trimEnd() + "…";
  }
  return t;
}

export function construirMensaje(total: number, titulos: string[]): MensajeNotificacion {
  const title = total === 1 ? "1 noticia nueva" : `${total} noticias nuevas`;
  if (!titulos || titulos.length === 0) {
    return {
      title,
      body: "Abre Noticias para verlas.",
      data: { url: "/feed" },
    };
  }

  const normalizados = titulos
    .map((t) => normalizarTitulo(t))
    .filter((t) => t.length > 0)
    .slice(0, MAX_TITULOS);

  const lineas: string[] = [];
  for (let i = 0; i < normalizados.length; i++) {
    lineas.push(normalizados[i]);
  }
  if (total > MAX_TITULOS) {
    lineas.push(`+${total - MAX_TITULOS} más`);
  }

  if (lineas.length === 0) {
    return {
      title,
      body: "Abre Noticias para verlas.",
      data: { url: "/feed" },
    };
  }

  return {
    title,
    body: lineas.join("\n"),
    data: { url: "/feed" },
  };
}
