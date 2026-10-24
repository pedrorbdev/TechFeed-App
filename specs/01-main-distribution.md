# SPEC 01 — Distribución principal de la app

> **Status:** Aprobado
> **Depends on:** none
> **Date:** 2026-10-23
> **Objective:** Crear la distribución principal con 3 tabs (Top, Mi Feed, Intereses) usando solo datos mock, enfocando únicamente en la parte visual.

## Scope

**In:**

- Crear navegación principal con 3 tabs: `Top`, `Mi Feed`, `Intereses`.
- **Top:** Vista destacada con lo más importante del día (datos mock).
- **Mi Feed:** Historial de los últimos 7 días agrupado por fecha (datos mock).
- **Intereses:** Panel visual de control de temas/categorías usando chips o toggles (videojuegos, IA, programación, ciberseguridad, hardware, etc.), solo visual.
- Reemplazar la distribución actual (`Home` + `Explore`) por esta nueva distribución, reutilizando el patrón de `NativeTabs` existente.
- Crear las screens correspondientes en `src/app/` siguiendo el patrón de Expo Router.
- Usar datos mock únicamente para poblar las vistas.

**Out of scope (for future specs):**

- Todo el backend: integración con Supabase, queries, persistencia, notificaciones, etc.
- Lógica de filtrado funcional (solo visual en la pantalla Intereses).
- Autenticación, configuración persistente, o sincronización.
- Cualquier otra funcionalidad fuera de la navegación y vistas visuales con mock.

## Data model

This feature introduces mock data structures for UI purposes only.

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

type FeedGroup = {
  date: string; // YYYY-MM-DD
  items: NewsItem[];
};

type InterestCategory = {
  id: string;
  label: string;
  selected: boolean; // visual only
};
```

Conventions:

- `publishedAt` usar formato ISO 8601.
- Agrupar `Mi Feed` por fecha (descendente) mostrando últimos 7 días con datos mock.
- `isFeatured` para destacar en `Top`.

## Implementation plan

1. **Actualizar `src/components/app-tabs.tsx`**  
   Reemplazar tabs `index` (Home) y `explore` por `top`, `feed`, `intereses`. Mantener uso de `NativeTabs` y estilos según tema.

2. **Crear rutas en `src/app/`**  
   Crear `src/app/top.tsx`, `src/app/feed.tsx`, `src/app/intereses.tsx`. Eliminar o dejar de usar `src/app/index.tsx` y `src/app/explore.tsx` según convenga al routing (mantener archivos solo si no rompen, pero el objetivo es reemplazar la distribución).

3. **Crear datos mock**  
   Crear `src/data/mock-news.ts` con items distribuidos en los últimos 7 días, marcando uno o varios como destacados para `Top`. Crear `src/data/mock-interests.ts` con categorías mock (videojuegos, IA, programación, ciberseguridad, hardware, etc.) con `selected` por defecto para visualización.

4. **Implementar pantalla `Top`**  
   Mostrar vista destacada (hero/card principal) con el/los items `isFeatured`, lista de destacados o destacados del día. Solo visual.

5. **Implementar pantalla `Mi Feed`**  
   Agrupar items mock por `publishedAt` (YYYY-MM-DD), ordenar por fecha descendente, mostrar últimos 7 días. Renderizar grupos con header de fecha y lista de items.

6. **Implementar pantalla `Intereses`**  
   Renderizar grid/lista de chips/toggles con `mock-interests`. Estado visual únicamente (toggle cambia apariencia, sin persistencia).

7. **Ajustes de layout/routing**  
   Asegurar que `src/app/_layout.tsx` siga mostrando `AppTabs` correctamente con las nuevas rutas.

## Acceptance criteria

- [ ] Barra de tabs muestra `Top`, `Mi Feed`, `Intereses` en lugar de `Home` y `Explore`.
- [ ] `src/app/top.tsx` renderiza una vista destacada con datos mock.
- [ ] `src/app/feed.tsx` agrupa noticias mock por fecha de los últimos 7 días y las muestra correctamente.
- [ ] `src/app/intereses.tsx` muestra chips/toggles visuales para categorías mock (incluyendo videojuegos, IA, programación, ciberseguridad, hardware).
- [ ] Navegación entre tabs funciona sin errores.
- [ ] Solo se usan datos mock, sin llamadas a Supabase o backend.
- [ ] No se ha modificado lógica de backend o configuración de infra fuera de routing/UI.

## Decisions taken and discarded

- **Yes:** Reemplazar tabs actuales por `Top`, `Mi Feed`, `Intereses`. Coincide con el objetivo del feed curado descrito en README.
- **Yes:** Usar datos mock únicamente. Alineado con "sólo vamos a trabajar en la parte visual".
- **Yes:** Mantener patrón `NativeTabs` existente para minimizar cambios.
- **No:** Implementar lógica de filtrado/persistencia. Queda fuera por alcance.
- **No:** Mantener `Home`/`Explore` como tabs principales. Se reemplazan según lo decidido.

## Identified risks

| Risk                                                  | Mitigation                                                                                                          |
| :---------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------ |
| Cambios rompen routing si se eliminan archivos usados | Verificar rutas en `NativeTabs` y layout. Si es necesario, mantener archivos temporalmente hasta que todo funcione. |
| Fechas mock poco realistas dificultan agrupado        | Usar fechas de los últimos 7 días relativas a hoy para asegurar agrupado correcto.                                  |

## What is not in this spec

- Integración con Supabase o cualquier backend.
- Persistencia de intereses o configuración.
- Notificaciones push.
- Funcionalidad de búsqueda/filtros operativa.
- Autenticación.
- Cambios a infraestructura fuera de navegación/UI visual.
