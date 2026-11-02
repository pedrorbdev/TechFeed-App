# SPEC 11 — Estados de carga y filtro del feed por día

> **Status:** Aprobado
> **Depends on:** SPEC 02, SPEC 10
> **Date:** 2026-11-02
> **Objective:** Mostrar un `ActivityIndicator` mientras las pantallas esperan datos de Supabase y filtrar el feed por día con chips fijos de los últimos 7 días, con "Hoy" seleccionado al abrir.

## Motivo

Hoy los estados de carga son texto y no son consistentes:

- El feed muestra `Noticias (cargando...)` en el título y `Cargando noticias...` en el estado vacío.
- Inicio muestra `No hay noticias` mientras la consulta sigue en curso.
- El detalle muestra `Cargando...` ocupando toda la pantalla.
- Intereses muestra `Cargando intereses...` dentro de la fila de chips.

Además, el feed trae todas las filas con `select("*")` y las agrupa por fecha en un `SectionList`. Con 379 filas repartidas en 4 días, el usuario no puede aislar un día concreto. La Tarea 2 pide elegir un día y ver solo las noticias de ese día.

El filtro se hace en el cliente por dos razones:

- `useNoticias` ya carga todas las filas; cambiar de día es instantáneo y no genera peticiones.
- SPEC 10 usa la lista completa en `marcarFeedVisto` para avanzar el watermark de notificaciones. Consultar solo un día en Supabase obligaría a redefinir esa lógica, que queda fuera de esta spec.

No hay chip "Todos". Siempre hay un día seleccionado y al abrir se usa "Hoy". La consecuencia es explícita: las noticias de más de 6 días quedan fuera del feed. Si hace falta ver el histórico completo, va en otra spec.

## Scope

**In:**

Tarea 1 — estados de carga:

- Crear `src/components/loading-indicator.tsx` con un `ActivityIndicator` centrado y sin texto.
- Renombrar `loading` a `isLoading` en `useNoticias`, `useNoticia`, `useNoticiasRelacionadas`, `useInteresesCatalogo` y `usePreferenciasIntereses`.
- Actualizar todos los consumidores de esos hooks (`feed.tsx`, `top.tsx`, `noticia/[id].tsx`, `intereses.tsx`).
- Mostrar el spinner en el feed, Inicio, el detalle y Intereses mientras la consulta está en curso.
- Retirar los textos `Cargando...`, `Cargando noticias...`, `Cargando intereses...` y el sufijo `(cargando...)` del título del feed.
- Mostrar un mensaje simple cuando la consulta falla, sin botón de reintento.
- Mantener el título de cada pantalla visible durante la carga.

Tarea 2 — filtro por día:

- Crear `src/utils/feed-days.ts` con funciones puras de fecha y filtrado.
- Cambiar el feed de `SectionList` a `FlatList`.
- Añadir un encabezado fijo con el título `Noticias` y 7 chips de día en scroll horizontal.
- Orden de los chips: el más reciente primero (`Hoy`, `Ayer`, luego los 5 días anteriores).
- Chip seleccionado por defecto: `Hoy`.
- Filtrar en el cliente por día local del dispositivo usando `published_at` y, si falta, `created_at`.
- Ordenar las noticias del día seleccionado de más reciente a más antigua.
- Mostrar `Sin noticias para este día` cuando el día no tenga filas.
- Excluir del feed las filas sin `published_at` ni `created_at` válidos.
- Mantener el efecto de `marcarFeedVisto` de SPEC 10 usando la lista completa de `noticias`, no la filtrada.

**Out of scope (for future specs):**

- Chip "Todos", selector de calendario, rango de fechas o chips de más de 7 días.
- Consultas por día a Supabase, paginación, scroll infinito o búsqueda.
- Persistir el día seleccionado entre sesiones o al remontar la pantalla.
- Skeleton screens, animaciones, haptics o transiciones entre días.
- Pull-to-refresh o botón de reintento.
- Spinner propio en la sección de noticias relacionadas del detalle.
- Contadores de noticias en los chips o chips deshabilitados para días vacíos.
- Renombrar `saving` a `isSaving` en `usePreferenciasIntereses`.
- Limpiar los `console.log` de depuración del feed o del detalle.
- Cambios en el esquema de `noticias`, en el scraper, en `pipelines.py` o en las notificaciones.
- Cambios en la lógica del watermark de SPEC 10.
- Diseño específico para web.

