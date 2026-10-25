# SPEC 03 — Miniaturas opcionales

> **Status:** Aprobado
> **Depends on:** SPEC 01, SPEC 02
> **Date:** 2026-10-25
> **Objective:** Adaptar Top, detalle y relacionadas para mostrar la miniatura solo cuando exista una URL de imagen válida, sin reservar espacio cuando falte.

## Motivo

La app resuelve hoy la miniatura con la URL del artículo por delante del campo de imagen:

- `src/app/(tabs)/top.tsx:50-51` → `item.url || item.image_url || ...`
- `src/app/noticia/[id].tsx:87` → `item.url || item.image_url || ...`
- `src/app/noticia/[id].tsx:233-237` → `relatedItem.url || relatedItem.image_url || ...`

`url` es la URL del artículo, no de una imagen, así que el condicional de "no hay miniatura" casi nunca se activa y el resultado es una imagen rota o un hueco. Esta spec corrige el origen (qué campo se usa) y el comportamiento (qué se pinta cuando no hay imagen válida).

## Scope

**In:**

- Corregir la resolución de la miniatura: prioridad `image_url` → `image` → `imagen` → `img`, y **nunca** `url`.
- Crear `src/utils/news-image.ts` con `getNewsImageUri(item)`: devuelve la URL solo si es absoluta `http://` o `https://`; descarta vacío, `null`, `data:`, `about:`, `blob:` y rutas relativas.
- Crear `src/components/news-image.tsx` con un componente `NewsImage` reutilizable.
- `NewsImage` no renderiza nada si no hay URL válida ni si la carga falla (`onError`); en ambos casos el contenido ocupa el espacio.
- Usar `NewsImage` en `src/app/(tabs)/top.tsx` (card destacada), en `src/app/noticia/[id].tsx` (imagen principal) y en las tarjetas de relacionadas del mismo archivo.
- Añadir `image_url?: string | null` a `NewsItem` en `src/types/news.ts`.
- Verificar el estado sin miniatura con datos reales de Supabase.

**Out of scope (for future specs):**

- Miniaturas en `src/app/(tabs)/feed.tsx`; el feed sigue siendo solo texto.
- Cambios en `scraper/techfeed_scraper/` o en la extracción de `image_url`/`og:image`.
- Placeholder, icono, ilustración, skeleton o bloque de color cuando no hay imagen.
- Rediseño de las cards, cambio de alturas o paso a `aspectRatio`.
- Adaptador que normalice filas de Supabase a `NewsItem` y eliminación de los `any` de las pantallas.
- Caché, prefetch, CDN, `blurhash` u optimización de carga.
- Migraciones, columnas nuevas o cambios de esquema en Supabase.

## Data model

Se añade un campo al tipo existente y dos contratos nuevos de UI. No hay persistencia nueva ni cambios en la base de datos: `image_url` ya lo produce el scraper.

```ts
// src/types/news.ts
export type NewsItem = {
  id: string;
  title: string;
  summary: string;
  source: string;
  url: string;
  category: string;
  publishedAt: string; // ISO date
  isFeatured?: boolean;
  image_url?: string | null;
};
```

```ts
// src/utils/news-image.ts
type NewsImageFields = {
  image_url?: string | null;
  image?: string | null;
  imagen?: string | null;
  img?: string | null;
};

export function getNewsImageUri(item: NewsImageFields): string | undefined;
```

```ts
// src/components/news-image.tsx
type NewsImageProps = {
  uri?: string | null;
  variant: "hero" | "detail" | "related";
};

export function NewsImage(props: NewsImageProps): React.ReactElement | null;
```

**Convenciones:**

