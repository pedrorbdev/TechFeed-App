# SPEC 07 — Scraper GitHub Blog (categoría dinámica)

> **Status:** Aprobado
> **Depends on:** none
> **Date:** 2026-10-30
> **Objective:** Añadir el spider `github_blog`, que recibe un slug de categoría y extrae las noticias de `https://github.blog/category/{categoria}/` con el cuerpo completo del detalle, guardándolas en `noticias` con el contrato de 8 campos.

## Motivo

La categoría de GitHub Blog no se puede tratar como un texto libre en español:

- `https://github.blog/category/ingeniería/` responde **404**. Las categorías reales son slugs en inglés: `engineering`, `security`, `open-source`, `ai-and-ml`. `https://github.blog/category/engineering/` responde **301** a `https://github.blog/engineering/`.
- El listado son 19 `article.post-card` (fecha de esta spec). El título y la URL están en `a.post-card__link`, el extracto en `div.color-fg-muted p` y la imagen en `img.tease-thumbnail__img` a 400×212.
- El listado mezcla notas cross-posted: 5 de las 19 tarjetas de `engineering` cuelgan de `/ai-and-ml/` o `/security/`. Filtrar por prefijo de URL perdería noticias que GitHub sí publica en la categoría.
- El cuerpo está en `section.post__content`, con bloques `wp-block-*`. Los párrafos llegan envueltos en un `<html><body>` anidado que lxml aplana, así que los selectores de hijo directo funcionan.
- Dentro de `section.post__content` también viven "Tags:" (`ul.post-tags`) y "Written by" (`article.author-bio`). No son cuerpo y hay que excluirlos.
- `og:image` del detalle da 1920×1080 frente a 400×212 del listado, y el detalle se visita igual para `contenido`.
- `noticias` no tiene columna de fecha, así que `time[datetime]` y `article:published_time` no se persisten.

## Scope

**In:**

- Crear `scraper/techfeed_scraper/spiders/github_spider.py` con la clase `GithubBlogSpider`.
- `name = "github_blog"`, `allowed_domains = ["github.blog"]`.
- `categoria` como argumento de `__init__` (por defecto `"engineering"`), normalizada con `strip().strip("/").lower()`.
- `self.start_urls = [f"https://github.blog/category/{self.categoria}/"]`.
- `custom_settings` con User-Agent de navegador y `Accept-Language: en-US,en;q=0.9`.
- Parsear solo la primera página: `article.post-card` (19 noticias en la fecha de esta spec), sin seguir `link rel="next"`.
- No filtrar por prefijo de URL: se acepta cualquier enlace `https://github.blog/...` del listado.
- Extraer `titulo` y `url` de `a.post-card__link`, y `resumen` de `div.color-fg-muted p` dentro de la tarjeta.
- Visitar siempre el detalle para `contenido` (`section.post__content`) e `image_url` (`og:image` → `twitter:image` → `og:image:secure_url`).
- Contenido con párrafos, encabezados, listas y bloques de código, excluyendo autor, tags, figuras, tablas, imágenes, vídeos y embeds.
- Normalizar espacios en prosa y conservar los saltos de línea dentro de los bloques de código.
- `fuente = "GitHub Blog"`, `categoria = self.categoria`, `score = 100`.
- Deduplicar por URL en memoria con `self._urls_vistas`.
- Manejo de errores con `errback_detalle` y `handle_httpstatus_list`.
- Verificar el crawl sin escribir en Supabase (`-s "ITEM_PIPELINES={}"`).

**Out of scope (for future specs):**

- Paginar o seguir `link rel="next"`.
- Extraer varias categorías en una sola ejecución (un crawl = un slug).
- Cambios en `pipelines.py`, `settings.py`, `items.py` o el esquema de Supabase.
- Añadir columna de fecha (`published_at`) o persistir `time[datetime]` / `article:published_time`.
- Alta manual de la fila de la categoría en la tabla `intereses`: es un dato, no código de este repo.
- Cambios en la app móvil (`src/`).
- Playwright, proxies, reintentos, rotación de User-Agent o resúmenes con IA.
- Extraer autor, tags, tiempo de lectura o categorías del detalle.
- Markdown en `contenido` (negritas, enlaces, jerarquía de listas) o descargar/reescribir las imágenes del cuerpo.

## Data model

Este spider no introduce campos nuevos. Produce el mismo shape que espera `SupabasePipeline`.

