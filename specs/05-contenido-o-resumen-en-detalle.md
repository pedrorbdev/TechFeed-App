# SPEC 05 — Contenido o resumen en detalle

> **Status:** Aprobado
> **Depends on:** none
> **Date:** 2026-10-26
> **Objective:** Mostrar `contenido` en el detalle de una noticia cuando tenga texto y usar `resumen` como fallback cuando esté ausente o vacío.

## Motivo

La pantalla de detalle obtiene la fila directamente de `noticias`, pero actualmente prioriza `resumen` y no contempla de forma explícita que `contenido` sea `null`, vacío o solo espacios. La selección debe priorizar el cuerpo completo y usar el resumen solo cuando no haya contenido utilizable.

## Scope

**In:**

- Aplicar la selección de texto en `src/app/noticia/[id].tsx`.
- Usar `contenido` si es un string con texto no blanco; si no, usar `resumen` si tiene texto no blanco.
- Dejar el texto seleccionado vacío cuando ambos campos sean `null`, estén vacíos o contengan solo espacios.
- Usar el mismo texto seleccionado para el cuerpo visible y el cálculo del tiempo de lectura.
- No modificar los valores almacenados en Supabase.

**Out of scope (for future specs):**

- Cambios en el feed u otras pantallas.
- Cambios en el scraper, los hooks de lectura o el esquema de Supabase.
- Escrituras o migraciones de datos para copiar `resumen` a `contenido`.
- Cambios de diseño, truncado del contenido o nuevos mensajes para el caso sin texto.

## Data model

Esta spec no introduce estructuras ni columnas nuevas. Reutiliza las columnas existentes `noticias.contenido` y `noticias.resumen`, ambas tratadas como texto que puede ser nulo.

## Implementation plan

1. En `src/app/noticia/[id].tsx`, resolver el texto visible con prioridad `contenido` → `resumen` → `""`. Considerar ausente un valor que no sea string o cuyo `trim()` quede vacío, sin alterar el texto seleccionado.
2. Usar el valor resuelto tanto en el cuerpo del detalle como en el cálculo del tiempo de lectura; conservar el comportamiento actual de no renderizar un párrafo cuando el valor final esté vacío.
3. Verificar los casos con contenido, contenido `null`, contenido vacío o en blanco, resumen ausente y ambos campos ausentes. Ejecutar `npx expo lint` y `npx tsc --noEmit`.

## Acceptance criteria

- [ ] Si `contenido` contiene texto, el detalle muestra `contenido` aunque `resumen` también tenga texto.
- [ ] Si `contenido` es `null`, vacío o solo espacios y `resumen` tiene texto, el detalle muestra `resumen`.
- [ ] Si `contenido` y `resumen` son `null`, vacíos o solo espacios, no se muestra texto en el cuerpo.
- [ ] El tiempo de lectura se calcula a partir del mismo texto que se muestra.
- [ ] La fila de Supabase no se modifica y ninguna otra pantalla cambia.
- [ ] `npx expo lint` y `npx tsc --noEmit` terminan sin errores nuevos.

## Decisions taken and discarded

- **Sí:** Priorizar `contenido` sobre `resumen`. El contenido completo es preferible cuando está disponible.
- **Sí:** Tratar `null`, cadena vacía y texto compuesto solo por espacios como contenido ausente. Evita mostrar un cuerpo en blanco y activa el fallback de forma consistente.
- **Sí:** Resolver el fallback en la pantalla de detalle y solo para lectura. No requiere cambios de esquema ni escrituras en Supabase.
- **No:** Aplicar el cambio al feed. El alcance solicitado es el contenido de la noticia en el detalle.
- **No:** Reemplazar permanentemente `contenido` con `resumen`. Se preservan los valores originales de la tabla.
- **No:** Mostrar un placeholder si ambos campos faltan. El cuerpo permanece sin texto, como se solicitó.

## What is **not** in this spec

- Cambios en el feed, scraper, hooks o esquema de Supabase.
- Persistir el resumen dentro de `contenido`.
- Truncar el contenido, rediseñar la pantalla o añadir un mensaje cuando ambos campos estén vacíos.

Cada uno de esos puntos, si se aborda, va en su propia spec.
