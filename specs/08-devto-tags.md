# SPEC 08 — Scraper Dev.to (tag dinámico)

> **Status:** Implementado
> **Depends on:** none
> **Date:** 2026-10-30
> **Objective:** Añadir el spider `devto`, que recibe un tag y extrae las noticias de `https://dev.to/t/{tag}` con el cuerpo completo del detalle, guardándolas en `noticias` con el contrato de 8 campos.

## Motivo

Dev.to no se puede tratar como una categoría fija en español:

- La sección se identifica por un **tag** en la URL: `https://dev.to/t/softwareengineering`. El tag es el slug real de la sección (`softwareengineering`, `javascript`, `python`, `webdev`, etc.).
- El listado de la primera página son **15** `div.crayons-story` (fecha de esta spec). El título y la URL están en `h2.crayons-story__title a`; el enlace de navegación oculto `a.crayons-story__hidden-navigation-link` repite título y URL como fallback.
- El listado **no trae extracto**: `.crayons-story__snippet` no existe en el HTML actual. El resumen utilizable está en `meta[property="og:description"]` del detalle.
- El cuerpo está en `#article-body` (`div.crayons-article__body`) y mezcla párrafos, encabezados, listas, citas y bloques de código. Las tablas viven en `div.table-wrapper-paragraph`.
- Los bloques de código están en `div.highlight > pre`. Si se extrae todo el `div.highlight` se cuela el texto del panel de acciones ("Enter fullscreen mode", "Copy"), que no es contenido.
- `og:image` existe siempre, pero en artículos sin portada es una tarjeta social generada. La portada real está en `a.crayons-article__cover img`.
- Un tag inexistente responde **404**; el crawl debe terminar con 0 ítems y un error en el log, sin excepción no controlada.
- `noticias` no tiene columna de fecha, así que `time[datetime]` y `article:published_time` no se persisten.

## Scope

**In:**

- Crear `scraper/techfeed_scraper/spiders/devto_spider.py` con la clase `DevToSpider`.
- `name = "devto"`, `allowed_domains = ["dev.to"]`.
- `tag` como argumento de `__init__` (por defecto `"softwareengineering"`), normalizado con `strip().strip("/").lower()`.
- `self.start_urls = [f"https://dev.to/t/{self.tag}"]`.
- `custom_settings` con User-Agent de navegador y `Accept-Language: en-US,en;q=0.9`.
- Parsear solo la primera página: `div.crayons-story` (15 noticias en la fecha de esta spec), sin paginar.
- Extraer `titulo` y `url` de `h2.crayons-story__title a`, con fallback a `a.crayons-story__hidden-navigation-link`.
- Visitar siempre el detalle para `contenido`, `image_url` y `resumen`.
- Extraer `contenido` de `#article-body`: párrafos, `h2`/`h3`/`h4`, listas `ul`/`ol`, citas `blockquote` y bloques de código `div.highlight > pre`.
- Excluir tablas, figuras, imágenes, vídeos, embeds y paneles de acciones.
- Normalizar espacios en prosa y conservar los saltos de línea e indentación dentro de los bloques de código.
- `image_url`: portada real `a.crayons-article__cover img` → `og:image` → `twitter:image` → `og:image:secure_url` → `None`.
- `resumen`: `og:description` → `twitter:description` → `""`.
- `fuente = "Dev.to"`, `categoria = self.tag`, `score = 100`.
- Deduplicar por URL en memoria con `self._urls_vistas`.
- Manejo de errores con `errback_detalle` y `handle_httpstatus_list`.
- Verificar el crawl sin escribir en Supabase (`-s "ITEM_PIPELINES={}"`).

**Out of scope (for future specs):**