## Data model

### Tipos y funciones puras

```ts
// src/utils/feed-days.ts
export const DIAS_CHIP = 7;

export type DiaChip = {
  key: string; // "YYYY-MM-DD" en hora local
  label: string; // "Hoy" | "Ayer" | "sáb 31"
  date: Date; // medianoche local del día
};

export function claveDia(date: Date): string;
export function obtenerFechaNoticia(noticia: unknown): Date | null;
export function construirChipsDias(now?: Date): DiaChip[];
export function filtrarNoticiasPorDia(noticias: unknown[], dia: string): any[];
```

Convenciones:

- `claveDia` construye `YYYY-MM-DD` con `getFullYear`, `getMonth` y `getDate`, con ceros a la izquierda. Nunca usa `toISOString()`, porque ese método convierte a UTC y desplaza el día.
- `obtenerFechaNoticia` prueba en este orden: `published_at`, `publishedAt`, `created_at`, `createdAt`. Acepta `string`, `number` y `Date`. Si el valor falta o `new Date(valor)` es inválido, devuelve `null`.
- `construirChipsDias` devuelve exactamente 7 entradas: hoy en el índice 0 y los 6 días anteriores después. Etiquetas: `"Hoy"`, `"Ayer"` y `${DIAS[date.getDay()]} ${date.getDate()}` para el resto, con `DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"]`. No usa `Intl` ni `toLocaleDateString`, para que el resultado sea determinista en Hermes.
- `filtrarNoticiasPorDia` descarta las filas con fecha `null`, conserva las que cumplen `claveDia(fecha) === dia` y las ordena por timestamp descendente. Si dos filas empatan, conserva el orden de entrada.
- `DIAS_CHIP` es 7 y no se parametriza desde fuera.

### Estado del feed

```ts
const chips = useMemo(() => construirChipsDias(), []);
const [diaSeleccionado, setDiaSeleccionado] = useState(() => chips[0].key);
const noticiasDelDia = useMemo(
  () => filtrarNoticiasPorDia(noticias, diaSeleccionado),
  [noticias, diaSeleccionado],
);
```

- `noticias` sigue siendo la lista completa que devuelve `useNoticias`.
- Solo `noticiasDelDia` alimenta la `FlatList`.
- El efecto de `marcarFeedVisto` sigue recorriendo `noticias`.

### Contrato de UI

| Situación                  | Feed                                                          | Inicio                           | Detalle                                         | Intereses                                             |
| :------------------------- | :------------------------------------------------------------ | :------------------------------- | :---------------------------------------------- | :---------------------------------------------------- |
| `isLoading === true`       | Título y chips visibles; spinner en el cuerpo                 | Título `Inicio` visible; spinner | Spinner a pantalla completa                     | Título `Intereses` visible; spinner                   |
| `error` distinto de `null` | Título y chips visibles; `No se pudieron cargar las noticias` | Título visible; mismo mensaje    | `No se pudo cargar la noticia` y botón `Volver` | Título visible; `No se pudieron cargar los intereses` |
| Día sin filas              | Título y chips visibles; `Sin noticias para este día`         | No aplica                        | No aplica                                       | No aplica                                             |
| Datos disponibles          | Lista filtrada del día seleccionado                           | Tarjetas como hoy                | Detalle completo                                | Chips de intereses                                    |
| `item === null` sin error  | No aplica                                                     | No aplica                        | `Noticia no encontrada` (texto actual)          | No aplica                                             |

El mensaje de error se muestra en el cuerpo, con el mismo padding y color `theme.textSecondary` que los estados vacíos actuales. No hay reintento automático ni manual: se vuelve a consultar al remontar la pantalla o reabrir la app.

### Base de datos

Esta spec **no introduce tablas, columnas, políticas RLS ni migraciones**. `noticias` se sigue leyendo con `select("*")`. No se añaden consultas nuevas.

## Implementation plan

1. **Crear el componente de carga**  
   Crear `src/components/loading-indicator.tsx`:

   ```tsx
   export function LoadingIndicator({
     style,
   }: {
     style?: StyleProp<ViewStyle>;
   }) {
     const theme = useTheme();
     return (
       <View style={[styles.container, style]}>
         <ActivityIndicator size="large" color={theme.text} />
       </View>
     );
   }
   ```

   El contenedor usa `flex: 1`, `alignItems: "center"`, `justifyContent: "center"` y `padding: Spacing.four`. No recibe texto ni tamaño. Verificar con `npx tsc --noEmit` que el archivo compila.

