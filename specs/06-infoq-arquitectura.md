# SPEC 06 — Scraper InfoQ (arquitectura)

> **Status:** Aprobado
> **Depends on:** none
> **Date:** 2026-10-30
> **Objective:** Añadir el spider `infoq_arquitectura` que extrae las noticias de `https://www.infoq.com/architecture-design/news/` y las guarda en `noticias` con el mismo contrato de 8 campos que el resto de fuentes.

## Motivo

El listado de `/architecture-design/news/` no sirve por sí solo para el feed:

- Las cards de noticias (`ul[data-tax="news"] > li[data-path]`) **no traen imagen**. Las cards que sí la traen son de `taxonomy="articles"` (artículos y presentaciones), que quedan fuera de esta sección.
- El cuerpo completo está en `div.article__data p`. El JSON-LD de la página no incluye `articleBody` y su `image` es el logo genérico de InfoQ, no la imagen de la noticia.
- La imagen usable está en `og:image` / `twitter:image` del detalle (`https://res.infoq.com/...`).
- `noticias` no tiene columna de fecha, así que `span.card__date` y `datePublished` no se persisten.

## Scope

**In:**

- Crear `scraper/techfeed_scraper/spiders/infoq_spider.py` con la clase `InfoqArquitecturaSpider`.
- `name = "infoq_arquitectura"`, `allowed_domains = ["www.infoq.com"]`, `start_urls = ["https://www.infoq.com/architecture-design/news/"]`.
- `custom_settings` con User-Agent de navegador y `Accept-Language: en-US,en;q=0.9`.
- Parsear solo la primera página: `ul[data-tax="news"] > li[data-path]` (15 noticias en la fecha de esta spec), sin seguir `rel="next"`.
- Extraer `titulo` de `h3.card__title a`, `url` con `response.urljoin(href)` y `resumen` de `p.card__excerpt`.
- Visitar siempre el detalle para `contenido` (`div.article__data p`) e `image_url` (`og:image` → `twitter:image`).
- Normalizar espacios, descartar párrafos vacíos, `&nbsp;` y la biografía del autor.
- `fuente = "InfoQ"`, `categoria = "arquitectura"`, `score = 100`.
- Deduplicar por URL en memoria con `self._urls_vistas`.
- Manejo de errores con `errback_detalle` y `handle_httpstatus_list`.
- Verificar el crawl sin escribir en Supabase (`-s "ITEM_PIPELINES={}"`).

**Out of scope (for future specs):**

- Paginar o seguir `rel="next"`.
- Otras secciones de InfoQ.
- Cambios en `pipelines.py`, `settings.py`, `items.py` o el esquema de Supabase.
- Añadir columna de fecha (`published_at`) o persistir `span.card__date`.
- Alta manual de la fila `arquitectura` en la tabla `intereses` de Supabase: es un dato, no código de este repo.
- Cambios en la app móvil (`src/`).
- Playwright, proxies, reintentos, rotación de User-Agent o resúmenes con IA.
- Extraer autor, topics o tiempo de lectura.

## Data model

Este spider no introduce campos nuevos. Produce el mismo shape que espera `SupabasePipeline`.

```python
{
    "titulo": str,        # Obligatorio, sin espacios sobrantes
    "url": str,           # Obligatorio, absoluta (usado como on_conflict)
    "resumen": str,       # Nunca None; "" si no se encuentra
    "image_url": str|None,# URL absoluta o None (nunca data:image)
    "contenido": str,     # Párrafos unidos por "\n\n"; "" solo si el detalle falla
    "fuente": "InfoQ",
    "categoria": "arquitectura",
    "score": 100,
}
```

**Convenciones:**

- El ítem tiene exactamente las 8 claves de `COLUMNAS_NOTICIAS`; no se añaden campos extra.
- `url` se construye con `response.urljoin(href)`, debe empezar por `https://www.infoq.com/news/` y es la clave del `upsert`.
- `resumen` es siempre `str`; si no hay excerpt se rellena desde `og:description` del detalle y, si tampoco, `""`.
- `image_url` es siempre `https://...` o `None`; nunca `data:image`, ruta relativa ni el logo `assets.infoq.com/resources/en/infoQ-logo-big.jpg`.
- `contenido` son párrafos normalizados unidos con `"\n\n"`. Puede quedar vacío únicamente cuando el detalle falla.
- `fuente`, `categoria` y `score` son constantes.

## Implementation plan

1. **Crear el spider y los helpers**  
   Crear `scraper/techfeed_scraper/spiders/infoq_spider.py` con `InfoqArquitecturaSpider`, `start_urls`, `allowed_domains` y `custom_settings`. Añadir `_normalizar(texto)`, `_texto_nodos(nodos)`, `_limpiar_imagen(valor)`, `_extraer_imagen_detalle(response)` y `_extraer_contenido(response)`. Sin `parse` todavía. Verificar con `scrapy list`.

