# SPEC 12 — Caché offline con TanStack Query

> **Status:** Aprobado
> **Depends on:** SPEC 10, SPEC 11
> **Date:** 2026-11-11
> **Objective:** Migrar la lectura de datos de Supabase a TanStack Query con caché persistida en AsyncStorage para que el feed, el detalle y los intereses se puedan leer sin conexión.

## Motivo

Hoy los cinco hooks de datos (`useNoticias`, `useNoticia`, `useNoticiasRelacionadas`, `useInteresesCatalogo` y `usePreferenciasIntereses`) repiten el mismo patrón: `useEffect` + `useState` + `supabase.from(...).select(...)` directo.

Ese patrón tiene tres costes:

- No hay caché compartida. `useNoticias` se usa en `feed.tsx` y en `top.tsx`, así que cada montaje hace un `select("*")` propio.
- No hay persistencia. Al cerrar y reabrir la app se vuelve a pedir todo a la red.
- Sin internet no hay datos. La app queda vacía y cada pantalla muestra su mensaje de error.

TanStack Query resuelve los tres con un solo `QueryClient`: una caché compartida por clave de consulta, refetch en segundo plano y, con `PersistQueryClientProvider` + `createAsyncStoragePersister`, persistencia en AsyncStorage que permite leer la última caché sin conexión.

El alcance se limita a la lectura de datos. `src/services/avisos-noticias.ts` (SPEC 10) se queda fuera porque sus consultas están atadas al ciclo de vida del watermark de notificaciones, igual que SPEC 11 dejó esa lógica intacta.

## Scope

**In:**

- Instalar `@tanstack/react-query`, `@tanstack/react-query-persist-client`, `@tanstack/query-async-storage-persister` y `@react-native-community/netinfo` con `npx expo install`.
- Crear `src/services/query-client.ts` con el `QueryClient`, el persister de AsyncStorage y el cableado de `onlineManager` (NetInfo) y `focusManager` (AppState).
- Envolver el árbol de `src/app/_layout.tsx` con `PersistQueryClientProvider`.
- Migrar los 5 hooks a `useQuery`/`useMutation` conservando exactamente su forma de retorno actual.
- Persistir en AsyncStorage bajo la clave versionada `techfeed:query-cache:v1`.
- Mostrar la caché persistida al abrir sin internet y refrescar en segundo plano cuando hay conexión.
- Mantener el comportamiento de `marcarFeedVisto` de SPEC 10 y los estados de carga/error de SPEC 11.

**Out of scope (for future specs):**

- Migrar `src/services/avisos-noticias.ts` ni `src/hooks/use-notificaciones-nuevas.ts` (SPEC 10).
- Tipado real de las filas de `noticias`, `intereses` y `preferencias_usuario`: los hooks siguen devolviendo `any`/`any[]`.
- Cola de escrituras offline o sincronización diferida: el `toggle` de preferencias sigue necesitando red para persistir.
- Refetch manual (pull-to-refresh) o botón de reintento en la UI.
- Invalidación selectiva de caché, indicador de "última actualización" o pantalla de ajustes de caché.
- Separar la columna `contenido` de la caché o recortar columnas al persistir.
- Cifrado o compresión de la caché.
- Cambios en el esquema de `noticias`, el scraper o las notificaciones.

## Data model

### Cliente de consultas

```ts
// src/services/query-client.ts
import AsyncStorage from "@react-native-async-storage/async-storage";
import NetInfo from "@react-native-community/netinfo";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import {
  QueryClient,
  focusManager,
  onlineManager,
} from "@tanstack/react-query";
import { AppState, Platform } from "react-native";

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
```

Convenciones:

- `isServer` replica el guard de `src/services/supabase.ts`: en web con `output: "server"` el módulo se evalúa en Node sin `window`, así que el persister se construye con `storage: undefined`. `createAsyncStoragePersister` devuelve un persister no-op cuando `storage` es `undefined`.
- `gcTime` (24 h) es igual o mayor que el `maxAge` de persistencia (24 h), como exige la documentación. Si `gcTime` fuera menor, la caché persistida se descartaría antes de tiempo.
- `networkMode: "offlineFirst"` es la clave del objetivo: las consultas devuelven la caché cuando falla la red, en vez de pasar a `error`.
- `retry: 1` evita reintentos agresivos sin red; con `offlineFirst` el resultado de la caché se entrega igualmente.

### Proveedor en el layout raíz