2. **Renombrar `loading` a `isLoading` en los hooks**  
   Cambiar el estado y el valor devuelto en `src/hooks/use-noticias.ts`, `use-noticia.ts`, `use-noticias-relacionadas.ts`, `use-intereses-catalogo.ts` y `use-preferencias-intereses.ts`. Actualizar las desestructuraciones de `feed.tsx`, `top.tsx`, `noticia/[id].tsx` e `intereses.tsx` para que la app compile. Los textos de carga siguen iguales en este paso. Verificar con `npx tsc --noEmit` que no aparecen errores nuevos.

3. **Aplicar el spinner en el feed**  
   En `src/app/(tabs)/feed.tsx`, reemplazar el `SectionList` por el `LoadingIndicator` cuando `isLoading` sea `true`. Quitar el sufijo `(cargando...)` del título y la rama de carga del estado vacío. Mantener el resto igual. Verificar en Expo Go que al abrir el feed se ve el spinner y no `Sin noticias recientes`.

4. **Aplicar el spinner en Inicio**  
   En `src/app/(tabs)/top.tsx`, mostrar `LoadingIndicator` debajo del título mientras `isLoading` sea `true` y no renderizar las tarjetas. Añadir el mensaje `No se pudieron cargar las noticias` cuando `error` no sea `null`. Quitar el `(cargando...)` del subtítulo comentado. Verificar que al abrir Inicio no aparece `No hay noticias` durante la carga.

5. **Aplicar el spinner en el detalle**  
   En `src/app/noticia/[id].tsx`, sustituir el texto `Cargando...` de la rama `isLoading` por `LoadingIndicator`, conservando el `View` con el fondo del tema. Usar el `error` que ya devuelve `useNoticia`: si hay error y no hay ítem, mostrar `No se pudo cargar la noticia` con el mismo botón `Volver`. La sección de relacionadas no cambia y sigue sin spinner propio.

6. **Aplicar el spinner en Intereses**  
   En `src/app/(tabs)/intereses.tsx`, usar `isLoading: isLoadingCatalogo` e `isLoading: isLoadingPrefs`, y mostrar `LoadingIndicator` cuando la unión sea `true` y el catálogo esté vacío. Sustituir `Cargando intereses...` por el spinner. Si cualquiera de los dos hooks expone `error`, mostrar `No se pudieron cargar los intereses`. Verificar que los chips siguen funcionando después de cargar.

7. **Crear las utilidades de día**  
   Crear `src/utils/feed-days.ts` con `DIAS_CHIP`, `DiaChip`, `claveDia`, `obtenerFechaNoticia`, `construirChipsDias` y `filtrarNoticiasPorDia` según el modelo de datos. Verificar con un `console.log` temporal `construirChipsDias(new Date(2026, 10, 2))`: debe devolver 7 chips con claves `2026-11-02` a `2026-10-27` y etiquetas `Hoy`, `Ayer`, `sáb 31`, `vie 30`, `jue 29`, `mié 28`, `mar 27`. Retirar el log antes del commit.

8. **Añadir el encabezado fijo y el filtro**  
   En `feed.tsx`, envolver la pantalla en un `View` con `flex: 1` y fondo del tema. Añadir un encabezado fijo con el título `Noticias` y un `ScrollView` horizontal de chips. Añadir `chips`, `diaSeleccionado` y `noticiasDelDia` con los `useMemo` del modelo. Alimentar la lista con `noticiasDelDia`; de forma temporal, mantener el `SectionList` con una sola sección y ocultar su cabecera. Cada chip es un `Pressable` con `accessibilityRole="button"` y `accessibilityState={{ selected: chip.key === diaSeleccionado }}`; el seleccionado usa `theme.backgroundSelected` y `theme.text`, el resto `theme.backgroundElement` y `theme.textSecondary`. Verificar que al tocar `Ayer` la lista cambia y que el chip `Hoy` arranca seleccionado.