2. **Parsear el listado**  
   En `parse`, iterar `response.css('ul[data-tax="news"] > li[data-path]')`. Título: `h3.card__title a` con `string(.)` y fallback `::attr(title)`. URL: `href` del mismo enlace. Resumen: `p.card__excerpt`. Descartar título o URL vacíos, URLs que no empiecen por `https://www.infoq.com/news/` y URLs ya vistas. Construir el ítem con `contenido=""` e `image_url=None` y enviar siempre una petición al detalle con `callback=self.parse_detalle`, `errback=self.errback_detalle`, `cb_kwargs={"item": item}` y `meta={"handle_httpstatus_list": [403, 404, 410, 429, 500, 502, 503]}`. Registrar el número de tarjetas encontradas con `self.logger.info`.

3. **Parsear el detalle**  
   En `parse_detalle(response, item)`, si `response.status >= 400` registrar un warning y devolver el ítem con `contenido=""`. Si no, asignar `item["image_url"] = self._extraer_imagen_detalle(response)` e `item["contenido"] = self._extraer_contenido(response)`. Si `item["resumen"]` está vacío, rellenarlo desde `meta[property="og:description"]` normalizado. Devolver el ítem.

4. **Manejo de errores**  
   Implementar `errback_detalle(failure)`: registrar un warning con la URL y el error, recuperar el ítem desde `failure.request.cb_kwargs`, asegurar `contenido=""` e `image_url` conservado o `None`, y devolverlo para no perder la noticia.

5. **Verificar sin escribir en Supabase**  
   Ejecutar el crawl con `-s "ITEM_PIPELINES={}"`, exportar a un JSON temporal y validarlo con el script de la sección de verificación. Ajustar selectores si algún `contenido` queda vacío con el detalle en 200.

## Acceptance criteria

- [ ] `scrapy list` incluye `infoq_arquitectura`.
- [ ] El crawl devuelve un ítem por cada `li[data-path]` del `ul[data-tax="news"]` (15 en la fecha de esta spec).
- [ ] No se emite ningún ítem de las cards con `taxonomy="articles"` ni de otras secciones.
- [ ] Todas las `url` son únicas, absolutas y empiezan por `https://www.infoq.com/news/`.
- [ ] Todos los `titulo` son `str` no vacíos, sin saltos de línea ni espacios dobles.
- [ ] Todos los `resumen` son `str`; ninguno es `None` ni falta la clave.
- [ ] Todos los `image_url` son `https://...` o `None`; ninguno es `data:image`, ruta relativa ni `infoQ-logo-big`.
- [ ] `contenido` no está vacío en los ítems cuyo detalle responde 200.
- [ ] `contenido` no incluye "About the Author" ni la biografía del autor.
- [ ] `contenido` no contiene párrafos vacíos, `&nbsp;` ni saltos de línea dentro de un párrafo.
- [ ] Cada ítem tiene exactamente las 8 claves de `COLUMNAS_NOTICIAS`.
- [ ] `fuente == "InfoQ"`, `categoria == "arquitectura"` y `score == 100` en todos.
- [ ] Si el detalle falla (red o HTTP 4xx/5xx), el ítem se conserva con `contenido=""`.
- [ ] El spider no sigue `rel="next"` ni usa Playwright.
- [ ] `pipelines.py`, `settings.py`, `items.py` y `src/` no cambian.
- [ ] `npx expo lint` y `npx tsc --noEmit` siguen pasando.

## Verification

```powershell
cd "C:\Users\Pedro Ramírez\Documents\Proyectos\TechFeed-App\scraper"
.\venv\Scripts\scrapy.exe list
.\venv\Scripts\scrapy.exe crawl infoq_arquitectura -s "ITEM_PIPELINES={}" -O "$env:TEMP\opencode\infoq_test.json"
```

Validación del JSON exportado:

```powershell
@'
import json
import os

ruta = os.path.join(os.environ["TEMP"], "opencode", "infoq_test.json")
items = json.load(open(ruta, encoding="utf-8"))

columnas = {
    "titulo", "url", "resumen", "image_url",
    "contenido", "fuente", "categoria", "score",
}

assert items, "no se exportó ningún ítem"
assert len({i["url"] for i in items}) == len(items), "URLs duplicadas"

for i in items:
    assert set(i) == columnas, f"columnas inesperadas: {set(i)}"
    assert i["url"].startswith("https://www.infoq.com/news/"), i["url"]
    assert i["titulo"].strip(), f"título vacío: {i['url']}"
    assert isinstance(i["resumen"], str), f"resumen no es str: {i['url']}"
    assert i["fuente"] == "InfoQ"
    assert i["categoria"] == "arquitectura"
    assert i["score"] == 100
    assert i["contenido"].strip(), f"contenido vacío: {i['url']}"
    assert "About the Author" not in i["contenido"]
    assert "&nbsp;" not in i["contenido"]
    assert all(p.strip() for p in i["contenido"].split("\n\n"))
    assert "data:image" not in (i["image_url"] or "")
    assert "infoQ-logo-big" not in (i["image_url"] or "")
    assert i["image_url"] is None or i["image_url"].startswith("https://")

print(f"OK: {len(items)} ítems válidos")
'@ | .\venv\Scripts\python.exe -
```