```python
{
    "titulo": str,         # Obligatorio, sin espacios sobrantes
    "url": str,            # Obligatorio, absoluta (usado como on_conflict)
    "resumen": str,        # Nunca None; "" si no se encuentra
    "image_url": str|None, # URL absoluta o None (nunca data:image)
    "contenido": str,      # Bloques unidos por "\n\n"; "" solo si el detalle falla
    "fuente": "GitHub Blog",
    "categoria": str,      # Slug recibido en `categoria` (p. ej. "engineering")
    "score": 100,
}
```

**Convenciones:**

- El ítem tiene exactamente las 8 claves de `COLUMNAS_NOTICIAS`; no se añaden campos extra.
- `url` se construye con `response.urljoin(href)`, debe empezar por `https://github.blog/` y es la clave del `upsert`.
- `categoria` guarda el slug tal cual se pasó, ya normalizado; no se traduce a español.
- `resumen` es siempre `str`; si no hay extracto se rellena desde `og:description` del detalle y, si tampoco, `""`.
- `image_url` es siempre `https://...` o `None`; nunca `data:image` ni ruta relativa.
- `contenido` son bloques normalizados unidos con `"\n\n"`. Puede quedar vacío únicamente cuando el detalle falla.
- Dentro de un bloque de código se conservan los `\n` originales; en prosa los espacios se colapsan.
- `fuente` y `score` son constantes.

## Implementation plan

1. **Crear el spider y el arranque dinámico**  
   Crear `scraper/techfeed_scraper/spiders/github_spider.py` con `GithubBlogSpider`, `allowed_domains` y `custom_settings`. En `__init__(self, categoria="engineering", *args, **kwargs)` llamar a `super()`, normalizar `self.categoria` e inicializar `self.start_urls` y `self._urls_vistas`. `parse` solo registra con `self.logger.info` la URL de inicio y el número de `article.post-card`. Verificar con `scrapy list`.

2. **Parsear el listado**  
   En `parse`, iterar `response.css("article.post-card")`. Título: texto de `a.post-card__link` con `" ".join(...css("::text").getall())`. URL: `href` del mismo enlace. Resumen: primer `div.color-fg-muted p` de la tarjeta. Descartar título o URL vacíos, URLs que no empiecen por `https://github.blog/` y URLs ya vistas. Construir el ítem con `contenido=""` e `image_url=None` y enviar siempre una petición al detalle con `callback=self.parse_detalle`, `errback=self.errback_detalle`, `cb_kwargs={"item": item}` y `meta={"handle_httpstatus_list": [403, 404, 410, 429, 500, 502, 503]}`.

3. **Helpers de texto e imagen**  
   Añadir `_normalizar(texto)` (colapsa `\xa0`, `&nbsp;` y espacios múltiples), `_texto_bloque(nodo)` (une `::text` y normaliza) y `_limpiar_imagen(valor)` (descarta vacío, `data:image`, convierte `//` en `https:` y exige `http`). Implementar `_extraer_imagen_detalle(response)` con la prioridad `og:image` → `twitter:image` → `og:image:secure_url` → `None`.

4. **Extraer el contenido del detalle**  
   En `_extraer_contenido(response)`, acotar a `section.post__content` y recorrer en orden de documento `p.wp-block-paragraph`, `h2.wp-block-heading, h3.wp-block-heading, h4.wp-block-heading`, `ul.wp-block-list, ol.wp-block-list` y `div.wp-block-code-wrapper`. Párrafos y encabezados: un bloque con el texto normalizado. Listas: un bloque con los `li` normalizados unidos por `"\n"`. Código: texto de `pre.wp-block-code` con `splitlines()` y `rstrip()` por línea, unido por `"\n"`. Descartar bloques vacíos y cualquier nodo con ancestro `article.author-bio` o `ul.post-tags`. Unir los bloques con `"\n\n"`.

5. **Cerrar el detalle y el resumen**  
   En `parse_detalle(response, item)`, si `response.status >= 400` registrar un warning y devolver el ítem con `contenido=""` e `image_url=None`. Si no, asignar `image_url` y `contenido`. Si `item["resumen"]` está vacío, rellenarlo desde `meta[property="og:description"]` y luego `meta[name="twitter:description"]`, normalizados; si no hay ninguno, `""`.

6. **Manejo de errores**  
   Implementar `errback_detalle(failure)`: registrar un warning con la URL y el error, recuperar el ítem desde `failure.request.cb_kwargs`, forzar `contenido=""` e `image_url=None`, y devolverlo para no perder la noticia.

7. **Verificar sin escribir en Supabase**  
   Ejecutar el crawl con `-s "ITEM_PIPELINES={}"`, exportar a un JSON temporal y validarlo con el script de la sección de verificación. Si algún `contenido` queda vacío con el detalle en 200, ajustar el selector de bloques antes de dar la spec por implementada.

