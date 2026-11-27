# SPEC 13 — Traducción de noticias al español con Argos Translate

> **Status:** Aprobado
> **Depends on:** SPEC 10, SPEC 12
> **Date:** 2026-11-27
> **Objective:** Traducir al español el título, el resumen y el contenido de cada noticia al ingerirla en el scraper con Argos Translate (offline) y guardarlos en columnas `*_es`, mostrándolos en la app con fallback al texto original en inglés.

## Motivo

Hoy las cinco fuentes del scraper (GitHub Blog, Dev.to, InfoQ, The Hacker News y Hacker News) publican en inglés, así que todo lo que llega a la app —título, resumen, contenido y el título de la notificación de SPEC 10— está en inglés.

Se quiere que el usuario reciba las noticias en español. Se descarta traducir en la app (cliente) porque cada dispositivo pagaría la traducción, añadiría latencia al abrir cada noticia y expondría una API key. Se descarta añadir fuentes en español porque se perderían GitHub Blog e InfoQ y su volumen/relevancia. La decisión es traducir **una sola vez al ingerir**, en el pipeline de Scrapy, y cachear el resultado en Supabase.

Se elige **Argos Translate** como motor de traducción porque es una librería Python open source (MIT/CC0) que corre offline: no hay API de terceros que cambie, no hay rate limits, no hay coste y se integra directamente en el pipeline igual que `supabase` o `limite`. El modelo `en→es` tiene calidad suficiente para texto técnico y la app ya habla español de base.

Dos riesgos obligan a un mecanismo de protección antes de traducir:

- **Términos técnicos.** Un traductor genérico puede convertir "framework" en "marco de trabajo" o "deployment" en "despliegue", que no es como escribe la comunidad hispana. Se preservan con un glosario de términos.
- **Código.** Los spiders guardan `contenido` como texto plano donde el código queda mezclado con la prosa (ver `_texto_codigo` en `github_spider.py` y los bloques `highlight` en `devto_spider.py`). Traducir ese campo sin más destrozaría el código. Se protege con detección heurística de bloques de código.

Ambas protecciones se implementan con la técnica de tokenizar (reemplazar por placeholders) antes de traducir y restaurar después.

## Scope

**In:**

- Instalar `argostranslate==1.11.0` en `scraper/requirements.txt`.
- Crear `scraper/techfeed_scraper/traduccion.py` con:
  - La carga perezosa del modelo `en→es` (descarga/instala si falta).
  - El glosario de términos a preservar y el tokenizado de términos y bloques de código.
  - La función `traducir(texto) -> str` con fallback al texto original ante cualquier error.
- Añadir las columnas `titulo_es`, `resumen_es` y `contenido_es` a `noticias` (migración SQL) y a `COLUMNAS_NOTICIAS` en `pipelines.py`.
- Traducir en `pipelines.py` tras reservar cupo y antes del `upsert`.
- Crear `scraper/traducir_historico.py`, un script one-off idempotente que traduce las filas ya existentes.
- Cachear el modelo de Argos en GitHub Actions (`actions/cache`) para no descargarlo en cada corrida.
- Leer `*_es` con fallback al inglés en `feed.tsx`, `noticia/[id].tsx` y `avisos-noticias.ts`.

**Out of scope (for future specs):**

- Añadir spiders de fuentes en español.
- Cambiar el motor de traducción a uno de pago (DeepL, Google Cloud, OpenAI) — la interfaz de `traduccion.py` lo permite después, sin tocar el pipeline.
- Gestión del glosario desde una UI o un archivo editable por el usuario no técnico.
- Traducir `fuente` o `categoria` (nombres propios y categorías).
- Revisión/edición manual de traducciones ni flujo de aprobación.
- Re-traducción periódica o invalidation de traducciones existentes.
- Traducir la interfaz de la app (ya está en español) ni las cadenas fijas del scraper.
- Traducir el `resumen` hardcodeado de `hacker_news` (ya está en español).

## Data model

### Base de datos

```sql
alter table public.noticias
  add column titulo_es text,
  add column resumen_es text,
  add column contenido_es text;
```

- Las tres columnas son `nullable`. Una fila puede tener una traducción y otra no.
- Las columnas originales `titulo`, `resumen` y `contenido` no se tocan: son el fallback y el dato de origen.
- `COLUMNAS_NOTICIAS` en `pipelines.py` pasa de 8 a 11 columnas:

```python
COLUMNAS_NOTICIAS = [
    "titulo", "url", "resumen", "image_url", "contenido",
    "fuente", "categoria", "score",
    "titulo_es", "resumen_es", "contenido_es",
]
```