9. **Cambiar a `FlatList` y eliminar las cabeceras de fecha**  
   Sustituir el `SectionList` por una `FlatList` con `data={noticiasDelDia}`, el mismo `keyExtractor` y el mismo `renderItem` actuales. Eliminar el `useMemo` de `sections`, el `renderSectionHeader` y el estilo `date`. Mover el padding horizontal y el padding inferior al `contentContainerStyle` de la lista; el encabezado conserva su propio padding. El `ListEmptyComponent` muestra `No se pudieron cargar las noticias` si hay `error` y `Sin noticias para este día` si no. Verificar que al desplazar la lista el título y los chips siguen fijos.

10. **Limpiar y verificar**  
    Retirar imports y estilos que queden sin uso (`SectionList`, `sections`, `date`, textos de carga). Ejecutar `npx expo lint` y `npx tsc --noEmit`. Probar la matriz completa: Hoy, Ayer, un día vacío, un día con muchas filas, error sin red y regresión del watermark de SPEC 10.

## Acceptance criteria

Tarea 1:

- [ ] Existe `src/components/loading-indicator.tsx` y renderiza un `ActivityIndicator` con `size="large"` y `color={theme.text}`.
- [ ] Los 5 hooks exponen `isLoading`; ningún consumidor usa `loading`.
- [ ] El feed muestra el spinner mientras la consulta está en curso y no muestra `Sin noticias recientes` ni `Cargando noticias...`.
- [ ] Inicio muestra el spinner mientras la consulta está en curso y no muestra `No hay noticias`.
- [ ] El detalle muestra el spinner en lugar del texto `Cargando...`.
- [ ] Intereses muestra el spinner en lugar de `Cargando intereses...`.
- [ ] El título de cada pantalla sigue visible durante la carga.
- [ ] Con la consulta fallida, el feed y Inicio muestran `No se pudieron cargar las noticias`.
- [ ] Con la consulta fallida, el detalle muestra `No se pudo cargar la noticia` y el botón `Volver` funciona.
- [ ] Con la consulta fallida, Intereses muestra `No se pudieron cargar los intereses`.
- [ ] Ninguna pantalla muestra un texto de carga en lugar del spinner.

Tarea 2:

- [ ] El feed muestra exactamente 7 chips de día, sin chip "Todos".
- [ ] El orden es `Hoy`, `Ayer`, `sáb 31`, `vie 30`, `jue 29`, `mié 28`, `mar 27` para el 2 de noviembre de 2026.
- [ ] `Hoy` aparece seleccionado al abrir el feed.
- [ ] Tocar un chip muestra únicamente las noticias cuyo día local coincide con la clave del chip.
- [ ] El número de noticias de un día coincide con el conteo SQL para la zona horaria del dispositivo.
- [ ] Una noticia con `published_at` usa esa fecha aunque `created_at` sea de otro día.
- [ ] Una noticia sin `published_at` usa `created_at`.
- [ ] Una noticia sin `published_at` ni `created_at` válidos no aparece en ningún chip.
- [ ] Dentro del día, la noticia más reciente aparece primero.
- [ ] El título y los chips permanecen fijos mientras se desplaza la lista.
- [ ] Ya no hay cabeceras de fecha ni `SectionList` en el feed.
- [ ] Un día sin filas muestra `Sin noticias para este día` y los chips siguen utilizables.
- [ ] El chip seleccionado usa `theme.backgroundSelected` y `theme.text`; los demás usan `theme.backgroundElement` y `theme.textSecondary`.
- [ ] Al abrir el feed con filas nuevas, `marcarFeedVisto` sigue recibiendo el máximo `created_at` de la lista completa y el watermark de SPEC 10 avanza.
- [ ] La app sigue haciendo un único `select("*")` sobre `noticias`; no hay consultas nuevas ni cambios de esquema.

Calidad:

- [ ] `npx expo lint` no añade errores nuevos.
- [ ] `npx tsc --noEmit` no añade errores nuevos; los preexistentes de `src/hooks/use-color-scheme.web.ts` y `src/components/app-tabs.web.tsx` quedan fuera de esta spec.

## Verification

### Arranque

```powershell
cd "C:\Users\Pedro Ramírez\Documents\Proyectos\TechFeed-App"
npx expo start
```

Abrir la app en Expo Go y comprobar:

