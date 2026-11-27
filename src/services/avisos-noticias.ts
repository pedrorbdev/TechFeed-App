// src/services/avisos-noticias.ts
import { Platform } from "react-native";

import { supabase } from "@/services/supabase";
import {
  cargarEstado,
  descartarNotificacionActiva,
  guardarEstado,
  mostrarNotificacion,
  tienePermisoCacheado,
} from "@/services/notificaciones";
import { obtenerIdiomaContenidoLocal } from "@/services/preferencia-idioma";
import { getTituloNoticia } from "@/utils/noticias-idioma";
import { construirMensaje, EPOCH, esActiva } from "@/utils/notificaciones";

function log(...args: any[]) {
  if (__DEV__) console.log("[avisos]", ...args);
}

function isWeb() {
  return Platform.OS === "web";
}

export async function revisarNoticiasNuevas(enFeed: boolean): Promise<void> {
  if (isWeb()) {
    log("web: skip");
    return;
  }
  if (!tienePermisoCacheado()) {
    log("sin permiso cacheado: skip");
    return;
  }
  try {
    let estado = await cargarEstado();
    // Si vistas_hasta null, inicializar con max created_at o EPOCH
    if (estado.vistas_hasta === null) {
      try {
        const { data, error } = await supabase
          .from("noticias")
          .select("created_at")
          .not("created_at", "is", null)
          .order("created_at", { ascending: false })
          .limit(1);
        if (error) {
          log("error obteniendo watermark inicial", error.message);
          return;
        }
        const max = data && data[0] && (data[0] as any).created_at ? (data[0] as any).created_at : EPOCH;
        estado = { ...estado, vistas_hasta: max, activa: null };
        await guardarEstado(estado);
        log("watermark inicializado", estado.vistas_hasta);
        return;
      } catch (e) {
        log("excepcion inicializando watermark", e);
        return;
      }
    }

    // Limpiar activa vencida
    if (estado.activa && !esActiva(estado)) {
      estado = { ...estado, activa: null };
      await guardarEstado(estado);
      log("activa vencida limpiada");
    }

    if (enFeed) {
      log("en feed: skip notificar");
      return;
    }

    if (esActiva(estado)) {
      log("hay activa vigente: skip");
      return;
    }

    // Buscar noticias nuevas
    try {
      const { data, error, count } = await supabase
        .from("noticias")
        .select("titulo, titulo_es, created_at", { count: "exact" })
        .not("created_at", "is", null)
        .gt("created_at", estado.vistas_hasta)
        .order("created_at", { ascending: false })
        .limit(3);
      if (error) {
        log("error consultando nuevas", error.message);
        return;
      }
      const total = count ?? (data ? data.length : 0);
      if (total === 0 || !data || data.length === 0) {
        log("sin nuevas noticias");
        return;
      }
      const idioma = await obtenerIdiomaContenidoLocal();
      const titulos = data
        .map((f: any) => getTituloNoticia(f, idioma))
        .filter(
          (t: string) =>
            typeof t === "string" && t.trim() !== "" && t !== "Sin título",
        );
      const mensaje = construirMensaje(total, titulos);
      await mostrarNotificacion(mensaje);
      estado = { ...estado, activa: { enviada_at: new Date().toISOString() } };
      await guardarEstado(estado);
      log("notificacion mostrada", { total, activa: estado.activa?.enviada_at });
      return;
    } catch (e) {
      log("excepcion consultando nuevas", e);
      return;
    }
  } catch (e) {
    log("excepcion revisarNoticiasNuevas", e);
    return;
  }
}

export async function marcarFeedVisto(maxCreatedAt: string): Promise<void> {
  if (isWeb()) {
    log("web: marcarFeedVisto skip");
    return;
  }
  try {
    const estado = await cargarEstado();
    const nuevoEstado = {
      ...estado,
      vistas_hasta: maxCreatedAt,
      activa: null,
    };
    await guardarEstado(nuevoEstado);
    await descartarNotificacionActiva();
    log("feed marcado visto", { vistas_hasta: maxCreatedAt });
  } catch (e) {
    log("excepcion marcarFeedVisto", e);
  }
}