Si la validación pasa, el `upsert` real se hace con:

```powershell
.\venv\Scripts\scrapy.exe crawl infoq_arquitectura
```

## Decisions taken and discarded

- **Sí:** `name = "infoq_arquitectura"`. Sigue el patrón fuente + sección del spider anterior y deja espacio a otras secciones de InfoQ.
- **Sí:** `categoria = "arquitectura"`. Coincide con la sección; la fila correspondiente en `intereses` se crea manualmente en Supabase y no forma parte del código.
- **Sí:** Solo la primera página. Cubre el historial de 7 días del feed sin paginar ni multiplicar peticiones.
- **Sí:** Visitar siempre el detalle. Es la única fuente de `contenido` y de una imagen de buena resolución.
- **Sí:** `og:image` → `twitter:image` → `None`. No se usa el `image` del JSON-LD porque es el logo genérico de InfoQ.
- **Sí:** `div.article__data p` excluyendo `.author-section-full`. El cuerpo real no tiene encabezados internos y la biografía del autor está dentro del mismo contenedor.
- **Sí:** User-Agent de navegador en `custom_settings`. El sitio está detrás de un CDN/WAF; se limita a este spider para no alterar a los demás.
- **Sí:** Deduplicar por URL en memoria. Evita peticiones repetidas sin cambiar el `upsert` por `url`.
- **Sí:** Conservar el ítem con `contenido=""` si el detalle falla. Es preferible una noticia sin cuerpo a perderla por un error puntual.
- **Sí:** Rellenar `resumen` con `og:description` cuando falte el excerpt. Evita enviar cadenas vacías cuando el listado cambia.
- **No:** Persistir la fecha. `noticias` no tiene columna y añadirla implica cambiar el pipeline y el esquema en otra spec.
- **No:** Paginar o cubrir otras secciones. Es una ampliación funcional distinta.
- **No:** Playwright. InfoQ sirve el HTML completo sin JavaScript.
- **No:** Filtro de párrafos de relleno tipo Xataka. El cuerpo de InfoQ no los tiene; solo se descartan vacíos y la biografía.
- **No:** Extraer autor, topics o tiempo de lectura. No hay columnas para ellos.
- **No:** Tocar la app móvil. `image_url`, `fuente` y `categoria` ya se consumen correctamente.

## Identified risks

| Risk                                           | Mitigation                                                                                                                                              |
| :--------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Cambios de maquetación en listado o detalle    | Selectores con fallback (`h3.card__title a` → `::attr(title)`; `p.card__excerpt` → `""`; `div.article__data p` → `div.article p`) y validación offline. |
| El CDN/WAF responde 403 o 429                  | User-Agent de navegador, `DOWNLOAD_DELAY = 1.0` global y `handle_httpstatus_list` + `errback_detalle`.                                                  |
| El listado no trae imagen                      | Siempre se visita el detalle; si falla, `image_url = None` y la app no reserva espacio (SPEC 03).                                                       |
| El detalle incluye secciones no editoriales    | Selector acotado a `div.article__data p` y exclusión de `.author-section-full`.                                                                         |
| La paginación o el número de noticias cambia   | La validación compara contra los `li[data-path]` reales del listado, no contra un 15 fijo.                                                              |
| El `upsert` falla por campos extra o faltantes | El ítem tiene exactamente las 8 claves de `COLUMNAS_NOTICIAS` y se valida offline antes de escribir.                                                    |
| Entidades HTML o `&nbsp;` en `contenido`       | `string(.)` decodifica el texto y `" ".join(texto.split())` colapsa espacios y `\xa0`.                                                                  |

## What is **not** in this spec

- Paginación u otras secciones de InfoQ.
- Cambios en `pipelines.py`, `settings.py`, `items.py` o el esquema de Supabase.
- Columna de fecha o persistencia de `published_at`.
- Alta de la fila `arquitectura` en la tabla `intereses`.
- Cambios en la app móvil.
- Playwright, proxies, reintentos o rotación de User-Agent.
- Autor, topics, tiempo de lectura o resúmenes generados con IA.

Cada uno de esos puntos, si se aborda, va en su propia spec.