1. Al entrar a Noticias se ve el título, los 7 chips y el spinner; después aparece la lista de hoy.
2. `Hoy` está seleccionado. Al escribir esta spec (2 de noviembre, hora local) hoy todavía no tenía noticias, así que se muestra `Sin noticias para este día` centrado en el área de la lista.
3. Tocar `Ayer` muestra 109 noticias.
4. Tocar `sáb 31` muestra 115 noticias.
5. Tocar `vie 30` muestra 155 noticias.
6. Tocar `jue 29`, `mié 28` o `mar 27` muestra `Sin noticias para este día`.

Los conteos son los de la hora local del dispositivo en el momento de escribir esta spec y cambian con cada scrape. La comprobación que manda es la consulta SQL de la sección siguiente, no estos números.
7. Desplazar la lista: el título y los chips no se mueven.
8. Abrir una noticia, volver y confirmar que el chip seleccionado se conserva mientras la pestaña siga montada.
9. Abrir Inicio, el detalle de una noticia e Intereses y confirmar el spinner en cada uno.

### Conteos por día

Ajustar `America/Mexico_City` a la zona horaria del dispositivo antes de ejecutar:

```sql
select ((published_at at time zone 'America/Mexico_City')::date) as dia,
       count(*)::int as n
from public.noticias
where published_at is not null
group by 1
order by 1 desc;
```

El conteo de cada chip debe coincidir con la fila del día correspondiente. Las filas sin `published_at` usan `created_at`, pero hoy las 379 filas tienen `published_at`. Dev.to guarda `published_at` igual a `created_at` (la hora del scrape), así que sus noticias pertenecen al día local en que se ejecutó el pipeline, no al día UTC de la fuente.

### Error de red

1. Activar modo avión o detener la red del emulador.
2. Reabrir la app y entrar a Noticias: debe aparecer `No se pudieron cargar las noticias`, no un spinner infinito.
3. Repetir en Inicio, detalle e Intereses.
4. Desactivar el modo avión y reabrir: la carga debe recuperarse.

### Regresión de SPEC 10

1. Insertar una noticia de prueba con el SQL de SPEC 10.
2. Abrir Noticias y confirmar en Metro el log `[avisos]` con el watermark actualizado.
3. Volver a segundo plano y primer plano: no debe repetirse el aviso de las mismas noticias.
4. Borrar la fila de prueba con `delete from public.noticias where fuente = 'Prueba';`.

### Lint y tipos

```powershell
npx expo lint
npx tsc --noEmit
```

Se comparan los resultados con la línea base actual. No se aceptan errores nuevos.

## Decisions taken and discarded

- **Sí:** filtro en el cliente. `useNoticias` ya trae todas las filas y cambiar de día no genera peticiones; además conserva intacta la lógica del watermark de SPEC 10.
- **Sí:** `published_at` con fallback a `created_at`. Es la fecha que el feed ya muestra y la que el usuario percibe como fecha de la noticia. Hoy las 379 filas tienen `published_at`.
- **Sí:** día local del dispositivo. `Hoy` significa el día del usuario, igual que el agrupado actual con `toLocaleDateString()`.
- **Sí:** 7 días fijos, hoy incluido, aunque alguno esté vacío. Los chips siempre están en el mismo orden y no cambian de ancho al llegar noticias.
- **Sí:** sin chip "Todos". Siempre hay un día seleccionado; el histórico completo no forma parte de esta pantalla.
- **Sí:** `Hoy` por defecto. Es la vista más útil al abrir el feed. Si hoy no hay noticias, se muestra el estado vacío y el usuario cambia de chip.
- **Sí:** chips fijos y solo la lista se desplaza. Cambiar de día queda siempre a un toque.
- **Sí:** eliminar `SectionList` y las cabeceras de fecha. Con un solo día visible, la cabecera repetiría el chip.
- **Sí:** `FlatList` en lugar de `SectionList`. La lista ya no tiene secciones.
- **Sí:** etiquetas con un arreglo fijo de días en español. Evita diferencias de `Intl` entre Hermes, iOS y web.
- **Sí:** orden descendente dentro del día. Lo más reciente primero es el orden natural de un feed.
- **Sí:** excluir filas sin fecha. No pertenecen a ningún chip y el pipeline siempre escribe `published_at` y `created_at`.
- **Sí:** renombrar `loading` a `isLoading` en los 5 hooks, sin alias. Un solo nombre evita estados duplicados y `tsc` detecta cualquier consumidor olvidado.
- **Sí:** un componente `LoadingIndicator` compartido. Las cuatro pantallas muestran el mismo spinner y el mismo centrado.
- **Sí:** spinner sin texto. Es más limpio y el título de la pantalla ya da contexto.
- **Sí:** spinner con `theme.text`. Funciona en claro y oscuro sin añadir colores nuevos.
- **Sí:** mensajes de error simples, sin botón de reintento. Mantiene el alcance pequeño; el reintento natural es volver a entrar.
- **Sí:** la sección de relacionadas no lleva spinner propio. Mientras carga, simplemente no se muestra, como hoy.
- **No:** consultas por día a Supabase. Añaden peticiones y obligan a redefinir el watermark.
- **No:** chip "Todos", calendario o rangos de fecha. Se decidió que siempre haya un día seleccionado.
- **No:** persistir el día seleccionado. Al remontar la pestaña vuelve a `Hoy`; es el comportamiento esperado.
- **No:** skeletons, animaciones, haptics o pull-to-refresh. No aportan al objetivo y añaden superficie de cambio.
- **No:** contadores en los chips o chips deshabilitados. Un chip vacío sigue siendo seleccionable y muestra su estado vacío.
- **No:** renombrar `saving` a `isSaving`. No forma parte de la Tarea 1 y mezclaría dos refactorizaciones.
- **No:** limpiar los `console.log` de depuración. Es una tarea aparte para no mezclar cambios de comportamiento.
- **No:** tocar el esquema de `noticias`, el scraper o las notificaciones. La feature es solo de presentación en la app.

