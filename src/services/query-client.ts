import AsyncStorage from "@react-native-async-storage/async-storage";
import NetInfo from "@react-native-community/netinfo";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import {
  QueryClient,
  focusManager,
  onlineManager,
} from "@tanstack/react-query";
import { AppState, Platform } from "react-native";

// En web con `output: "server"` el módulo se evalúa en Node sin `window`; el
// persister debe construirse sin storage para no tocar AsyncStorage en SSR.
const isServer = Platform.OS === "web" && typeof window === "undefined";

export const CLAVE_CACHE = "techfeed:query-cache:v1";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000, // 5 min: refrescar en segundo plano si la caché es más vieja
      gcTime: 24 * 60 * 60 * 1000, // 24 h: no recoger basura antes del maxAge de persistencia
      retry: 1,
      networkMode: "offlineFirst", // servir caché y refetch aunque no haya red
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
    },
  },
});

export const asyncStoragePersister = createAsyncStoragePersister({
  storage: isServer ? undefined : AsyncStorage,
  key: CLAVE_CACHE,
  throttleTime: 1000,
});

focusManager.setEventListener((handleFocus) => {
  const sub = AppState.addEventListener("change", (state) => {
    handleFocus(state === "active");
  });
  return () => sub.remove();
});

onlineManager.setEventListener((setOnline) => {
  return NetInfo.addEventListener((state) => {
    setOnline(!!state.isConnected);
  });
});
