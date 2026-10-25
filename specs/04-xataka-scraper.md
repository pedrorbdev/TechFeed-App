# SPEC 04 — Scraper Xataka (ciberseguridad)

> **Status:** Aprobado
> **Depends on:** none
> **Date:** 2026-10-25
> **Objective:** Revisar, estabilizar y unificar el spider de Xataka con el patrón de extracción de imágenes y manejo de errores usado por el resto de spiders, manteniendo la salida compatible con `SupabasePipeline` y garantizando la extracción del contenido completo.

## Motivo

El spider `scraper/techfeed_scraper/spiders/xataka_spider.py` estaba a medio implementar y no producía datos utilizables:

- `start_urls` apuntaba a `https://www.xataka.com/categoria/ciberseguridad`, que devuelve **404**. La página real es `https://www.xataka.com/tag/ciberseguridad` (200, 20 artículos en la fecha de esta spec).
- Usaba `meta={'playwright': True}`, pero `scrapy-playwright` no está instalado ni configurado en `settings.py`; el flag se ignoraba en silencio.
- Scrapy, con su User-Agent por defecto, recibe **403** de Xataka. Con un User-Agent de navegador recibe **200**.
- Extraía el contenido con `div.blob-content p`, un selector que no existe en el detalle actual; por eso `contenido` quedaba vacío. El contenedor real es `div.article-content div.blob p`.
- `resumen` podía quedar en `None`, `image_url` podía ser `data:image` y no había `allowed_domains`, `urljoin`, `errback` ni manejo de errores HTTP.
- La imagen del listado es un recorte de **200×200**; `og:image` del detalle es de **840×560** (y `twitter:image` de 1366×521), así que conviene priorizar la del detalle.
- Los párrafos del detalle incluyen contenido de relleno (`En Xataka | ...`, `Imagen | ...`, `Portada | ...`) y párrafos vacíos que hay que descartar.

## Scope

**In:**

- Cambiar `start_urls` a `https://www.xataka.com/tag/ciberseguridad`.
- Usar `start_urls` nativo y eliminar `start_requests` y todo `meta={'playwright': True}`.
- Añadir `allowed_domains = ["www.xataka.com"]` y normalizar las URLs con `response.urljoin`.
- Definir un `USER_AGENT` de navegador y `Accept-Language` mediante `custom_settings` para evitar el 403.
- Estandarizar la extracción de imagen siguiendo el patrón de `TheHackerNewsSpider`: `data-src` → `src` → `srcset`, limpiar placeholders `data:image/...` y devolver `None` si no hay URL válida.
- En el detalle, priorizar `og:image` → `twitter:image` y usar la imagen del listado solo como fallback.
- Unificar la extracción de título y resumen con selectores robustos y fallbacks; normalizar espacios.
- Asegurar que `resumen` nunca sea `None` (usar `""` como fallback).
- Obligar a que el spider **siempre** visite la página de detalle para extraer `contenido`.
- Extraer `contenido` desde `div.article-content div.blob p`, con fallbacks y filtrado de párrafos vacíos y de relleno editorial.
- Añadir `errback_detalle` y manejo de HTTP 4xx/5xx para conservar el ítem con `contenido=""` si el detalle falla.
- Evitar peticiones duplicadas al detalle dentro de una misma ejecución.
- Mantener la compatibilidad con `SupabasePipeline` (solo los campos de `COLUMNAS_NOTICIAS`).

**Out of scope (for future specs):**

- Ampliar a otras secciones de Xataka distintas a `/tag/ciberseguridad` o paginar el tag.
- Usar Playwright o `scrapy-playwright`.
- Cambios en `pipelines.py`, `settings.py` o en el esquema de Supabase.
- Añadir nuevos campos al modelo de datos.
- Generación automática de resúmenes con IA.
- Reintentos, proxies, rotación de User-Agent o `AutoThrottle`.
- Lógica de deduplicación persistente fuera del `upsert` por `url`.
- Cambios en la app móvil.

## Data model

Este spider no introduce nuevos campos. Produce el mismo shape que el resto de spiders y que espera `SupabasePipeline`.

```python
{
    "titulo": str,        # Obligatorio, sin espacios sobrantes
    "url": str,           # Obligatorio, absoluta (usado como on_conflict)
    "resumen": str,       # Nunca None; "" si no se encuentra
    "image_url": str|None,# URL absoluta o None (nunca data:image)
    "contenido": str,     # Párrafos unidos por "\n\n"; "" solo si el detalle falla
    "fuente": "Xataka",
    "categoria": "ciberseguridad",
    "score": 100,
}
```