## Identified risks

| Risk                                                                | Mitigation                                                                                                                                               |
| :------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------- |
| La app queda abierta después de medianoche y los chips no cambian   | Los chips se calculan al montar. Al volver a entrar o remontar la pestaña se recalculan. No se añade un temporizador para no complicar el ciclo de vida. |
| El día local del dispositivo no coincide con el día UTC de la base  | Es el comportamiento decidido: `Hoy` es el día del usuario. La verificación SQL usa la zona del dispositivo.                                             |
| `published_at` nulo hace que una noticia vieja aparezca como de hoy | Se usa `created_at` como fallback. Hoy las 379 filas tienen `published_at`; el pipeline lo escribe siempre.                                              |
| El feed queda vacío al abrir si hoy no se ha ejecutado el scraper   | Es una consecuencia de `Hoy` por defecto. El usuario puede cambiar de chip inmediatamente.                                                               |
| El refactor rompe `marcarFeedVisto` al usar la lista filtrada       | El efecto de SPEC 10 sigue leyendo `noticias`, no `noticiasDelDia`. Hay un criterio de aceptación y una prueba de regresión dedicados.                   |
| El renombrado de `loading` deja un consumidor sin actualizar        | `npx tsc --noEmit` falla en cualquier desestructuración con el nombre viejo.                                                                             |
| Las noticias de más de 6 días dejan de ser visibles                 | Decisión explícita al quitar "Todos". El histórico completo, si se necesita, va en otra spec con calendario o chip "Todos".                              |
| El spinner no se ve porque la consulta es muy rápida                | Es correcto. El estado existe y se muestra mientras `isLoading` es `true`; para verificarlo se puede activar el modo avión o limitar la red.             |
| Las etiquetas de los chips dependen del idioma del dispositivo      | No dependen: se usa un arreglo fijo en español, no `Intl` ni `toLocaleDateString`.                                                                       |
| `FlatList` con el encabezado fuera pierde el padding inferior       | El `contentContainerStyle` de la lista incluye `insets.bottom + BottomTabInset + Spacing.three`, igual que el `SectionList` actual.                      |

## What is **not** in this spec

- Chip "Todos", calendario, rango de fechas o chips de más de 7 días.
- Consultas por día, paginación, scroll infinito o búsqueda.
- Persistencia del día seleccionado.
- Skeleton screens, animaciones, haptics, pull-to-refresh o botón de reintento.
- Spinner en la sección de noticias relacionadas.
- Contadores en los chips o chips deshabilitados.
- Renombrar `saving` a `isSaving`.
- Limpiar logs de depuración.
- Cambios en el esquema de `noticias`, el scraper o la lógica de notificaciones de SPEC 10.
- Diseño específico para web.

Cada uno de esos puntos, si se aborda, va en su propia spec.
