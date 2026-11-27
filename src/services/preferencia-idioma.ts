import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";

import {
  IDIOMA_CONTENIDO_DEFAULT,
  IDIOMA_CONTENIDO_STORAGE_KEY,
  normalizarIdiomaContenido,
  type IdiomaContenido,
} from "@/types/idioma-contenido";

const isServer = Platform.OS === "web" && typeof window === "undefined";

export async function obtenerIdiomaContenidoLocal(): Promise<IdiomaContenido> {
  if (isServer) return IDIOMA_CONTENIDO_DEFAULT;
  try {
    const valor = await AsyncStorage.getItem(IDIOMA_CONTENIDO_STORAGE_KEY);
    return normalizarIdiomaContenido(valor);
  } catch {
    return IDIOMA_CONTENIDO_DEFAULT;
  }
}

export async function guardarIdiomaContenidoLocal(
  idioma: IdiomaContenido,
): Promise<void> {
  if (isServer) return;
  try {
    await AsyncStorage.setItem(IDIOMA_CONTENIDO_STORAGE_KEY, idioma);
  } catch {
    // Best-effort mirror for non-React consumers such as notifications.
  }
}
