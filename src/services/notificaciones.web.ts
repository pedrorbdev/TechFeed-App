// src/services/notificaciones.web.ts
import type { EstadoNotificaciones, MensajeNotificacion } from "@/types/notificaciones";
import { estadoInicial } from "@/utils/notificaciones";

export async function prepararNotificaciones(): Promise<boolean> {
  return false;
}

export function tienePermisoCacheado(): boolean {
  return false;
}

export async function cargarEstado(): Promise<EstadoNotificaciones> {
  return estadoInicial();
}

export async function guardarEstado(_estado: EstadoNotificaciones): Promise<void> {
  // no-op
}

export async function descartarNotificacionActiva(): Promise<void> {
  // no-op
}

export async function mostrarNotificacion(_mensaje: MensajeNotificacion): Promise<void> {
  // no-op
}

export async function obtenerRespuestaPendiente(): Promise<{ url: string } | null> {
  return null;
}

export function suscribirRespuesta(_handler: (url: string) => void): () => void {
  return () => {};
}