**Convenciones:**

- El ítem tiene exactamente las 8 claves de `COLUMNAS_NOTICIAS`; no se añaden campos extra.
- `url` se construye con `response.urljoin(href)`, debe empezar por `https://www.xataka.com/` y es la clave de `upsert`.
- `resumen` es siempre `str`; si no hay excerpt se envía `""`.
- `image_url` es siempre una URL absoluta `https://...` o `None`; nunca `data:image`, `about:` ni una ruta relativa.
- `contenido` se compone de párrafos normalizados (espacios colapsados) unidos con `"\n\n"`. Puede quedar vacío únicamente cuando la visita al detalle falla.
- `fuente` y `categoria` son constantes, iguales a las del resto de fuentes de ciberseguridad.
- `score` es constante `100`; no hay puntuación calculada en esta spec.

## Implementation plan

1. **Corregir la fuente y las peticiones**
   En `scraper/techfeed_scraper/spiders/xataka_spider.py`:
   - `start_urls = ["https://www.xataka.com/tag/ciberseguridad"]`.
   - `allowed_domains = ["www.xataka.com"]`.
   - Eliminar `start_requests` y todos los `meta={'playwright': True}`.
   - Añadir `custom_settings` con un `USER_AGENT` de navegador (Chrome) y `DEFAULT_REQUEST_HEADERS` con `Accept` y `Accept-Language: es-ES,es;q=0.9,en;q=0.8`. Sin esto, Xataka responde 403.

2. **Añadir los helpers de limpieza**
   - `PLACEHOLDER_PREFIX = "data:image/"`.
   - `_limpiar_imagen(valor)`: recorta, devuelve `None` si está vacío o empieza por el placeholder; si no, devuelve la URL.
   - `_normalizar(texto)`: colapsa espacios, tabs y saltos de línea con `" ".join(texto.split())`.
   - `_texto_nodos(nodos)`: concatena `nodo.xpath("string(.)").get()` de cada nodo y normaliza. Usar `string(.)` en lugar de concatenar `::text` evita perder espacios entre texto y elementos inline.
   - `_extraer_imagen_listado(tarjeta, response)`: prueba en orden `img[data-src]`, `img[src]` y `source[srcset]`; para `srcset` toma el primer candidato (`split(",")[0].split(" ")[0]`), limpia el valor y aplica `response.urljoin`.
   - `_extraer_imagen_detalle(response)`: prueba `meta[property="og:image"]`, `meta[name="twitter:image"]` y `meta[property="twitter:image"]`; limpia y aplica `response.urljoin`.
   - `_extraer_contenido(response)`: cadena de selectores `div.article-content div.blob p` → `div.article-content p` → `div.blob p`; para cada párrafo usa `string(.)`, normaliza, descarta vacíos y descarta los que empiecen por `En Xataka |`, `Portada |`, `Imagen |`, `Vía |`, `Más información |`, `Fuente |` o `Te puede interesar |`. Une los restantes con `"\n\n"`.

3. **Implementar el parseo del listado**
   - Iterar `response.css("article")` y registrar cuántos se encontraron con `self.logger.info`.
   - Título: `h2.abstract-title a` → `h3 a` → `h2 a`, tomando `string(.)`.
   - URL: `href` del mismo enlace; `response.urljoin(href)`.
   - Descartar enlaces vacíos, fuera de `https://www.xataka.com/` o ya vistos en la ejecución (`self._urls_vistas`).
   - Resumen: `div.abstract-excerpt p` → `div.poster-summary p` → `div.abstract p`, normalizado; `""` si no hay.
   - Imagen: `_extraer_imagen_listado`.
   - Construir el ítem con `contenido=""` y `fuente`/`categoria`/`score` fijos.
   - Enviar **siempre** una petición al detalle con `callback=self.parse_detalle`, `errback=self.errback_detalle`, `cb_kwargs={"item": item}` y `meta={"handle_httpstatus_list": [403, 404, 410, 429, 500, 502, 503]}`.