## Acceptance criteria

- [ ] `scrapy list` incluye `github_blog`.
- [ ] Sin `-a categoria`, la URL de inicio es `https://github.blog/category/engineering/`.
- [ ] `scrapy crawl github_blog -a categoria=engineering -s "ITEM_PIPELINES={}"` devuelve un ítem por cada `article.post-card` de la primera página (19 en la fecha de esta spec).
- [ ] Con `-a categoria=security`, todas las `url` son de noticias listadas en la categoría `security` y `categoria == "security"` en todos los ítems.
- [ ] Un slug inexistente (por ejemplo `-a categoria=cloud`) termina con 0 ítems y un mensaje de error en el log, sin excepción no controlada.
- [ ] Todas las `url` son únicas, absolutas y empiezan por `https://github.blog/`.
- [ ] Las notas cross-posted cuya `url` cuelga de `/ai-and-ml/` o `/security/` se conservan cuando aparecen en el listado de la categoría.
- [ ] Todos los `titulo` son `str` no vacíos, sin saltos de línea ni espacios dobles.
- [ ] Todos los `resumen` son `str`; ninguno es `None` ni falta la clave.
- [ ] Todos los `image_url` son `https://...` o `None`; ninguno es `data:image` ni ruta relativa.
- [ ] `contenido` no está vacío en los ítems cuyo detalle responde 200.
- [ ] `contenido` no incluye "Written by", "Tags:", la biografía del autor ni los enlaces de compartir.
- [ ] `contenido` conserva los saltos de línea de los bloques de código y no contiene `&nbsp;`, entidades `&#...;` ni bloques vacíos.
- [ ] Cada ítem tiene exactamente las 8 claves de `COLUMNAS_NOTICIAS`.
- [ ] `fuente == "GitHub Blog"`, `categoria` es el slug recibido y `score == 100` en todos.
- [ ] Si el detalle falla (red o HTTP 4xx/5xx), el ítem se conserva con `contenido=""` e `image_url=None`.
- [ ] El spider no sigue `link rel="next"`, no usa Playwright y no descarga imágenes.
- [ ] `pipelines.py`, `settings.py`, `items.py` y `src/` no cambian.
- [ ] `npx expo lint` y `npx tsc --noEmit` siguen pasando.

## Verification

```powershell
cd "C:\Users\Pedro Ramírez\Documents\Proyectos\TechFeed-App\scraper"
.\venv\Scripts\scrapy.exe list
.\venv\Scripts\scrapy.exe crawl github_blog -a categoria=engineering -s "ITEM_PIPELINES={}" -O "$env:TEMP\opencode\github_test.json"
```

Validación del JSON exportado:

```powershell
@'
import json
import os

ruta = os.path.join(os.environ["TEMP"], "opencode", "github_test.json")
items = json.load(open(ruta, encoding="utf-8"))

columnas = {
    "titulo", "url", "resumen", "image_url",
    "contenido", "fuente", "categoria", "score",
}

assert items, "no se exportó ningún ítem"
assert len({i["url"] for i in items}) == len(items), "URLs duplicadas"

for i in items:
    assert set(i) == columnas, f"columnas inesperadas: {set(i)}"
    assert i["url"].startswith("https://github.blog/"), i["url"]
    assert i["titulo"].strip(), f"título vacío: {i['url']}"
    assert isinstance(i["resumen"], str), f"resumen no es str: {i['url']}"
    assert i["fuente"] == "GitHub Blog"
    assert i["categoria"] == "engineering"
    assert i["score"] == 100
    assert i["contenido"].strip(), f"contenido vacío: {i['url']}"
    assert "Written by" not in i["contenido"]
    assert "Tags:" not in i["contenido"]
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
.\venv\Scripts\scrapy.exe crawl github_blog -a categoria=engineering
```

## Decisions taken and discarded