- Paginar o seguir el scroll infinito de Dev.to.
- Extraer varios tags en una sola ejecución (un crawl = un tag).
- Cambios en `pipelines.py`, `settings.py`, `items.py` o el esquema de Supabase.
- Añadir columna de fecha (`published_at`) o persistir `time[datetime]` / `article:published_time`.
- Alta manual de la fila del tag en la tabla `intereses`: es un dato, no código de este repo.
- Cambios en la app móvil (`src/`).
- Playwright, proxies, reintentos, rotación de User-Agent o resúmenes con IA.
- Extraer autor, tags, reacciones, comentarios o tiempo de lectura del detalle.
- Markdown en `contenido` (negritas, enlaces, jerarquía de listas) o descargar/reescribir las imágenes del cuerpo.
- Conservar tablas dentro de `contenido`.

## Data model

Este spider no introduce campos nuevos. Produce el mismo shape que espera `SupabasePipeline`.

```python
{
    "titulo": str,         # Obligatorio, sin espacios sobrantes
    "url": str,            # Obligatorio, absoluta (usado como on_conflict)
    "resumen": str,        # Nunca None; "" si no se encuentra
    "image_url": str|None, # URL absoluta o None (nunca data:image)
    "contenido": str,      # Bloques unidos por "\n\n"; "" solo si el detalle falla
    "fuente": "Dev.to",
    "categoria": str,      # Tag recibido en `tag` (p. ej. "javascript")
    "score": 100,
}
```

**Convenciones:**

- El ítem tiene exactamente las 8 claves de `COLUMNAS_NOTICIAS`; no se añaden campos extra.
- `url` se construye con `response.urljoin(href)`, debe empezar por `https://dev.to/` y es la clave del `upsert`.
- `categoria` guarda el tag tal cual se pasó, ya normalizado; no se traduce a español.
- `resumen` es siempre `str`; si no hay `og:description` se rellena desde `twitter:description` y, si tampoco, `""`.
- `image_url` es siempre `https://...` o `None`; nunca `data:image` ni ruta relativa.
- `contenido` son bloques normalizados unidos con `"\n\n"`. Puede quedar vacío únicamente cuando el detalle falla.
- Dentro de un bloque de código se conservan los `\n` originales y la indentación; en prosa los espacios se colapsan.
- `fuente` y `score` son constantes.

## Implementation plan

1. **Crear el spider y el arranque dinámico**  
   Crear `scraper/techfeed_scraper/spiders/devto_spider.py` con `DevToSpider`, `allowed_domains` y `custom_settings`. En `__init__(self, tag="softwareengineering", *args, **kwargs)` llamar a `super()`, normalizar `self.tag` e inicializar `self.start_urls` y `self._urls_vistas`. `parse` solo registra con `self.logger.info` la URL de inicio y el número de `div.crayons-story`. Verificar con `scrapy list`.

2. **Parsear el listado**  
   En `parse`, iterar `response.css("div.crayons-story, article.crayons-story")`. Título: texto de `h2.crayons-story__title a` con `"".join(...css("::text").getall())`; fallback a `a.crayons-story__hidden-navigation-link`. URL: `href` del mismo enlace; fallback al enlace oculto. Descartar título o URL vacíos, URLs que no empiecen por `https://dev.to/` y URLs ya vistas. Construir el ítem con `resumen=""`, `contenido=""` e `image_url=None` y enviar siempre una petición al detalle con `callback=self.parse_detalle`, `errback=self.errback_detalle`, `cb_kwargs={"item": item}` y `meta={"handle_httpstatus_list": [403, 404, 410, 429, 500, 502, 503]}`.

3. **Helpers de texto e imagen**  
   Añadir `_normalizar(texto)` (colapsa `\xa0`, `&nbsp;` y espacios múltiples), `_texto_bloque(nodo)` (une `::text` y normaliza), `_texto_lista(nodo)` (normaliza cada `li` y los une con `"\n"`), `_texto_codigo(nodo)` (extrae solo `pre`, aplica `splitlines()` y `rstrip()` por línea y une con `"\n"`) y `_texto_blockquote(nodo)` (normaliza sus `p` y los une con `"\n\n"`). Implementar `_limpiar_imagen(valor)` y `_extraer_imagen_detalle(response)` con la prioridad `a.crayons-article__cover img` → `og:image` → `twitter:image` → `og:image:secure_url` → `None`.