4. **Implementar el parseo del detalle**
   - Si `response.status >= 400`, registrar un warning y devolver el ítem sin contenido (`contenido=""`), conservando la imagen del listado.
   - Imagen: si `_extraer_imagen_detalle` devuelve una URL, sobrescribir `item["image_url"]`; si no, mantener la del listado o `None`.
   - `item["contenido"] = self._extraer_contenido(response)`.
   - Devolver el ítem.

5. **Manejo de errores**
   - `errback_detalle(failure)`: registrar un warning con la URL y el error; recuperar el ítem desde `failure.request.cb_kwargs`, asegurar `contenido=""` y devolverlo para no perder la noticia.
   - Un fallo de red o un HTTP 4xx/5xx no debe eliminar el ítem.

6. **Verificar sin escribir en Supabase**
   - Ejecutar el crawl con `-s "ITEM_PIPELINES={}"` y exportar a un JSON temporal.
   - Validar el JSON con el script de la sección de verificación.
   - Solo después, si se confirma, ejecutar sin desactivar el pipeline para hacer el `upsert` real.

## Acceptance criteria

- [ ] `scrapy list` incluye `xataka_ciber`.
- [ ] El crawl de `/tag/ciberseguridad` devuelve un ítem por cada `article` del listado (20 en la fecha de esta spec).
- [ ] Todas las URLs son únicas, absolutas y empiezan por `https://www.xataka.com/`.
- [ ] Todos los `titulo` son `str` no vacíos.
- [ ] Todos los `resumen` son `str`; ninguno es `None` ni queda sin clave.
- [ ] Todos los `image_url` son `https://...` o `None`; ninguno es `data:image` ni una ruta relativa.
- [ ] `contenido` no está vacío en los 20 ítems cuando el detalle responde 200.
- [ ] `contenido` supera los 500 caracteres en los 20 ítems.
- [ ] `contenido` no incluye párrafos que empiecen por `En Xataka |`, `Portada |`, `Imagen |`, `Vía |`, `Más información |`, `Fuente |` ni `Te puede interesar |`.
- [ ] Cada ítem tiene exactamente las 8 claves de `COLUMNAS_NOTICIAS`.
- [ ] `fuente == "Xataka"`, `categoria == "ciberseguridad"` y `score == 100` en todos.
- [ ] El spider no contiene `playwright`, `start_requests` ni `div.blob-content`.
- [ ] Si el detalle falla (error de red o HTTP 4xx/5xx), el ítem se conserva con `contenido=""`.
- [ ] `pipelines.py`, `settings.py`, `items.py` y la app móvil no cambian.

## Verification

```powershell
cd "C:\Users\Pedro Ramírez\Documents\Proyectos\TechFeed-App\scraper"
.\venv\Scripts\scrapy.exe list
.\venv\Scripts\scrapy.exe crawl xataka_ciber -s "ITEM_PIPELINES={}" -O "$env:TEMP\opencode\xataka_test.json"
```

Validación del JSON exportado:

```powershell
@'
import json
import os
import re

ruta = os.path.join(os.environ["TEMP"], "opencode", "xataka_test.json")
items = json.load(open(ruta, encoding="utf-8"))

columnas = {
    "titulo", "url", "resumen", "image_url",
    "contenido", "fuente", "categoria", "score",
}
relleno = re.compile(
    r"^(En Xataka|Portada|Imagen|Vía|Más información|Fuente|Te puede interesar)\s*\|",
    re.IGNORECASE,
)

assert len(items) == 20, f"esperados 20, hay {len(items)}"
assert len({i["url"] for i in items}) == len(items), "URLs duplicadas"

for i in items:
    assert set(i) == columnas, f"columnas inesperadas: {set(i)}"
    assert i["titulo"].strip(), f"título vacío: {i['url']}"
    assert isinstance(i["resumen"], str), f"resumen no es str: {i['url']}"
    assert i["fuente"] == "Xataka"
    assert i["categoria"] == "ciberseguridad"
    assert i["score"] == 100
    assert i["contenido"].strip(), f"contenido vacío: {i['url']}"
    assert len(i["contenido"]) > 500, f"contenido corto: {i['url']}"
    assert "data:image" not in (i["image_url"] or "")
    assert i["image_url"] is None or i["image_url"].startswith("https://")
    assert not any(relleno.match(p) for p in i["contenido"].split("\n\n"))

print(f"OK: {len(items)} ítems válidos")
'@ | .\venv\Scripts\python.exe -
```

Si la validación pasa, el `upsert` real se hace con:

```powershell
.\venv\Scripts\scrapy.exe crawl xataka_ciber
```

## Decisions taken and discarded

- **Yes:** Usar `/tag/ciberseguridad`. `/categoria/ciberseguridad` devuelve 404 y el tag es la página vigente con artículos de seguridad, incluso los publicados en otras secciones.
- **Yes:** Quitar Playwright. Xataka sirve el HTML completo sin JavaScript y `scrapy-playwright` no está instalado; mantener el flag solo ocultaba el problema.
- **Yes:** User-Agent de navegador en `custom_settings`. Es la diferencia medida entre 403 y 200; se limita a este spider para no alterar a los demás.
- **Yes:** Visitar siempre el detalle. Es la única forma de obtener `contenido` y una imagen de mayor resolución.
- **Yes:** Priorizar `og:image` → `twitter:image` → listado. La miniatura del listado es 200×200 y se vería pixelada en el detalle; `og:image` es 840×560. Cambia la redacción anterior del spec, que solo usaba `og:image` como fallback.
- **Yes:** Filtrar párrafos de relleno. `En Xataka | ...`, `Imagen | ...` y `Portada | ...` son navegación o créditos, no cuerpo del artículo.
- **Yes:** Normalizar con `string(.)`. Evita perder espacios entre texto y enlaces/negritas y descarta párrafos vacíos.
- **Yes:** Conservar el ítem con `contenido=""` si el detalle falla. Es preferible una noticia sin cuerpo a perderla por un error puntual.
- **Yes:** Deduplicar en memoria por URL. Reduce peticiones si el tag repite un artículo y no altera el `upsert` por `url`.
- **No:** JSON-LD `articleBody` como fallback. Se comprobó que el detalle de Xataka no lo incluye; el fallback correcto es `div.article-content p`.
- **No:** Cambiar `settings.py`, `pipelines.py` o el esquema de Supabase. Los 8 campos ya existen y el pipeline ya los soporta.
- **No:** Instalar `scrapy-playwright`. Añade una dependencia pesada y un navegador para un sitio que no lo necesita.
- **No:** Paginar el tag o ampliar a otras secciones. Es una ampliación funcional distinta.
- **No:** Generar resúmenes con IA. El alcance es extracción; el resumen se toma del excerpt del listado.
- **No:** Tocar la app móvil. `image_url`, `fuente` y `categoria` ya se consumen correctamente.

## Identified risks

| Risk | Mitigation |
| :--- | :--- |
| Xataka vuelve a bloquear la petición por User-Agent | Usar UA de navegador y `Accept-Language`; si cambia la política, ajustar headers y revisar el estado HTTP en los logs. |
| Cambios de maquetación en listado o detalle | Selectores con fallbacks (`h2.abstract-title`, `h3`, `h2`; `div.blob`, `div.article-content p`) y filtrado de párrafos vacíos. |
| El detalle devuelve 403/404 o falla la red | `handle_httpstatus_list` + `errback_detalle`: el ítem se conserva con `contenido=""` y la imagen del listado. |
| Quedan párrafos de relleno no contemplados | El regex cubre los prefijos observados; si aparece uno nuevo, añadirlo a `BOILERPLATE_PREFIX`. |
| La imagen del listado es 200×200 | Se sobrescribe con `og:image`/`twitter:image` del detalle; el listado solo actúa como fallback. |
| El tag repite artículos | `self._urls_vistas` evita peticiones duplicadas en la misma ejecución. |
| El crawl tarda por `DOWNLOAD_DELAY = 1.0` y 20 detalles | Es el comportamiento actual del proyecto y es aceptable para 20 artículos. |
| El `upsert` falla por claves faltantes o campos extra | El ítem tiene exactamente las 8 claves de `COLUMNAS_NOTICIAS`; la validación offline lo comprueba antes de escribir. |

## What is not in this spec

- Otras secciones de Xataka o paginación del tag.
- Playwright o `scrapy-playwright`.
- Cambios en `pipelines.py`, `settings.py`, `items.py` o el esquema de Supabase.
- Campos nuevos en el modelo de datos.
- Resúmenes generados con IA.
- Reintentos, proxies o rotación de User-Agent.
- Deduplicación persistente más allá del `upsert` por `url`.
- Cambios en la app móvil.

Cada uno de esos puntos, si se aborda, va en su propia spec.
