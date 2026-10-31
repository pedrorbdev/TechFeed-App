// src/hooks/use-notificaciones-nuevas.ts
import { useEffect, useRef } from "react";
import { AppState, type AppStateStatus } from "react-native";
import { usePathname, useRouter } from "expo-router";
import { prepararNotificaciones, obtenerRespuestaPendiente, suscribirRespuesta } from "@/services/notificaciones";
import { revisarNoticiasNuevas } from "@/services/avisos-noticias";

export function useNotificacionesNuevas() {
  const pathname = usePathname();
  const router = useRouter();
  const revisandoRef = useRef(false);
  const enFeed = pathname?.startsWith("/feed") ?? false;

  const revisar = async () => {
    if (revisandoRef.current) return;
    revisandoRef.current = true;
    try {
      await revisarNoticiasNuevas(enFeed);
    } finally {
      revisandoRef.current = false;
    }
  };

  useEffect(() => {
    (async () => {
      await prepararNotificaciones();
      // Procesar respuesta pendiente en frio
      const resp = await obtenerRespuestaPendiente();
      if (resp && resp.url) {
        try {
          router.push(resp.url as any);
        } catch (e) {
          if (__DEV__) console.log("[avisos]", "error navegando desde respuesta pendiente", e);
        }
      }
      await revisar();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (nextAppState: AppStateStatus) => {
      if (nextAppState === "active") {
        revisar();
      }
    });
    return () => {
      sub.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enFeed]);

  useEffect(() => {
    const unsub = suscribirRespuesta((url: string) => {
      try {
        router.push(url as any);
      } catch (e) {
        if (__DEV__) console.log("[avisos]", "error navegando desde respuesta", e);
      }
      // Tras abrir feed, revisar para actualizar estado si aplica
      revisar();
    });
    return () => {
      unsub();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enFeed]);
}