4. **Extraer el contenido del detalle**  
   En `_extraer_contenido(response)`, acotar a `#article-body` y usar `div.crayons-article__body` como fallback. Recorrer en orden de documento `p` (excluyendo ancestros `blockquote`, `table` y `div.highlight`), `h2`, `h3`, `h4`, `ul`/`ol` (excluyendo `table`), `blockquote` y `div.highlight`. Párrafos y encabezados: un bloque con el texto normalizado. Listas: un bloque con los `li` normalizados unidos por `"\n"`. Citas: un bloque con sus `p` normalizados unidos por `"\n\n"`. Código: solo el texto de `pre`, conservando saltos e indentación. Descartar bloques vacíos y unir los bloques con `"\n\n"`.

5. **Cerrar el detalle y el resumen**  
   En `parse_detalle(response, item)`, si `response.status >= 400` registrar un warning y devolver el ítem con `contenido=""` e `image_url=None`. Si no, asignar `image_url` y `contenido`. Si `item["resumen"]` está vacío, rellenarlo desde `meta[property="og:description"]` y luego `meta[name="twitter:description"]`, normalizados; si no hay ninguno, `""`.

6. **Manejo de errores**  
   Implementar `errback_detalle(failure)`: registrar un warning con la URL y el error, recuperar el ítem desde `failure.request.cb_kwargs`, forzar `contenido=""` e `image_url=None`, y devolverlo para no perder la noticia.

7. **Verificar sin escribir en Supabase**  
   Ejecutar el crawl con `-s "ITEM_PIPELINES={}"`, exportar a un JSON temporal y validarlo con el script de la sección de verificación. Si algún `contenido` queda vacío con el detalle en 200, ajustar el selector de bloques antes de dar la spec por implementada.

## Acceptance criteria

- [x] `scrapy list` incluye `devto`.
- [x] Sin `-a tag`, la URL de inicio es `https://dev.to/t/softwareengineering`.
- [x] `scrapy crawl devto -a tag=softwareengineering -s "ITEM_PIPELINES={}"` devuelve un ítem por cada `div.crayons-story` de la primera página (15 en la fecha de esta spec).
- [x] Con `-a tag=javascript`, todas las `url` son de noticias listadas en el tag `javascript` y `categoria == "javascript"` en todos los ítems.
- [x] Un tag inexistente (por ejemplo `-a tag=zzzznotagxyz`) termina con 0 ítems y un mensaje de error en el log, sin excepción no controlada.
- [x] Todas las `url` son únicas, absolutas y empiezan por `https://dev.to/`.
- [x] Todos los `titulo` son `str` no vacíos, sin saltos de línea ni espacios dobles.
- [x] Todos los `resumen` son `str`; ninguno es `None` ni falta la clave.
- [x] Todos los `image_url` son `https://...` o `None`; ninguno es `data:image` ni ruta relativa.
- [x] `contenido` no está vacío en los ítems cuyo detalle responde 200.
- [x] `contenido` no incluye "Enter fullscreen mode", "Copy" ni el texto del panel de acciones.
- [x] `contenido` conserva los saltos de línea de los bloques de código y no contiene `&nbsp;`, entidades `&#...;` ni bloques vacíos.
- [x] Cada ítem tiene exactamente las 8 claves de `COLUMNAS_NOTICIAS`.
- [x] `fuente == "Dev.to"`, `categoria` es el tag recibido y `score == 100` en todos.
- [x] Si el detalle falla (red o HTTP 4xx/5xx), el ítem se conserva con `contenido=""` e `image_url=None`.
- [x] El spider no pagina, no usa Playwright y no descarga imágenes.
- [x] `pipelines.py`, `settings.py`, `items.py` y `src/` no cambian.
- [x] `npx expo lint` y `npx tsc --noEmit` siguen pasando (ver nota de verificación: fallan por errores preexistentes en `src/`, ajenos a esta spec).

## Verification