```tsx
// src/app/_layout.tsx (solo el envoltorio cambia)
<PersistQueryClientProvider
  client={queryClient}
  persistOptions={{
    persister: asyncStoragePersister,
    maxAge: 24 * 60 * 60 * 1000,
    dehydrateOptions: {
      shouldDehydrateQuery: (query) =>
        query.state.status === "success" && query.state.data != null,
    },
  }}
>
  <ThemeProvider value={...}>
    <AnimatedSplashOverlay />
    <Stack ... />
  </ThemeProvider>
</PersistQueryClientProvider>
```

- `shouldDehydrateQuery` persiste solo consultas exitosas con datos. Errores y consultas vacías no se guardan.
- `PersistQueryClientProvider` retiene las consultas en `fetchStatus: "idle"` hasta restaurar la caché, para no disparar fetches antes de rehidratar.

### Claves de consulta

| Hook                       | Clave                                                                |
| :------------------------- | :------------------------------------------------------------------- |
| `useNoticias`              | `["noticias"]`                                                       |
| `useNoticia`               | `["noticia", id]`                                                    |
| `useNoticiasRelacionadas`  | `["noticias-relacionadas", category, currentId, limit]`              |
| `useInteresesCatalogo`     | `["intereses"]`                                                      |
| `usePreferenciasIntereses` | `["preferencias-intereses"]` (lectura) y `useMutation` para `toggle` |

`useNoticias` comparte una sola clave para `feed.tsx` y `top.tsx`: una única consulta en red y una única entrada en caché para ambas pantallas.

### Contrato de mapeo entre TanStack Query y los hooks

Todos los hooks conservan su forma actual. El mapeo es:

- `isLoading = isPending`. `isPending` es `true` solo cuando no hay datos todavía; con caché rehidratada pasa a `false` de inmediato.
- `error = data === undefined && isError ? error : null`. El error solo se expone cuando no hay nada que mostrar; una refetch fallida en segundo plano con caché presente no muestra el mensaje de error.

Ejemplo de patrón:

```ts
// src/hooks/use-noticias.ts
export function useNoticias() {
  const { data, isPending, isError, error } = useQuery({
    queryKey: ["noticias"],
    queryFn: async () => {
      const { data, error } = await supabase.from("noticias").select("*");
      if (error) throw error;
      return data ?? [];
    },
  });

  return {
    noticias: data ?? [],
    isLoading: isPending,
    error: data === undefined && isError ? error : null,
  };
}
```

Consecuencias que se preservan de SPEC 11:

- Sin caché y con red: `isPending` es `true` → spinner.
- Sin caché y sin red: `isPending` es `false`, `error` distinto de `null` → mensaje de error.
- Con caché y sin red: `data` definido, `error` `null` → se muestra el contenido.
- `useNoticia` con ítem inexistente: `maybeSingle` devuelve `null`, `isError` es `false`, `error` es `null` → la pantalla muestra `Noticia no encontrada`.

### Mutación optimista de preferencias

```ts
// src/hooks/use-preferencias-intereses.ts (esquema)
const queryClient = useQueryClient();
const queryKey = ["preferencias-intereses"];

const query = useQuery({
  queryKey,
  queryFn: async () => {
    const { data, error } = await supabase
      .from("preferencias_usuario")
      .select("selected_interests")
      .eq("id", PREFERENCIAS_ID)
      .single();
    if (error) throw error;
    return Array.isArray(data?.selected_interests)
      ? data.selected_interests
      : [];
  },
});

const mutation = useMutation({
  mutationFn: async (nuevoListado: string[]) => {
    const { error } = await supabase
      .from("preferencias_usuario")
      .update({ selected_interests: nuevoListado })
      .eq("id", PREFERENCIAS_ID);
    if (error) throw error;
    return nuevoListado;
  },
  onMutate: async (nuevoListado) => {
    await queryClient.cancelQueries({ queryKey });
    const anterior = queryClient.getQueryData<string[]>(queryKey) ?? [];
    queryClient.setQueryData(queryKey, nuevoListado);
    return { anterior };
  },
  onError: (_err, _nuevo, ctx) => {
    if (ctx) queryClient.setQueryData(queryKey, ctx.anterior);
  },
  onSettled: () => queryClient.invalidateQueries({ queryKey }),
});

const toggle = (id: string) => {
  const actual = query.data ?? [];
  const nuevo = actual.includes(id)
    ? actual.filter((item) => item !== id)
    : [...actual, id];
  mutation.mutate(nuevo);
};

return {
  selected: query.data ?? [],
  isLoading: query.isPending,
  saving: mutation.isPending,
  toggle,
  error: query.data === undefined && query.isError ? query.error : null,
};
```