- **Sí:** `categoria` es el slug de GitHub (`engineering`) y se guarda tal cual en la columna. `ingeniería` no existe en github.blog (404) y el slug permite cualquier sección sin mantener un mapa.
- **Sí:** el valor por defecto es `engineering`, no `ingeniería`. Mismo motivo; el default solo aplica cuando se omite `-a`.
- **Sí:** un solo spider `github_blog` con categoría dinámica. La categoría ya es un argumento; un spider por sección duplicaría código.
- **Sí:** `start_urls` con `/category/{slug}/` en lugar de `/{slug}/`. Es la forma solicitada, responde 301 a la URL canónica y Scrapy sigue el redirect por defecto.
- **Sí:** solo la primera página. Cubre el feed sin multiplicar peticiones, con el mismo criterio que SPEC 06.
- **Sí:** no filtrar por prefijo de URL. La categoría es la fuente de verdad y 5 de las 19 notas de `engineering` cuelgan de `/ai-and-ml/` o `/security/`.
- **Sí:** visitar siempre el detalle. Es la única fuente de `contenido` y de una imagen de 1920×1080.
- **Sí:** `og:image` → `twitter:image` → `og:image:secure_url` → `None`. Se descarta la imagen del listado por resolución.
- **Sí:** párrafos, encabezados, listas y código. Da contexto y conserva la información de los posts técnicos sin depender del HTML.
- **Sí:** una lista es un bloque con sus `li` separados por `\n`; párrafo, encabezado y código son bloques unidos por `\n\n`. Mantiene la lectura y no inventa viñetas.
- **Sí:** excluir `article.author-bio`, `ul.post-tags`, `figure`, tablas, imágenes, vídeos y embeds. Están dentro de `section.post__content` pero no son cuerpo.
- **Sí:** deduplicar por URL en memoria. Evita peticiones repetidas sin cambiar el `upsert` por `url`.
- **Sí:** conservar el ítem con `contenido=""` e `image_url=None` si el detalle falla. Es preferible una noticia sin cuerpo a perderla.
- **Sí:** rellenar `resumen` con `og:description` cuando falte el extracto. Evita enviar cadenas vacías cuando el listado cambia.
- **No:** persistir la fecha. `noticias` no tiene columna y añadirla implica cambiar el pipeline y el esquema en otra spec.
- **No:** paginar o recorrer varias categorías por ejecución. Es una ampliación funcional distinta.
- **No:** Playwright. GitHub Blog sirve el HTML completo sin JavaScript.
- **No:** markdown en `contenido`. La app pinta texto plano y las negritas o enlaces no aportan.
- **No:** descargar o reescribir las imágenes del cuerpo. Solo se persiste `image_url`.
- **No:** extraer autor, tags o tiempo de lectura. No hay columnas para ellos.
- **No:** tocar la app móvil. `image_url`, `fuente` y `categoria` ya se consumen correctamente.

## Identified risks

| Risk                                           | Mitigation                                                                                                                                      |
| :--------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------- |
| Cambios de maquetación en listado o detalle    | Selectores por clase (`article.post-card`, `a.post-card__link`, `section.post__content`, `wp-block-*`) y validación offline antes del `upsert`. |
| El listado mezcla notas de otras secciones     | No se filtra por prefijo; se acepta cualquier enlace `https://github.blog/...` de una tarjeta.                                                  |
| El slug no existe o la categoría se renombra   | `start_urls` recibe un 404: el crawl termina con 0 ítems y un error en el log; no se escribe nada en Supabase.                                  |
| El CDN/WAF responde 403 o 429                  | User-Agent de navegador, `DOWNLOAD_DELAY = 1.0` global y `handle_httpstatus_list` + `errback_detalle`.                                          |
| El código pierde indentación al normalizar     | Los bloques de código se procesan por línea (`splitlines()` + `rstrip()`), nunca con `" ".join(...)`.                                           |
| Listas anidadas duplican texto                 | Se acepta: no aparecen en las notas revisadas; si aparecen, el texto del `li` padre incluye el de los hijos.                                    |
| El detalle incluye secciones no editoriales    | Se excluyen `article.author-bio`, `ul.post-tags`, figuras, tablas, imágenes, vídeos y embeds.                                                   |
| El `upsert` falla por campos extra o faltantes | El ítem tiene exactamente las 8 claves de `COLUMNAS_NOTICIAS` y se valida offline antes de escribir.                                            |
| Entidades HTML o `&nbsp;` en `contenido`       | `::text` decodifica el texto y `" ".join(texto.split())` colapsa espacios y `\xa0`.                                                             |

## What is **not** in this spec

- Paginación u otras secciones de GitHub Blog en la misma ejecución.
- Cambios en `pipelines.py`, `settings.py`, `items.py` o el esquema de Supabase.
- Columna de fecha o persistencia de `published_at`.
- Alta de la fila de la categoría en la tabla `intereses`.
- Cambios en la app móvil.
- Playwright, proxies, reintentos o rotación de User-Agent.
- Autor, tags, tiempo de lectura o resúmenes generados con IA.
- Markdown en `contenido` o descarga de las imágenes del cuerpo.

Cada uno de esos puntos, si se aborda, va en su propia spec.
