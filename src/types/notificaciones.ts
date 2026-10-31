// src/types/notificaciones.ts
export type EstadoNotificaciones = {
  version: 1;
  vistas_hasta: string | null; // ISO UTC; max(noticias.created_at) ya visto en el feed
  activa: { enviada_at: string } | null; // ISO UTC; null cuando no hay aviso vigente
};

export type MensajeNotificacion = {
  title: string;
  body: string;
  data: { url: "/feed" };
};
