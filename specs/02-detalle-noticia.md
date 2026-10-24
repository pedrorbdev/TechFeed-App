# SPEC 02 — Detalle de noticia

> **Status:** Implementado
> **Depends on:** SPEC 01
> **Date:** 2026-10-23
> **Objective:** Crear una pantalla de detalle de noticia con ruta dinámica, navegación desde Top y Feed, más información en detalle y un botón para abrir la noticia original en in-app browser.

## Scope

**In:**

- Crear ruta dinámica `src/app/noticia/[id].tsx` para mostrar el detalle de una noticia por su `id`.
- Añadir navegación desde `src/app/top.tsx` y `src/app/feed.tsx` hacia el detalle (elementos presionables).
- En la pantalla de detalle mostrar: imagen, título, categoría, fuente, fecha, resumen y texto adicional.
- Añadir un botón con texto "Ver noticia original" que abra `item.url` en in-app browser (usar `expo-web-browser`).
- Añadir helper para obtener una noticia por `id` (reutilizando `mockNews`), p. ej. `getNewsById(id: string): NewsItem | undefined` en `src/data/mock-news.ts`.

**Out of scope (for future specs):**

- Favoritos/guardados.
- Compartir noticia.
- Comentarios o valoraciones.
- Persistencia de lectura.
- Filtrado por origen/categoría desde el detalle.
- Autenticación, backend o llamadas a red distintas a la apertura del enlace.
- Cambios en la pantalla `Intereses`.

## Data model

This feature introduces no new data structures. It reuses the model from **SPEC 01**:

```ts
type NewsItem = {
  id: string;
  title: string;
  summary: string;
  source: string;
  url: string;
  category: string;
  publishedAt: string; // ISO date
  isFeatured?: boolean;
};
```

**Conventions:**

- Búsqueda por `id` desde `mockNews` (sin crear nuevo tipo).
- El campo `url` se usa exclusivamente para abrir la noticia original en in-app browser.
- Para mostrar "más texto" en el detalle se puede ampliar la presentación con el `summary` existente y, si es necesario, un campo adicional visual; sin embargo, no se modifica el tipo `NewsItem` en esta spec.

## Implementation plan

1. **Añadir helper para buscar por id**  
   En `src/data/mock-news.ts` añadir `export function getNewsById(id: string): NewsItem | undefined { return mockNews.find((n) => n.id === id); }`. Mantener datos mock existentes.

2. **Crear pantalla de detalle**  
   Crear `src/app/noticia/[id].tsx`. Leer `id` con `useLocalSearchParams<{ id: string }>()`. Buscar con `getNewsById`. Si no existe, mostrar estado vacío con mensaje. Mostrar imagen, título, categoría, fuente, fecha formateada, resumen y texto adicional (ampliado). Añadir botón "Ver noticia original" que llame a `WebBrowser.openBrowserAsync(item.url)` (o equivalente). Aplicar estilos con tema (`useTheme`) y safe area.

3. **Hacer navegables las cards de Top**  
   En `src/app/top.tsx`, envolver cada card destacada con `Pressable` (o `TouchableOpacity`) y navegar con `router.push(\`/noticia/${item.id}\`)`. Importar `router`desde`expo-router`.

4. **Hacer navegables los items de Feed**  
   En `src/app/feed.tsx`, envolver el `renderItem` con `Pressable` y navegar con `router.push(\`/noticia/${item.id}\`)`. Importar `router`desde`expo-router`.

5. **Verificación funcional**  
   Probar navegación desde `Top` y `Feed` hacia detalle, botón "Ver noticia original" abre en in-app browser, estados vacíos correctos. Verificar que no se rompe la navegación existente de tabs.

## Acceptance criteria

- [ ] Existe la ruta `src/app/noticia/[id].tsx` con ruta dinámica.
- [ ] Desde `src/app/top.tsx` se puede navegar al detalle al pulsar una noticia destacada.
- [ ] Desde `src/app/feed.tsx` se puede navegar al detalle al pulsar un item del feed.
- [ ] La pantalla de detalle muestra imagen, título, categoría, fuente, fecha, resumen y texto adicional.
- [ ] Existe un botón con texto "Ver noticia original" que abre `item.url` en in-app browser.
- [ ] Si no se encuentra la noticia por `id`, se muestra un estado vacío adecuado.
- [ ] Se reutilizan datos mock, sin llamadas a backend/Supabase.
- [ ] No se modifican `Intereses` ni lógica fuera del alcance.

## Decisions taken and discarded

- **Yes:** Ruta dinámica `src/app/noticia/[id].tsx`. Coincide con patrón de Expo Router y typed routes.
- **Yes:** Navegación desde `Top` y `Feed`. Más completo y coherente con el objetivo.
- **Yes:** Abrir en in-app browser con `expo-web-browser`. Ya está en dependencias y ofrece mejor UX que salir directamente.
- **Yes:** Mostrar más texto en detalle. Responde directamente a la petición.
- **Yes:** Botón explícito "Ver noticia original". Deja claro el enlace a la fuente original.
- **No:** Modal en lugar de ruta dinámica. Ruta dinámica es más escalable y compatible con deep linking.
- **No:** Añadir campo `content` al tipo `NewsItem`. No necesario; se amplía la presentación con `summary` y texto extra visual.

## Identified risks

| Risk                                                  | Mitigation                                                                                                    |
| :---------------------------------------------------- | :------------------------------------------------------------------------------------------------------------ |
| `expo-web-browser` no disponible en algún entorno web | Comprobar y usar `Linking.openURL` como fallback si `WebBrowser.openBrowserAsync` falla o no está disponible. |
| IDs mock pueden no coincidir si se editan datos       | Usar siempre `getNewsById` centralizado sobre `mockNews`.                                                     |
| Navegación rompe estilos/tabs                         | Mantener estructura de tabs sin cambios; solo añadir navegación desde las listas.                             |

## What is not in this spec

- Favoritos/guardados.
- Compartir noticia.
- Comentarios o valoraciones.
- Persistencia de lectura.
- Filtrado desde el detalle.
- Autenticación, backend o sincronización.
- Cambios en `Intereses` o en infraestructura fuera de routing/UI.