- `getNewsImageUri` es la única fuente de verdad del campo de imagen. Ninguna pantalla vuelve a resolver `image_url` por su cuenta.
- La validación es puramente de forma del string; no se hace petición de red para comprobar que la URL responde.
- Alturas por variante, idénticas a las actuales: `hero` 200, `detail` 250, `related` 100×100.
- `uri` vacío, `null`, `undefined` o inválido ⇒ `NewsImage` devuelve `null` (no monta `Image`, no reserva espacio).
- Un fallo de carga equivale a no tener imagen: se deja de renderizar y el layout se recoloca.
- Al no montarse `Image`, un hijo `null` no participa en el `gap` de `styles.content` ni en el `gap` de `styles.relatedCard`, así que no queda separación fantasma.

## Implementation plan

1. **Añadir `image_url` al tipo**  
   En `src/types/news.ts`, añadir `image_url?: string | null` a `NewsItem`. No cambiar el resto del tipo.

2. **Crear el helper de resolución**  
   Crear `src/utils/news-image.ts` con `getNewsImageUri`. Recorrer los campos en orden `image_url`, `image`, `imagen`, `img`; recortar espacios; devolver el primero que empiece por `http://` o `https://`. Devolver `undefined` en cualquier otro caso. Sin consumidores todavía: el proyecto sigue compilando igual.

3. **Crear el componente `NewsImage`**  
   Crear `src/components/news-image.tsx` usando `Image` de `expo-image`. `variant` decide el estilo con las alturas actuales. Estado local `failed` que arranca en `false` y se reinicia cuando cambia `uri`. Si `getNewsImageUri({ image_url: uri })` devuelve `undefined` o `failed` es `true`, devolver `null`. `onError` marca `failed = true`. `contentFit="cover"` como hoy.

4. **Aplicar en Top**  
   En `src/app/(tabs)/top.tsx`, eliminar la resolución local de `imageUrl` y sustituir el bloque `Image` por `<NewsImage uri={getNewsImageUri(item)} variant="hero" />`. Verificar que una noticia con `image_url` sigue mostrando su miniatura de 200 px.

5. **Aplicar en el detalle**  
   En `src/app/noticia/[id].tsx`, sustituir la imagen principal por `<NewsImage uri={getNewsImageUri(item)} variant="detail" />`. `originalUrl` sigue usando `item.url`; solo cambia la fuente de la imagen. Verificar que las noticias con imagen se ven igual que antes.

6. **Aplicar en relacionadas**  
   En el mismo archivo, sustituir el `Image` de cada tarjeta relacionada por `<NewsImage uri={getNewsImageUri(relatedItem)} variant="related" />`. Sin imagen, `relatedContent` ocupa el ancho completo sin hueco a la izquierda.

7. **Verificar los tres estados con datos reales**  
   En Supabase, localizar una noticia con `image_url` nulo o vacío, otra con `image_url` inválida (`data:image/...` o una URL que devuelva 404) y otra con `image_url` válida. Abrir Top, detalle y relacionadas con cada una y comprobar el comportamiento. Ejecutar `npx expo lint` y `npx tsc --noEmit`.

## Acceptance criteria

- [ ] `getNewsImageUri` devuelve la URL cuando el campo es `https://...` o `http://...`.
- [ ] `getNewsImageUri` devuelve `undefined` para `null`, `""`, rutas relativas, `data:`, `about:` y `blob:`.
- [ ] `getNewsImageUri` devuelve `image_url` cuando existe y no cae nunca a `item.url`.
- [ ] Top, detalle y relacionadas usan `NewsImage`; no queda ningún `item.url` ni `relatedItem.url` como fuente de imagen.
- [ ] Con `image_url` válida, las miniaturas conservan sus medidas: 200 px en Top, 250 px en detalle y 100×100 en relacionadas.
- [ ] Con `image_url` nulo o vacío no se monta ningún `Image` y no queda espacio reservado.
- [ ] En el detalle sin imagen, el título empieza inmediatamente después del enlace "Volver", sin franja vacía de 250 px.
- [ ] Con una URL que falla al cargar, la imagen desaparece y el contenido se recoloca.
- [ ] En relacionadas sin imagen, título y metadatos ocupan el ancho completo de la tarjeta.
- [ ] No aparece ningún placeholder, icono ni bloque de color en el estado sin imagen.
- [ ] Al navegar entre noticias, una imagen que había fallado vuelve a intentarse si la nueva noticia tiene `image_url`.
- [ ] `src/app/(tabs)/feed.tsx` no cambia y sigue mostrando solo texto.
- [ ] `scraper/techfeed_scraper/` no cambia.
- [ ] `npx expo lint` y `npx tsc --noEmit` pasan sin errores nuevos.