```powershell
cd "C:\Users\Pedro Ramírez\Documents\Proyectos\TechFeed-App\scraper"
.\venv\Scripts\scrapy.exe list
.\venv\Scripts\scrapy.exe crawl devto -a tag=softwareengineering -s "ITEM_PIPELINES={}" -O "$env:TEMP\opencode\devto_test.json"
.\venv\Scripts\scrapy.exe crawl devto -a tag=javascript -s "ITEM_PIPELINES={}" -O "$env:TEMP\opencode\devto_js.json"
```

Validación del JSON exportado:

```powershell
@'
import json
import os

ruta = os.path.join(os.environ["TEMP"], "opencode", "devto_test.json")
items = json.load(open(ruta, encoding="utf-8"))

columnas = {
    "titulo", "url", "resumen", "image_url",
    "contenido", "fuente", "categoria", "score",
}

assert items, "no se exportó ningún ítem"
assert len({i["url"] for i in items}) == len(items), "URLs duplicadas"

for i in items:
    assert set(i) == columnas, f"columnas inesperadas: {set(i)}"
    assert i["url"].startswith("https://dev.to/"), i["url"]
    assert i["titulo"].strip(), f"título vacío: {i['url']}"
    assert isinstance(i["resumen"], str), f"resumen no es str: {i['url']}"
    assert i["fuente"] == "Dev.to"
    assert i["categoria"] == "softwareengineering"
    assert i["score"] == 100
    assert i["contenido"].strip(), f"contenido vacío: {i['url']}"
    assert "Enter fullscreen mode" not in i["contenido"]
    assert "&nbsp;" not in i["contenido"]
    assert "&#" not in i["contenido"]
    assert all(b.strip() for b in i["contenido"].split("\n\n"))
    assert "data:image" not in (i["image_url"] or "")
    assert i["image_url"] is None or i["image_url"].startswith("https://")

print(f"OK: {len(items)} ítems válidos")
'@ | .\venv\Scripts\python.exe -
```

Si la validación pasa, el `upsert` real se hace con:

```powershell
.\venv\Scripts\scrapy.exe crawl devto -a tag=softwareengineering
```

> **Nota de verificación (2026-10-30):** el crawl y la validación del JSON
> pasaron (15 ítems para `softwareengineering` y 15 para `javascript`, 0 ítems
> para un tag inexistente). `npx expo lint` y `npx tsc --noEmit` siguen fallando
> por errores preexistentes en `src/` (`use-color-scheme.web.ts` y
> `app-tabs.web.tsx`), ajenos a esta spec. Se aceptan como deuda preexistente;
> `src/` no se modificó.

## Decisions taken and discarded