- El hook devuelve `{ selected, isLoading, saving, toggle, error }`, igual que hoy. La pantalla `intereses.tsx` no cambia.
- `toggle` se vuelve síncrono: la UI se actualiza con `setQueryData` y revierte en `onError` si la escritura falla (por ejemplo, sin red).
- `saving = mutation.isPending` sigue alimentando el texto ` Guardando...` y el `disabled` de los chips.

### Base de datos

Esta spec **no introduce tablas, columnas, políticas RLS ni migraciones**. Las mismas consultas `select` y el mismo `update` de `preferencias_usuario` se reencauzan a través de TanStack Query.

## Implementation plan

1. **Instalar las dependencias**  
   Ejecutar `npx expo install @tanstack/react-query @tanstack/react-query-persist-client @tanstack/query-async-storage-persister @react-native-community/netinfo`. Verificar con `npx expo-doctor` que las versiones son compatibles con SDK 58 y que la app arranca en Expo Go.

2. **Crear el cliente de consultas**  
   Crear `src/services/query-client.ts` según el modelo de datos, con `queryClient`, `asyncStoragePersister` y el cableado de `focusManager` y `onlineManager`. Verificar con `npx tsc --noEmit` que el archivo compila. La app todavía no usa el cliente en este paso.

3. **Envolver el layout con el proveedor de persistencia**  
   En `src/app/_layout.tsx`, importar `queryClient` y `asyncStoragePersister`, y envolver el árbol (`ThemeProvider` + `AnimatedSplashOverlay` + `Stack`) con `PersistQueryClientProvider`. Verificar que la app arranca en Expo Go y en web (`npx expo start --web`) sin errores de módulo ni de SSR.

4. **Migrar `useNoticias`**  
   Reescribir `src/hooks/use-noticias.ts` con `useQuery` y la clave `["noticias"]`. Conservar el retorno `{ noticias, isLoading, error }`. Verificar que `feed.tsx` y `top.tsx` cargan igual que antes y que en Metro ya no hay dos `select("*")` separados al montar ambas pestañas.

5. **Migrar `useNoticia` y `useNoticiasRelacionadas`**  
   Reescribir `src/hooks/use-noticia.ts` (clave `["noticia", id]`, `enabled: !!id`) y `src/hooks/use-noticias-relacionadas.ts` (clave `["noticias-relacionadas", category, currentId, limit]`, `enabled: !!category`). Verificar que el detalle muestra la noticia, el estado `Noticia no encontrada` y las relacionadas sin cambios.

6. **Migrar `useInteresesCatalogo`**  
   Reescribir `src/hooks/use-intereses-catalogo.ts` con `useQuery` y la clave `["intereses"]`. Verificar que la pantalla de Intereses muestra el catálogo y el spinner de SPEC 11 sin cambios.

7. **Migrar `usePreferenciasIntereses`**  
   Reescribir `src/hooks/use-preferencias-intereses.ts` con `useQuery` + `useMutation` optimista según el modelo de datos. Verificar que al tocar un chip el cambio es inmediato, que ` Guardando...` aparece durante la escritura y que un fallo de red revierte la selección.

8. **Limpiar y verificar**  
   Retirar imports y estados que queden sin uso en los hooks. Ejecutar `npx expo lint` y `npx tsc --noEmit`. Probar la matriz completa de la sección Verification: lectura online, reapertura offline, refetch al reconectar y regresión de SPEC 10.

## Acceptance criteria

Instalación y configuración:

- [ ] Las cuatro dependencias están en `package.json` con versiones compatibles con SDK 58 (`npx expo-doctor` sin errores nuevos).
- [ ] Existe `src/services/query-client.ts` con `staleTime` 5 min, `gcTime` 24 h, `retry: 1`, `networkMode: "offlineFirst"`, `refetchOnWindowFocus: false` y `refetchOnReconnect: true`.
- [ ] El persister usa AsyncStorage, clave `techfeed:query-cache:v1` y `throttleTime: 1000`.
- [ ] `focusManager` se alimenta de `AppState` y `onlineManager` de NetInfo.
- [ ] `src/app/_layout.tsx` envuelve el árbol con `PersistQueryClientProvider` y `maxAge` de 24 h.

Migración de hooks:

- [ ] Los 5 hooks usan `useQuery`/`useMutation` y conservan exactamente su forma de retorno actual.
- [ ] `useNoticias` y `useNoticiasRelacionadas` lanzan el error del query hacia TanStack Query (`throw error` en el `queryFn`).
- [ ] `useNoticia` usa `enabled: !!id` y devuelve `noticia: null` sin error cuando el ítem no existe.
- [ ] `usePreferenciasIntereses` usa actualización optimista con rollback en `onError` y expone `saving` como `mutation.isPending`.
- [ ] Ninguna pantalla cambia su lógica de UI como resultado de la migración.

Comportamiento offline:

- [ ] Con la app ya cargada una vez online, al activar modo avión y reabrir la app el feed muestra la caché y no el mensaje de error.
- [ ] En las mismas condiciones, Inicio, el detalle de una noticia ya vista e Intereses muestran la caché.
- [ ] Sin caché previa y sin red, el feed muestra `No se pudieron cargar las noticias` (estado de SPEC 11).
- [ ] Una refetch fallida en segundo plano con caché presente no muestra el mensaje de error ni el spinner.
- [ ] Al restaurar la conexión (NetInfo) o volver a primer plano, las consultas stale se refrescan en segundo plano.

Regresiones:

- [ ] `marcarFeedVisto` de SPEC 10 sigue avanzando el watermark con el máximo `created_at` de la lista mostrada y descarta la notificación activa.
- [ ] Los estados de carga/error de SPEC 11 (spinner, mensajes, chip `Hoy` por defecto) se mantienen.
- [ ] `npx expo lint` no añade errores nuevos.
- [ ] `npx tsc --noEmit` no añade errores nuevos; los preexistentes de `src/hooks/use-color-scheme.web.ts` y `src/components/app-tabs.web.tsx` quedan fuera de esta spec.

## Verification

### Arranque

```powershell
cd "C:\Users\Pedro Ramírez\Documents\Proyectos\TechFeed-App"
npx expo start
```

Abrir en Expo Go:

1. Abrir Noticias e Inicio: comprobar en Metro que solo hay un `select("*")` de `noticias` compartido por ambas pestañas.
2. Abrir el detalle de una noticia y comprobar que aparece igual que antes, incluidas las relacionadas.
3. Abrir Intereses y tocar un chip: el cambio debe ser inmediato y ` Guardando...` aparece un instante.

### Persistencia offline

1. Con la app online y las pantallas ya visitadas, cerrar la app por completo (deslizarla de las recientes).
2. Activar modo avión.
3. Reabrir la app: el feed, Inicio, el detalle de una noticia ya vista e Intereses deben mostrar la caché, sin spinner infinito ni mensaje de error.
4. Desactivar el modo avión y volver a primer plano: las consultas stale deben refrescarse en segundo plano sin reiniciar la app.

### Sin caché y sin red

1. Borrar los datos de la app (o desinstalar/reinstalar) y activar modo avión antes del primer arranque.
2. Abrir Noticias: debe aparecer `No se pudieron cargar las noticias`, no un spinner infinito.

### Regresión de SPEC 10

1. Insertar una noticia de prueba con el SQL de SPEC 10.
2. Abrir Noticias y confirmar en Metro el log `[avisos]` con el watermark actualizado.
3. Volver a segundo plano y primer plano: no debe repetirse el aviso de las mismas noticias.
4. Borrar la fila de prueba con `delete from public.noticias where fuente = 'Prueba';`.

### Web

```powershell
npx expo start --web
```

La app debe cargar sin errores de SSR y sin intentar acceder a `window` durante la generación del manifiesto.

### Lint y tipos

```powershell
npx expo lint
npx tsc --noEmit
```

Se comparan los resultados con la línea base actual. No se aceptan errores nuevos.

## Decisions taken and discarded

