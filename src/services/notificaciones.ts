// src/services/notificaciones.ts
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { EstadoNotificaciones, MensajeNotificacion } from "@/types/notificaciones";
import { CLAVE_ESTADO, CANAL_ANDROID, estadoInicial } from "@/utils/notificaciones";

let permisoCacheado: boolean | null = null;

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

async function crearCanalAndroid() {
  if (Platform.OS !== "android") return;
  try {
    await Notifications.setNotificationChannelAsync(CANAL_ANDROID, {
      name: "Noticias",
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: "#208AEF",
    });
  } catch (e) {
    if (__DEV__) console.log("[avisos]", "error creando canal android", e);
  }
}

export async function prepararNotificaciones(): Promise<boolean> {
  try {
    await crearCanalAndroid();
    const permisos = await Notifications.getPermissionsAsync();
    let concedido = permisos.granted || permisos.status === ("provisional" as any);
    if (!concedido && permisos.canAskAgain) {
      const solicitados = await Notifications.requestPermissionsAsync();
      concedido = solicitados.granted || solicitados.status === ("provisional" as any);
    }
    permisoCacheado = concedido;
    return concedido;
  } catch (e) {
    if (__DEV__) console.log("[avisos]", "error preparando notificaciones", e);
    permisoCacheado = false;
    return false;
  }
}

export function tienePermisoCacheado(): boolean {
  if (permisoCacheado === null) return false;
  return permisoCacheado;
}

export async function cargarEstado(): Promise<EstadoNotificaciones> {
  try {
    const raw = await AsyncStorage.getItem(CLAVE_ESTADO);
    if (!raw) {
      const inicial = estadoInicial();
      await guardarEstado(inicial);
      return inicial;
    }
    const parsed = JSON.parse(raw);
    if (parsed && parsed.version === 1) {
      return parsed as EstadoNotificaciones;
    }
    const inicial = estadoInicial();
    await guardarEstado(inicial);
    return inicial;
  } catch (e) {
    if (__DEV__) console.log("[avisos]", "error cargando estado", e);
    const inicial = estadoInicial();
    try {
      await guardarEstado(inicial);
    } catch {}
    return inicial;
  }
}

export async function guardarEstado(estado: EstadoNotificaciones): Promise<void> {
  try {
    await AsyncStorage.setItem(CLAVE_ESTADO, JSON.stringify(estado));
  } catch (e) {
    if (__DEV__) console.log("[avisos]", "error guardando estado", e);
  }
}

export async function descartarNotificacionActiva(): Promise<void> {
  try {
    await Notifications.dismissAllNotificationsAsync();
  } catch (e) {
    if (__DEV__) console.log("[avisos]", "error descartando notificaciones", e);
  }
}

export async function mostrarNotificacion(mensaje: MensajeNotificacion): Promise<void> {
  try {
    await descartarNotificacionActiva();
    const content: Notifications.NotificationContentInput = {
      title: mensaje.title,
      body: mensaje.body,
      data: mensaje.data,
      sound: true,
    };
    if (Platform.OS === "android") {
      await Notifications.scheduleNotificationAsync({
        content: { title: content.title, body: content.body, data: content.data, sound: "default", channelId: CANAL_ANDROID } as any,
        trigger: null,
      });
    } else {
      await Notifications.scheduleNotificationAsync({
        content,
        trigger: null,
      });
    }
  } catch (e) {
    if (__DEV__) console.log("[avisos]", "error mostrando notificacion", e);
  }
}

export async function obtenerRespuestaPendiente(): Promise<{ url: string } | null> {
  try {
    const response = await Notifications.getLastNotificationResponseAsync();
    if (!response) return null;
    const data: any = response.notification.request.content.data;
    if (data && typeof data.url === "string") {
      return { url: data.url };
    }
    return null;
  } catch (e) {
    if (__DEV__) console.log("[avisos]", "error obteniendo respuesta pendiente", e);
    return null;
  }
}

export function suscribirRespuesta(handler: (url: string) => void): () => void {
  const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
    try {
      const data: any = response.notification.request.content.data;
      if (data && typeof data.url === "string") {
        handler(data.url);
      }
    } catch (e) {
      if (__DEV__) console.log("[avisos]", "error en listener respuesta", e);
    }
  });
  return () => {
    try {
      subscription.remove();
    } catch {}
  };
}