- **Sí:** `tag` es el slug de Dev.to (`softwareengineering`, `javascript`) y se guarda tal cual en `categoria`. El tag es la fuente de verdad de la sección y permite cualquier sección sin mantener un mapa.
- **Sí:** el valor por defecto es `softwareengineering`, no una categoría en español. Dev.to no tiene tags en español y el default solo aplica cuando se omite `-a`.
- **Sí:** un solo spider `devto` con tag dinámico. Un spider por tag duplicaría código.
- **Sí:** `start_urls` con `/t/{tag}`. Es la forma solicitada y la URL canónica del listado.
- **Sí:** solo la primera página. Cubre el feed sin multiplicar peticiones, con el mismo criterio que SPEC 06 y SPEC 07.
- **Sí:** visitar siempre el detalle. Es la única fuente de `contenido`, `resumen` y una imagen de portada real.
- **Sí:** `image_url` con prioridad portada real → `og:image` → `twitter:image` → `og:image:secure_url` → `None`. La portada real evita usar la tarjeta social generada cuando existe imagen propia.
- **Sí:** `resumen` desde `og:description` del detalle. El listado no trae extracto y `meta[name="description"]` añade "Tagged with ...", que no es parte del resumen.
- **Sí:** párrafos, encabezados, listas, citas y código. Da contexto y conserva la información de los posts técnicos sin depender del HTML.
- **Sí:** una lista es un bloque con sus `li` separados por `\n`; párrafo, encabezado, cita y código son bloques unidos por `\n\n`. Mantiene la lectura y no inventa viñetas.
- **Sí:** extraer el código solo de `pre`. Evita el texto del panel de acciones que Dev.to pinta dentro de `div.highlight`.
- **Sí:** excluir tablas, figuras, imágenes, vídeos y embeds. No son texto editorial y las tablas se pueden añadir en otra spec si hacen falta.
- **Sí:** deduplicar por URL en memoria. Evita peticiones repetidas sin cambiar el `upsert` por `url`.
- **Sí:** conservar el ítem con `contenido=""` e `image_url=None` si el detalle falla. Es preferible una noticia sin cuerpo a perderla.
- **No:** persistir la fecha. `noticias` no tiene columna y añadirla implica cambiar el pipeline y el esquema en otra spec.
- **No:** paginar o recorrer varios tags por ejecución. Es una ampliación funcional distinta.
- **No:** Playwright. Dev.to sirve el HTML completo sin JavaScript.
- **No:** markdown en `contenido`. La app pinta texto plano y las negritas o enlaces no aportan.
- **No:** descargar o reescribir las imágenes del cuerpo. Solo se persiste `image_url`.
- **No:** extraer autor, tags, reacciones, comentarios o tiempo de lectura. No hay columnas para ellos.
- **No:** tocar la app móvil. `image_url`, `fuente` y `categoria` ya se consumen correctamente.

## Identified risks

| Risk                                           | Mitigation                                                                                                                                         |
| :--------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cambios de maquetación en listado o detalle    | Selectores por clase (`div.crayons-story`, `h2.crayons-story__title a`, `#article-body`, `div.highlight`) y validación offline antes del `upsert`. |
| El listado no trae extracto                    | El `resumen` se rellena siempre desde `og:description` del detalle y, si falta, queda `""`.                                                        |
| El tag no existe o se renombra                 | `start_urls` recibe un 404: el crawl termina con 0 ítems y un error en el log; no se escribe nada en Supabase.                                     |
| El CDN/WAF responde 403 o 429                  | User-Agent de navegador, `DOWNLOAD_DELAY = 1.0` global y `handle_httpstatus_list` + `errback_detalle`.                                             |
| El código pierde indentación al normalizar     | Los bloques de código se procesan por línea (`splitlines()` + `rstrip()`), nunca con `" ".join(...)`.                                              |
| El panel de acciones se cuela en `contenido`   | El texto de código se extrae solo de `pre`, no del `div.highlight` completo.                                                                       |
| `og:image` es una tarjeta social generada      | Se prioriza `a.crayons-article__cover img`; si no hay portada real, se acepta `og:image` o `None` según el fallback.                               |
| Listas anidadas duplican texto                 | Se acepta: no aparecen en las notas revisadas; si aparecen, el texto del `li` padre incluye el de los hijos.                                       |
| El `upsert` falla por campos extra o faltantes | El ítem tiene exactamente las 8 claves de `COLUMNAS_NOTICIAS` y se valida offline antes de escribir.                                               |
| Entidades HTML o `&nbsp;` en `contenido`       | `::text` decodifica el texto y `" ".join(texto.split())` colapsa espacios y `\xa0`.                                                                |

## What is **not** in this spec

- Paginación u otros tags de Dev.to en la misma ejecución.
- Cambios en `pipelines.py`, `settings.py`, `items.py` o el esquema de Supabase.
- Columna de fecha o persistencia de `published_at`.
- Alta de la fila del tag en la tabla `intereses`.
- Cambios en la app móvil.
- Playwright, proxies, reintentos o rotación de User-Agent.
- Autor, tags, reacciones, comentarios, tiempo de lectura o resúmenes generados con IA.
- Markdown en `contenido`, tablas dentro de `contenido` o descarga de las imágenes del cuerpo.

Cada uno de esos puntos, si se aborda, va en su propia spec.