## Decisions taken and discarded

- **Yes:** Helper `getNewsImageUri` compartido. Una sola definición del orden de campos evita que las tres pantallas vuelvan a divergir.
- **Yes:** `image_url` tiene prioridad y `url` se excluye. Corrige la causa raíz: hoy la URL del artículo se usa como imagen en Top, detalle y relacionadas.
- **Yes:** Componente `NewsImage` reutilizable. Concentra el condicional, la validación y el estado de error; evita tres copias del mismo bloque.
- **Yes:** Ocultar la imagen cuando falla la carga. Una URL rota equivale a no tener miniatura y el objetivo es no reservar espacio.
- **Yes:** Aceptar solo `http://` y `https://` absolutas. Evita montar `Image` con `data:`, `blob:` o rutas relativas, que fallan de forma distinta en nativo y en web.
- **Yes:** Mantener las alturas actuales. Reduce el riesgo de regresión visual y mantiene la spec acotada.
- **Yes:** Añadir `image_url` a `NewsItem`. Documenta el campo real sin arrastrar un refactor de tipos.
- **Yes:** Verificar con datos reales de Supabase. Es el escenario que produce el fallo.
- **No:** Placeholder o icono de imagen ausente. Contradice el requisito de no reservar espacio.
- **No:** Layout alternativo para las cards sin imagen. El texto ya funciona bien sin la franja superior.
- **No:** Miniaturas en el feed. Hoy no renderiza imágenes; añadirlas es un cambio visual aparte.
- **No:** Tocar el scraper. Ya guarda `image_url`, limpia `srcset` y descarta `data:image`; la validación de presentación corresponde a la app.
- **No:** Normalizar filas de Supabase a `NewsItem`. Mejora deseable, pero es un refactor de datos más amplio.
- **No:** `aspectRatio` 16:9. Cambiaría la altura visible de todas las imágenes existentes.

## Identified risks

| Risk                                                                             | Mitigation                                                                                                                |
| :------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------ |
| Al corregir la precedencia, noticias que "mostraban" imagen pasan a no mostrarla | Es el comportamiento esperado: antes se intentaba cargar la URL del artículo. Verificar con datos reales antes de cerrar. |
| La URL pasa la validación pero responde 404 o tarda                              | `onError` de `expo-image` oculta la imagen y el contenido se recoloca; puede haber un parpadeo breve.                     |
| El estado `failed` persiste al navegar a otra noticia                            | Reiniciar `failed` cuando cambia `uri` (o usar `key` ligado a la URI).                                                    |
| Diferencia de comportamiento entre nativo y web                                  | La validación es la misma en ambos entornos y no usa APIs exclusivas del navegador.                                       |
| Desplazamiento de layout cuando la imagen falla                                  | Las cards crecen hacia abajo desde la parte superior; el movimiento es acotado y aceptado en esta spec.                   |

## What is not in this spec

- Miniaturas en `src/app/(tabs)/feed.tsx`.
- Cambios en el scraper o en la extracción de `image_url`/`og:image`.
- Placeholders, iconos, ilustraciones, skeletons o bloques de color.
- Rediseño de cards o cambio de proporciones.
- Normalización de filas de Supabase a `NewsItem` y eliminación de `any`.
- Caché, prefetch, CDN o formatos de imagen.
- Cambios de esquema o migraciones en Supabase.

Cada uno de esos puntos, si se aborda, va en su propia spec.