- **Sí:** TanStack Query v5 con `PersistQueryClientProvider` y `createAsyncStoragePersister`. Es la combinación oficial para React Native + AsyncStorage y resuelve caché compartida, refetch y persistencia con una sola pieza.
- **Sí:** persistir en AsyncStorage bajo `techfeed:query-cache:v1`. La clave versionada permite invalidar la caché en el futuro sin romper instalaciones viejas.
- **Sí:** `networkMode: "offlineFirst"`. Sin esto, una consulta sin red pasaría a `error` aunque hubiera caché; `offlineFirst` entrega la caché y reintenta en segundo plano.
- **Sí:** `staleTime` de 5 minutos. El scraper corre a lo sumo 2 veces al día; 5 minutos evita refetch constantes sin servir datos muy viejos.
- **Sí:** `gcTime` de 24 h igual a `maxAge`. Es el requisito de la documentación para que la caché persistida no se descarte antes de tiempo.
- **Sí:** `retry: 1`. Evita reintentos agresivos sin red; la caché ya cubre la lectura offline.
- **Sí:** `refetchOnWindowFocus: false` y `refetchOnReconnect: true`. En nativo, el "focus" se dispara con cada cambio de AppState; se prefiere refrescar solo al recuperar conexión, que es lo que manda el objetivo offline.
- **Sí:** conectar `focusManager` a AppState y `onlineManager` a NetInfo. Sin NetInfo, `onlineManager` se queda siempre "online" en nativo y `refetchOnReconnect` no dispararía al volver la conexión.
- **Sí:** conservar la forma de retorno de los hooks. Las pantallas no cambian y se preservan los estados de SPEC 11 con riesgo mínimo.
- **Sí:** mapear `error` a "solo cuando no hay datos". Una refetch fallida con caché no debe pintar el mensaje de error por encima del contenido ya mostrado.
- **Sí:** actualización optimista en `toggle` con rollback. La UI responde al instante y revierte si la escritura falla, igual que el comportamiento actual.
- **Sí:** `shouldDehydrateQuery` para persistir solo consultas exitosas con datos. Errores y listas vacías no ensucian la caché.
- **Sí:** guard `isServer` en el persister para web SSR. Replica el patrón de `supabase.ts` y evita tocar `window` en Node.
- **No:** migrar `avisos-noticias.ts` ni `use-notificaciones-nuevas.ts`. Sus consultas están atadas al watermark de SPEC 10 y mezclarlas añade riesgo sin aportar al objetivo.
- **No:** tipado real de las filas. Los hooks siguen con `any`; introducir tipos es una spec aparte.
- **No:** cola de escrituras offline. El `toggle` sigue necesitando red; sincronizar escrituras diferidas es otro problema y otra spec.
- **No:** pull-to-refresh o indicador de última actualización. El refetch automático en segundo plano cubre el objetivo.
- **No:** separar `contenido` de la caché ni recortar columnas. Se asume el tamaño actual de `noticias`; si crece, se aborda en otra spec (ver riesgos).

## Identified risks

| Risk                                                                                                   | Mitigation                                                                                                                                             |
| :----------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------- |
| La caché de `noticias` (incluye `contenido`) crece y roza el límite de AsyncStorage (~6 MB en Android) | Se persiste con `throttleTime` y solo consultas exitosas. Si el payload crece, una spec futura separará `contenido` o recortará columnas al persistir. |
| Web SSR evalúa `query-client.ts` en Node sin `window`                                                  | `isServer` pasa `storage: undefined` al persister, que devuelve un no-op, igual que `supabase.ts`.                                                     |
| La escritura del `toggle` falla sin red                                                                | El `onError` revierte a la selección anterior. La UI nunca queda en un estado que no se pudo guardar.                                                  |
| Refetch fallida con caché muestra el mensaje de error                                                  | El mapeo `error = data === undefined && isError ? error : null` impide que una refetch fallida tape el contenido cacheado.                             |
| `marcarFeedVisto` se dispara con caché rehidratada antes de que llegue el dato fresco                  | Es el mismo comportamiento actual: marca con el máximo `created_at` de lo que el feed muestra. No regresiona SPEC 10.                                  |
| `gcTime` menor que `maxAge` descarta la caché antes de tiempo                                          | Ambos se fijan en 24 h; es el requisito explícito de la documentación de persistencia.                                                                 |
| La rehidratación añade un instante de `isPending` al arrancar                                          | `AnimatedSplashOverlay` ya cubre el arranque; las consultas quedan en `idle` hasta restaurar y no disparan fetches prematuros.                         |
| `retry` + `offlineFirst` reintenta la consulta sin red una vez                                         | Con `offlineFirst` el reintento no bloquea la entrega de la caché; `retry: 1` lo acota a un único intento extra.                                       |

## What is **not** in this spec

- Migrar `avisos-noticias.ts` ni el hook de notificaciones de SPEC 10.
- Tipado real de `noticias`, `intereses` o `preferencias_usuario`.
- Cola de escrituras offline o sincronización diferida de preferencias.
- Pull-to-refresh, botón de reintento o indicador de última actualización.
- Invalidación selectiva, recorte de columnas, cifrado o compresión de la caché.
- Cambios en el esquema de `noticias`, el scraper o las notificaciones.

Cada uno de esos puntos, si se aborda, va en su propia spec.