### Contrato de traducción

Cada campo se traduce por separado y su resultado se guarda en su columna `*_es`:

| Campo origen | Columna destino | Se traduce |
| :----------- | :-------------- | :--------- |
| `titulo`     | `titulo_es`     | Sí         |
| `resumen`    | `resumen_es`    | Sí         |
| `contenido`  | `contenido_es`  | Sí         |
| `fuente`     | —               | No         |
| `categoria`  | —               | No         |
| `image_url`  | —               | No         |

- Si un campo está vacío o solo tiene espacios, su columna `*_es` queda vacía (`""`), no `NULL`, para distinguir "no hay texto" de "aún no traducido".
- Si la traducción de un campo falla, esa columna `*_es` queda vacía (`""`) y la app cae al original. Un fallo en `contenido` no impide que `titulo` y `resumen` se traduzcan.

### Glosario de términos a preservar

```python
# scraper/techfeed_scraper/traduccion.py
TERMINOS_PRESERVAR = [
    "framework", "backend", "frontend", "fullstack", "deployment", "deploy",
    "pipeline", "cluster", "middleware", "runtime", "endpoint", "token",
    "stack", "commit", "repo", "repository", "release", "build", "testing",
    "cloud", "server", "container", "Docker", "Kubernetes", "DevOps", "SDK",
    "API", "REST", "GraphQL", "CLI", "UI", "UX", "open source",
    "machine learning", "deep learning", "dataset", "model", "inference",
    "benchmark", "prompt", "LLM", "chatbot", "crawler", "scraper", "webhook",
    "cache", "database", "query", "index", "bug", "hotfix", "feature",
    "pull request", "merge", "branch", "refactor", "microservices",
    "serverless", "load balancer", "gateway", "firewall", "malware",
    "ransomware", "phishing", "exploit", "vulnerability", "sandbox",
]
```

- Es la lista inicial curada; vive como constante en el módulo y se ajusta sin migrar nada.
- La coincidencia es por palabra completa y sin distinguir mayúsculas (`re` con `\b` y `re.IGNORECASE`), para no romper fragmentos dentro de otra palabra.
- Los términos se ordenan por longitud descendente antes de aplicar, para que "machine learning" no deje "machine" suelto.

### Formato de tokens

- Términos: `[[T0]]`, `[[T1]]`, … con un mapa `token -> texto original`.
- Bloques de código: `[[C0]]`, `[[C1]]`, … con su propio mapa.
- El flujo es `proteger(texto)` → traducir → `restaurar(texto)`. Si Argos mangla un token (p. ej. `[[T2]]` → `[[2]]`), `restaurar()` intenta recuperarlo por número. Si no se puede recuperar, conserva la salida tal cual, registra warning y no rompe.

### Heurística de bloques de código

`proteger()` parte `contenido` por párrafos (salto `\n\n`). Un párrafo se considera código y se tokeniza entero si cumple **alguno** de:

- La mayoría de sus líneas no vacías empiezan por espacio o tabulador (indentación preservada por `_texto_codigo`).
- Contiene al menos 2 de estos patrones: `()`, `=>`, `{}`, `;`, `import `, `from `, `def `, `function `, `class `, `return `, `const `, `let `, `var `, `==`, `!=`, `self.`, `#include`, `<html`, `</`.

El título y el resumen no pasan por esta heurística: solo se les aplica el glosario.

### Traducción por fragmentos

`traducir()` divide el texto protegido en fragmentos de como máximo 4.500 caracteres (bajo el límite de una llamada de Argos), traduce cada fragmento y los vuelve a unir. Si cualquier fragmento lanza excepción, se devuelve el texto original completo.

## Implementation plan

1. **Migrar la base de datos**  
   Ejecutar en Supabase el `alter table` de la sección Data model. Verificar con `select column_name from information_schema.columns where table_name = 'noticias';` que aparecen las tres columnas. La app no cambia todavía y sigue leyendo los campos en inglés.

2. **Instalar la dependencia**  
   Añadir `argostranslate==1.11.0` a `scraper/requirements.txt`. Verificar con `python -m pip install --dry-run -r requirements.txt` que resuelve en Python 3.14. Verificar que `python run_preferencias.py --dry-run` sigue funcionando sin importar el módulo nuevo.

3. **Crear el módulo de traducción**  
   Crear `scraper/techfeed_scraper/traduccion.py` con:
   - `TERMINOS_PRESERVAR` (glosario de arriba).
   - Carga perezosa del modelo `en→es` con `argostranslate.package` (descarga si falta, cacheada en disco).
   - `proteger(texto)` / `restaurar(texto)` con los tokens de términos y de código.
   - `traducir(texto) -> str` con fragmentación a 4.500 caracteres y fallback al original.
   - `inicializar()` que garantiza el modelo instalado al arrancar el proceso.
     Verificar con un script temporal de una línea que traduce `"Hello World"` a `"Hola Mundo"` y que `traducir("Usamos un [[T0]] para...")` no traduce el token. Retirar el script antes del commit.

4. **Integrar la traducción en el pipeline**  
   En `pipelines.py`, dentro de `process_item`, después de `cupo.asegurar_reserva(url)` y antes del `upsert`:
   - Añadir las tres columnas `*_es` a `COLUMNAS_NOTICIAS`.
   - Traducir `titulo`, `resumen` y `contenido` (los que no estén vacíos) y poner el resultado en `datos["titulo_es"]`, `datos["resumen_es"]`, `datos["contenido_es"]`.
   - Si un campo está vacío, su `*_es` se deja `""`.
     Verificar con un crawl de una sola noticia (`max_items=1`) que la fila queda con las tres columnas `*_es` rellenas en español y que el `upsert` por `url` no reintroduce la fila ni retraduce.

5. **Crear el script de histórico**  
   Crear `scraper/traducir_historico.py` que:
   - Lee `SUPABASE_URL` y `SUPABASE_KEY` como `run_preferencias.py`.
   - Consulta `noticias` donde `titulo_es is null or titulo_es = ''`, en lotes (por ejemplo `limit 20` por pasada).
   - Para cada fila, traduce los tres campos con `traduccion.traducir` y hace `update` de las columnas `*_es`.
   - Soporta `--reparar-tokens` para reprocesar filas ya traducidas cuyos `*_es` contienen tokens rotos (p. ej. `[[2]]`), re-traduciéndolas desde los campos originales.
   - Es idempotente: si se interrumpe y se relanza, solo retoma pendientes/reparables.
   - No respeta el cupo diario (`limite`): el histórico ya está guardado y no compite con las noticias nuevas.
     Verificar con `python traducir_historico.py` en local contra la base real y una consulta de conteo de filas traducidas.

6. **Cachear el modelo en el workflow**  
   En `.github/workflows/scraper.yml`, antes del paso de `run_preferencias.py`, añadir un paso `actions/cache@v4` que guarde el directorio de paquetes de Argos (se fija con `ARGOS_PACKAGE_DIR` a `scraper/.argos-cache`) keyed por la versión de `argostranslate`. Exponer `ARGOS_PACKAGE_DIR` como env en los pasos que traducen. Verificar que la segunda ejecución del workflow no vuelve a descargar el modelo (el log de cache da un hit).

7. **Leer `*_es` en la app (feed)**  
   En `src/app/(tabs)/feed.tsx`, en las dos cadenas de fallback de título, anteponer `item.titulo_es` antes de `item.titulo`. Verificar que una noticia con `titulo_es` muestra el español y una sin él muestra el inglés.

8. **Leer `*_es` en el detalle**  
   En `src/app/noticia/[id].tsx`, aplicar el fallback en:
   - `title` (anteponer `item.titulo_es`).
   - `contenido` (usar `item.contenido_es` si no está vacío, si no `item.contenido`).
   - `resumen` (usar `item.resumen_es` si no está vacío, si no `item.resumen`).
   - Título de las noticias relacionadas (anteponer `relatedItem.titulo_es`).
     Verificar que el detalle muestra el cuerpo traducido y que las relacionadas caen al inglés cuando no hay `*_es`.

9. **Leer `*_es` en la notificación**  
   En `src/services/avisos-noticias.ts`, en la consulta de nuevas, seleccionar también `titulo_es` y construir el mensaje con `titulo_es` si existe y si no `titulo`. Verificar que el aviso de SPEC 10 muestra los títulos en español cuando existen.

10. **Actualizar el tipo y limpiar**  
    En `src/types/news.ts`, añadir `titulo_es?`, `resumen_es?` y `contenido_es?` a `NewsItem` (documentación; hoy no se importa en ningún hook). Ejecutar `npx expo lint` y `npx tsc --noEmit`. Probar la regresión completa: crawl nuevo traduce, el feed y el detalle muestran español, el aviso muestra español, y una fila sin `*_es` cae al inglés sin romper.

## Acceptance criteria

Backend:

- [ ] `argostranslate==1.11.0` está en `scraper/requirements.txt` e instala en Python 3.14 sin conflictos.
- [ ] `noticias` tiene las columnas `titulo_es`, `resumen_es` y `contenido_es` (nullable, text).
- [ ] `COLUMNAS_NOTICIAS` en `pipelines.py` incluye las tres columnas `*_es`.
- [ ] Un crawl nuevo guarda `titulo_es`, `resumen_es` y `contenido_es` en español para cada noticia insertada.
- [ ] La traducción se hace solo después de reservar cupo: un item descartado por cupo no consume traducción.
- [ ] Una fila ya conocida (mismo `url`) no se re-traduce ni se reinserta.
- [ ] Un campo de origen vacío deja su columna `*_es` en `""`, no en `NULL`.
- [ ] Un fallo en la traducción de un campo no impide guardar la fila ni los demás campos; la columna afectada queda `""`.

Glosario y código:

- [ ] Los términos de `TERMINOS_PRESERVAR` no se traducen (ej. "framework" queda "framework").
- [ ] "machine learning" se protege como una sola unidad, no como "machine" + "learning".
- [ ] Los párrafos de código de `contenido` quedan sin traducir (verbatim) en `contenido_es`.
- [ ] Si Argos mangla un token (p. ej. `[[T2]]` → `[[2]]`), `restaurar()` lo recupera por número y no deja `[[...]]` en la salida.
- [ ] El título y el resumen no pasan por la heurística de código, solo por el glosario.

Histórico:

- [ ] `scraper/traducir_historico.py` traduce las filas con `titulo_es` vacío y las deja con `titulo_es` relleno.
- [ ] `scraper/traducir_historico.py --reparar-tokens` reprocesa filas ya traducidas con tokens rotos y las deja sin `[[...]]`.
- [ ] El script es idempotente: relanzarlo no retraduce/repara filas ya correctas.
- [ ] El script no respeta el cupo diario ni altera `created_at`, `published_at` ni las columnas originales.

Workflow:

- [ ] `.github/workflows/scraper.yml` cachea el modelo de Argos con `actions/cache` keyed por versión.
- [ ] La segunda ejecución del workflow reutiliza la caché del modelo (cache hit en el log).
- [ ] `ARGOS_PACKAGE_DIR` apunta a un directorio cacheable dentro del workspace.

Frontend:

- [ ] El feed muestra `titulo_es` cuando existe y cae a `titulo` cuando no.
- [ ] El detalle muestra `titulo_es`, `resumen_es` y `contenido_es` con fallback a los originales.
- [ ] Las noticias relacionadas del detalle caen al inglés cuando no tienen `*_es`.
- [ ] La notificación de SPEC 10 usa `titulo_es` cuando existe y `titulo` cuando no.

Calidad:

- [ ] `python run_preferencias.py --dry-run` sigue funcionando.
- [ ] `npx expo lint` no añade errores nuevos.
- [ ] `npx tsc --noEmit` no añade errores nuevos; los preexistentes de `src/hooks/use-color-scheme.web.ts` y `src/components/app-tabs.web.tsx` quedan fuera de esta spec.

## Verification

### Traducción en el pipeline

```powershell
cd scraper
python -c "from techfeed_scraper.traduccion import traducir; print(traducir('Usamos un framework y desplegamos con un pipeline'))"
```

Debe devolver una frase en español donde "framework" y "pipeline" quedan en inglés.

### Crawl de una noticia

1. Lanzar un crawl con `max_items=1` (o `run_preferencias.py --dry-run` para ver el plan, luego un run real limitado).
2. Consultar la fila nueva en Supabase:

```sql
select titulo, titulo_es, resumen, resumen_es, contenido, contenido_es
from public.noticias
order by created_at desc
limit 1;
```

3. Comprobar que `*_es` están en español y que los bloques de código del `contenido_es` quedaron sin traducir.

### Histórico

```powershell
cd scraper
python traducir_historico.py
```

Luego:

```sql
select count(*) as total,
       count(*) filter (where coalesce(titulo_es, '') <> '') as traducidas
from public.noticias;
```

`traducidas` debe crecer tras la ejecución y no bajar en una segunda pasada.

### App

```powershell
npx expo start
```

1. Abrir Noticias: los títulos aparecen en español donde existe `titulo_es`.
2. Abrir una noticia: título, resumen y cuerpo en español.
3. Insertar una fila de prueba sin `*_es` (SQL de SPEC 10) y confirmar que cae al inglés sin error.
4. Forzar una notificación nueva y confirmar que el título del aviso está en español.
5. Limpiar las filas de prueba con `delete from public.noticias where fuente = 'Prueba';`.

### Lint y tipos

```powershell
npx expo lint
npx tsc --noEmit
```

Se comparan los resultados con la línea base actual. No se aceptan errores nuevos.

## Decisions taken and discarded

- **Sí:** traducir al ingerir en el pipeline. Es la única opción que traduce una vez, queda cacheada en Supabase y no expone claves ni añade latencia al cliente.
- **Sí:** Argos Translate. Open source, offline, Python, sin API que cambie, sin coste y con calidad suficiente para `en↔es`.
- **Sí:** columnas nuevas `*_es` en lugar de sobrescribir. Conserva el original como fallback y permite re-traducir sin perder el dato base.
- **Sí:** traducir `titulo`, `resumen` y `contenido` completos. Cubre feed, detalle y notificación.
- **Sí:** glosario de términos técnicos. Evita "marco de trabajo" por "framework" y alinea con cómo escribe la comunidad hispana.
- **Sí:** protección heurística de código en `traduccion.py` y no en los spiders. No toca el dato en inglés ni los 4 spiders, y el coste es una heurística algo menos precisa.
- **Sí:** tokenizar → traducir → restaurar. Es la técnica estándar de "no traducir" y funciona con Argos, que no tiene glosarios nativos.
- **Sí:** fallback seguro (`try/except` → texto original). Un fallo de traducción nunca debe romper el crawl ni dejar la noticia sin guardar.
- **Sí:** traducir solo después de reservar cupo. Evita gastar CPU en items que se van a descartar por el límite diario.
- **Sí:** histórico con script one-off manual e idempotente. No mezcla el backfill con el flujo diario ni con el cupo.
- **Sí:** cachear el modelo en GitHub Actions. El modelo pesa ~50–100 MB; cachearlo evita descargarlo dos veces al día.
- **Sí:** fallback `*_es` en la app dentro de este spec. Cierra la feature de punta a punta y son cambios mínimos y acotados.
- **No:** traducir en el cliente. Coste por dispositivo, latencia y clave expuesta.
- **No:** añadir fuentes en español. Se perdería GitHub Blog/InfoQ; se puede retomar como spec aparte.
- **No:** DeepL, Google Cloud u OpenAI. Son de pago o dependen de una API externa que puede cambiar; Argos cubre el caso sin coste.
- **No:** glosario editable por el usuario o gestionado en BD. La lista constante en el módulo es suficiente y no añade superficie.
- **No:** traducir `fuente` ni `categoria`. Son nombres propios y categorías que ya se leen bien en la UI.
- **No:** re-traducción periódica ni invalidation. No hay requisito de corregir traducciones ya guardadas.

## Identified risks

| Risk                                                              | Mitigation                                                                                                                                                                   |
| :---------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| La heurística de código deja escapar un bloque y Argos lo traduce | Es una heurística, no un parser. Se acepta; los términos del glosario y la indentación cubren la mayoría de bloques de los spiders actuales.                                 |
| La heurística marca prosa como código y deja un párrafo en inglés | Coste aceptado de no tocar los spiders. Un párrafo en inglés puntual es preferible a código destrozado.                                                                      |
| Argos reordena o elimina un token al traducir                     | `restaurar` busca el token en la salida; si no está, conserva la salida tal cual y no lanza excepción.                                                                       |
| El modelo tarda en descargarse la primera vez (~100 MB)           | Se cachea con `actions/cache`; en local se descarga una sola vez y queda en disco.                                                                                           |
| `argostranslate` cambia de versión y rompe la API                 | Se fija `==1.11.0` en `requirements.txt`. La capa `traduccion.py` aísla el resto del pipeline de cualquier cambio futuro.                                                    |
| La traducción eleva el tiempo de la corrida                       | Solo se traduce tras reservar cupo (máx. ~20 noticias/corrida). Argos en CPU es rápido para este volumen; el `timeout-minutes: 30` lo absorbe.                               |
| Un campo largo supera el límite de Argos                          | `traducir` fragmenta a 4.500 caracteres y une los resultados.                                                                                                                |
| El backfill toca miles de filas y excede el timeout               | Es un script manual, no corre en el workflow; si se interrumpe, es idempotente y se relanza.                                                                                 |
| `titulo_es` vacío se confunde con "sin traducir"                  | El contrato usa `""` para "campo de origen vacío" y `NULL`/vacío para "aún no traducido"; el backfill filtra por `titulo_es is null or titulo_es = ''` de forma idempotente. |

## What is **not** in this spec

- Añadir fuentes en español.
- Cambiar el motor a DeepL, Google Cloud u OpenAI.
- Gestión o edición del glosario desde la UI o la base de datos.
- Traducir `fuente` o `categoria`.
- Revisión/aprobación manual de traducciones ni re-traducción periódica.
- Traducción de la interfaz de la app (ya está en español).

Cada uno de esos puntos, si se aborda, va en su propia spec.
