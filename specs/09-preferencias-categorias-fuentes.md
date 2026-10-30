# SPEC 09 — Categorías de fuentes dinámicas según preferencias

> **Status:** Aprobado
> **Depends on:** SPEC 07, SPEC 08
> **Date:** 2026-10-30
> **Objective:** Hacer que GitHub Blog y Dev.to se crawleen con la categoría/tag que corresponde a los intereses seleccionados en `preferencias_usuario`, guardando el interés como `categoria` de la noticia.

## Motivo

Hoy las preferencias y las fuentes dinámicas viven en mundos separados:

- `preferencias_usuario.selected_interests` guarda ids de `intereses` en español (`ciberseguridad`, `cloud`, `hardware`, `ia`, `movil`, `programacion`, `videojuegos`).
- `noticias.categoria` guarda el slug de la fuente: `engineering` (GitHub Blog), `softwareengineering` (Dev.to), `arquitectura` (InfoQ), `ciberseguridad` (The Hacker News).
- No existe ninguna relación entre un interés y la categoría/tag real de cada fuente.
- `github_blog` y `devto` reciben la categoría por argumento, pero nada lee las preferencias: los crawls se lanzan a mano con valores fijos.
- Los slugs no coinciden entre idiomas: `programacion` no es una categoría de GitHub Blog, y `ciberseguridad` no es un tag de Dev.to.

Sin ese puente, cambiar de intereses no cambia lo que se descarga, y el feed no puede personalizarse por interés.

## Scope

**In:**

- Crear la tabla `intereses_fuentes` en Supabase con el mapeo `interes_id` → `spider` + `categoria`.
- Sembrar el mapeo aprobado de los 7 intereses (10 filas).
- Habilitar RLS con lectura pública para `anon` y `authenticated`, igual que `intereses`.
- Añadir el argumento `interes` a `GithubBlogSpider` y `DevToSpider`, usado solo para el campo `categoria` del ítem.
- Mantener el comportamiento actual cuando `interes` no se pasa (compatibilidad con los comandos manuales de SPEC 07 y SPEC 08).
- Crear `scraper/run_preferencias.py`, que lee `preferencias_usuario` y `intereses_fuentes`, resuelve los crawls y los lanza con `CrawlerProcess`.
- Función pura `resolver_crawls(seleccionados, mapeo)` para poder verificar el plan sin red ni base de datos.
- Bandera `--dry-run` que imprime el plan y no crawlea ni escribe.
- Saltar con warning los pares interés/fuente sin mapeo; el resto de la ejecución continúa.
- Con `selected_interests` vacío: warning, 0 spiders, salida 0.
- Deduplicar por `(spider, categoria)` si dos intereses apuntan a la misma categoría.
- Borrar una sola vez las noticias de GitHub Blog y Dev.to que quedaron con `categoria` de fuente y re-crawlear con el interés.

**Out of scope (for future specs):**

- Cambios en la app móvil (`src/`): el feed y las relacionadas siguen leyendo `noticias.categoria` tal cual.
- Filtrar u ocultar noticias en la app según `selected_interests`.
- Afectar a las fuentes fijas: `infoq_arquitectura`, `thehackernews` y `hacker_news` siguen igual.
- Purga automática de noticias de intereses que el usuario deselecciona.
- Paginación, nuevos spiders o nuevas categorías por fuente.
- Programación periódica (cron, GitHub Actions, EAS) del runner.
- Más de una categoría por par interés/fuente en el seed (el esquema lo permite, el seed no lo usa).
- Cambios en `pipelines.py`, `settings.py`, `items.py`, `scrapy.cfg` o el esquema de `noticias`.
- Preferencias multiusuario: se mantiene la fila fija `00000000-0000-0000-0000-000000000001`.
- Resúmenes con IA, Playwright, proxies o reintentos.

## Data model

### Tabla nueva `intereses_fuentes`

```sql
create table public.intereses_fuentes (
  id uuid primary key default gen_random_uuid(),
  interes_id text not null references public.intereses(id)
    on update cascade on delete cascade,
  spider text not null check (spider in ('github_blog', 'devto')),
  categoria text not null check (length(trim(categoria)) > 0),
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  unique (interes_id, spider, categoria)
);

alter table public.intereses_fuentes enable row level security;

create policy "Permitir lectura pública de intereses_fuentes"
  on public.intereses_fuentes for select
  to anon, authenticated
  using (true);
```

**Convenciones:**

- `interes_id` referencia `intereses.id` (texto, PK). Renombrar un interés arrastra el mapeo.
- `spider` es el `name` de Scrapy, no el nombre visible de la fuente.
- `categoria` es el slug que entiende la fuente (`security`, `programming`, `ai-and-ml`).
- `noticias.categoria` sigue siendo `text`; para las fuentes dinámicas pasa a guardar el `interes_id`, no el slug de la fuente.
- `activo = false` desactiva un par sin borrarlo; el runner solo lee `activo = true`.

### Seed aprobado (10 filas)

| `interes_id`     | `spider`      | `categoria`   |
| :--------------- | :------------ | :------------ |
| `ciberseguridad` | `github_blog` | `security`    |
| `ciberseguridad` | `devto`       | `security`    |
| `cloud`          | `devto`       | `cloud`       |
| `hardware`       | `devto`       | `hardware`    |
| `ia`             | `github_blog` | `ai-and-ml`   |
| `ia`             | `devto`       | `ai`          |
| `movil`          | `devto`       | `mobile`      |
| `programacion`   | `github_blog` | `engineering` |
| `programacion`   | `devto`       | `programming` |
| `videojuegos`    | `devto`       | `gamedev`     |

```sql
insert into public.intereses_fuentes (interes_id, spider, categoria) values
  ('ciberseguridad', 'github_blog', 'security'),
  ('ciberseguridad', 'devto', 'security'),
  ('cloud', 'devto', 'cloud'),
  ('hardware', 'devto', 'hardware'),
  ('ia', 'github_blog', 'ai-and-ml'),
  ('ia', 'devto', 'ai'),
  ('movil', 'devto', 'mobile'),
  ('programacion', 'github_blog', 'engineering'),
  ('programacion', 'devto', 'programming'),
  ('videojuegos', 'devto', 'gamedev');
```

GitHub Blog no tiene categoría viva para `cloud`, `hardware`, `movil` ni `videojuegos` (`enterprise` y `product` responden 404). Esos intereses solo crawlean Dev.to.

### Cambio en el ítem de los spiders dinámicos

```python
# github_spider.py y devto_spider.py
{
    "titulo": str,
    "url": str,
    "resumen": str,
    "image_url": str | None,
    "contenido": str,
    "fuente": "GitHub Blog" | "Dev.to",
    "categoria": str,  # interes_id cuando el runner pasa `interes`; si no, el slug de la fuente
    "score": 100,
}
```

### Plan de crawls

`resolver_crawls` produce una lista sin duplicados y en orden estable:

```python
# Entrada
seleccionados = ["ciberseguridad", "cloud", "programacion", "ia", "videojuegos"]
mapeo = [{"interes_id": "ia", "spider": "github_blog", "categoria": "ai-and-ml"}, ...]

# Salida (ordenada por spider y categoria)
[
    {"spider": "devto", "categoria": "ai", "interes": "ia"},
    {"spider": "devto", "categoria": "cloud", "interes": "cloud"},
    {"spider": "devto", "categoria": "gamedev", "interes": "videojuegos"},
    {"spider": "devto", "categoria": "mobile", "interes": "movil"},  # si estuviera seleccionado
    {"spider": "devto", "categoria": "programming", "interes": "programacion"},
    {"spider": "devto", "categoria": "security", "interes": "ciberseguridad"},
    {"spider": "github_blog", "categoria": "ai-and-ml", "interes": "ia"},
    {"spider": "github_blog", "categoria": "engineering", "interes": "programacion"},
    {"spider": "github_blog", "categoria": "security", "interes": "ciberseguridad"},
]
```

La app no cambia: `NewsItem.category` sigue siendo `string`, y `useNoticiasRelacionadas` sigue agrupando por `categoria`.

## Implementation plan

1. **Crear la tabla y el seed**  
   Aplicar la migración `intereses_fuentes` con el DDL, la política RLS y el `insert` de las 10 filas. Verificar con `select * from public.intereses_fuentes order by interes_id, spider;` que hay exactamente 10 filas y que todos los `interes_id` existen en `intereses`.

2. **Añadir `interes` a `github_blog`**  
   En `scraper/techfeed_scraper/spiders/github_spider.py`, cambiar la firma a `__init__(self, categoria="engineering", interes=None, *args, **kwargs)`, guardar `self.interes = (interes or self.categoria).strip().lower()` y usar `self.interes` en el campo `categoria` del ítem de `parse`. Verificar con `scrapy crawl github_blog -a categoria=security -a interes=ciberseguridad -s "ITEM_PIPELINES={}" -O "$env:TEMP\opencode\github_pref.json"` que todos los ítems llevan `categoria == "ciberseguridad"`.

3. **Añadir `interes` a `devto`**  
   Mismo cambio en `scraper/techfeed_scraper/spiders/devto_spider.py`: `__init__(self, tag="softwareengineering", interes=None, *args, **kwargs)`, `self.interes = (interes or self.tag).strip().lower()` y `categoria = self.interes`. Verificar con `scrapy crawl devto -a tag=security -a interes=ciberseguridad -s "ITEM_PIPELINES={}" -O "$env:TEMP\opencode\devto_pref.json"` que todos los ítems llevan `categoria == "ciberseguridad"`.

4. **Crear el runner y la función pura**  
   Crear `scraper/run_preferencias.py` con `PREFERENCIAS_ID`, `SPIDERS = {"github_blog": GithubBlogSpider, "devto": DevToSpider}`, `PARAMETROS = {"github_blog": "categoria", "devto": "tag"}`, `resolver_crawls(seleccionados, mapeo)` y `main(dry_run)`. El runner hace `load_dotenv()`, crea el cliente con `SUPABASE_URL`/`SUPABASE_KEY`, lee `preferencias_usuario.selected_interests` y `intereses_fuentes` con `activo = true`. Si la lectura falla, registra el error y sale con código 1.

5. **Implementar el lanzamiento**  
   En `main`, si `resolver_crawls` devuelve una lista vacía, registrar un warning y salir con 0 sin crear `CrawlerProcess`. Si hay crawls, imprimir el plan, y salvo `--dry-run`, crear `CrawlerProcess(get_project_settings())`, llamar `process.crawl(SPIDERS[spider], **{PARAMETROS[spider]: categoria, "interes": interes})` por cada entrada y ejecutar `process.start()`. Añadir `argparse` con `--dry-run`.

6. **Verificar el plan sin escribir**  
   Ejecutar `.\venv\Scripts\python.exe run_preferencias.py --dry-run` desde `scraper/` con las preferencias actuales y comprobar que imprime 8 crawls: 3 de `github_blog` (`ai-and-ml`, `engineering`, `security`) y 5 de `devto` (`ai`, `cloud`, `gamedev`, `programming`, `security`). Ejecutar el snippet de la sección de verificación para los casos vacío, `hardware` y `programacion`.

7. **Limpiar las noticias dinámicas viejas**  
   Ejecutar una sola vez:

   ```sql
   delete from public.noticias
   where fuente in ('GitHub Blog', 'Dev.to')
     and categoria in ('engineering', 'softwareengineering');
   ```

   Verificar que `select count(*) from public.noticias where fuente in ('GitHub Blog','Dev.to') and categoria in ('engineering','softwareengineering');` devuelve 0.

8. **Crawlear según preferencias**  
   Ejecutar `.\venv\Scripts\python.exe run_preferencias.py` desde `scraper/`. Confirmar en el log que se lanzaron los 8 crawls del paso 6 y que cada ítem guardado tiene `categoria` igual a un `intereses.id`.

## Acceptance criteria

- [ ] `intereses_fuentes` existe con 10 filas y la restricción `unique (interes_id, spider, categoria)`.
- [ ] RLS está habilitado en `intereses_fuentes` y existe una política `SELECT` para `anon` y `authenticated`.
- [ ] Los 10 `interes_id` del seed existen en `intereses`.
- [ ] `scrapy list` sigue mostrando `infoq_arquitectura`, `thehackernews`, `hacker_news`, `github_blog` y `devto`.
- [ ] `scrapy crawl github_blog -a categoria=security -a interes=ciberseguridad -s "ITEM_PIPELINES={}"` devuelve ítems con `categoria == "ciberseguridad"`.
- [ ] `scrapy crawl github_blog -a categoria=security -s "ITEM_PIPELINES={}"` (sin `interes`) sigue devolviendo `categoria == "security"`.
- [ ] `scrapy crawl devto -a tag=security -a interes=ciberseguridad -s "ITEM_PIPELINES={}"` devuelve ítems con `categoria == "ciberseguridad"`.
- [ ] `scrapy crawl devto -a tag=security -s "ITEM_PIPELINES={}"` (sin `interes`) sigue devolviendo `categoria == "security"`.
- [ ] `resolver_crawls([], mapeo)` devuelve `[]`.
- [ ] `resolver_crawls(["hardware"], mapeo)` devuelve solo el crawl `devto` / `hardware` / `hardware`.
- [ ] `resolver_crawls(["programacion"], mapeo)` devuelve exactamente `github_blog`/`engineering` y `devto`/`programming`.
- [ ] `resolver_crawls` no devuelve dos entradas con el mismo `(spider, categoria)`.
- [ ] `python run_preferencias.py --dry-run` con las preferencias actuales imprime 8 crawls y no escribe en `noticias`.
- [ ] Con `selected_interests = []`, el runner registra un warning, lanza 0 spiders y sale con código 0.
- [ ] Tras el paso 7, no quedan filas con `fuente in ('GitHub Blog','Dev.to')` y `categoria in ('engineering','softwareengineering')`.
- [ ] Tras el paso 8, ninguna fila de `GitHub Blog` o `Dev.to` tiene una `categoria` que no sea un `intereses.id`.
- [ ] `pipelines.py`, `settings.py`, `items.py`, `scrapy.cfg` y `src/` no cambian.
- [ ] `npx expo lint` y `npx tsc --noEmit` no empeoran (no se toca `src/`; los errores preexistentes quedan fuera de esta spec).

## Verification

```powershell
cd "C:\Users\Pedro Ramírez\Documents\Proyectos\TechFeed-App\scraper"

# 1. Plan sin crawlear
.\venv\Scripts\python.exe run_preferencias.py --dry-run

# 2. Spiders dinámicos con interés
.\venv\Scripts\scrapy.exe crawl github_blog -a categoria=security -a interes=ciberseguridad -s "ITEM_PIPELINES={}" -O "$env:TEMP\opencode\github_pref.json"
.\venv\Scripts\scrapy.exe crawl devto -a tag=security -a interes=ciberseguridad -s "ITEM_PIPELINES={}" -O "$env:TEMP\opencode\devto_pref.json"
```

Comprobación de la función pura (sin red ni Supabase):

```powershell
@'
from run_preferencias import resolver_crawls

mapeo = [
    {"interes_id": "ciberseguridad", "spider": "github_blog", "categoria": "security"},
    {"interes_id": "ciberseguridad", "spider": "devto", "categoria": "security"},
    {"interes_id": "cloud", "spider": "devto", "categoria": "cloud"},
    {"interes_id": "hardware", "spider": "devto", "categoria": "hardware"},
    {"interes_id": "ia", "spider": "github_blog", "categoria": "ai-and-ml"},
    {"interes_id": "ia", "spider": "devto", "categoria": "ai"},
    {"interes_id": "movil", "spider": "devto", "categoria": "mobile"},
    {"interes_id": "programacion", "spider": "github_blog", "categoria": "engineering"},
    {"interes_id": "programacion", "spider": "devto", "categoria": "programming"},
    {"interes_id": "videojuegos", "spider": "devto", "categoria": "gamedev"},
]

assert resolver_crawls([], mapeo) == []

solo_hardware = resolver_crawls(["hardware"], mapeo)
assert solo_hardware == [
    {"spider": "devto", "categoria": "hardware", "interes": "hardware"}
], solo_hardware

programacion = resolver_crawls(["programacion"], mapeo)
assert programacion == [
    {"spider": "devto", "categoria": "programming", "interes": "programacion"},
    {"spider": "github_blog", "categoria": "engineering", "interes": "programacion"},
], programacion

actuales = resolver_crawls(
    ["ciberseguridad", "cloud", "programacion", "ia", "videojuegos"], mapeo
)
assert len(actuales) == 8, actuales
assert len({(c["spider"], c["categoria"]) for c in actuales}) == 8

print("OK: resolver_crawls")
'@ | .\venv\Scripts\python.exe -
```

Validación del JSON exportado:

```powershell
@'
import json
import os

for nombre, interes in [("github_pref.json", "ciberseguridad"), ("devto_pref.json", "ciberseguridad")]:
    ruta = os.path.join(os.environ["TEMP"], "opencode", nombre)
    items = json.load(open(ruta, encoding="utf-8"))
    assert items, f"{nombre}: no se exportó ningún ítem"
    for i in items:
        assert i["categoria"] == interes, (nombre, i["categoria"], i["url"])

print("OK: categoria = interes en ambos spiders")
'@ | .\venv\Scripts\python.exe -
```

Comprobación en Supabase después del crawl real:

```sql
-- Plan ejecutado vs. filas guardadas
select fuente, categoria, count(*) as n
from public.noticias
group by fuente, categoria
order by fuente, categoria;

-- No deben quedar slugs de fuente en fuentes dinámicas
select count(*) as viejas
from public.noticias
where fuente in ('GitHub Blog', 'Dev.to')
  and categoria in ('engineering', 'softwareengineering');

-- Toda categoria dinámica debe ser un interés
select distinct n.categoria
from public.noticias n
left join public.intereses i on i.id = n.categoria
where n.fuente in ('GitHub Blog', 'Dev.to') and i.id is null;
```

## Decisions taken and discarded

- **Sí:** mapeo en Supabase (`intereses_fuentes`). Se ajusta sin deploy y el runner lo lee igual que las preferencias.
- **Sí:** columna `spider` con el `name` de Scrapy, no el nombre visible. El runner necesita el nombre exacto para `process.crawl`; el nombre de la fuente es solo presentación.
- **Sí:** el argumento de cada spider se resuelve en código (`PARAMETROS`), no en la tabla. Son dos claves fijas (`categoria`/`tag`) y no justifican una columna más.
- **Sí:** `noticias.categoria` guarda el `interes_id` en fuentes dinámicas. Es lo que permite personalizar el feed y las relacionadas sin tocar la app.
- **Sí:** argumento `interes` separado del slug de la fuente. `categoria` sigue significando "sección de la fuente" dentro del spider; el ítem guarda el interés.
- **Sí:** comportamiento retrocompatible sin `-a interes`. Los comandos manuales de SPEC 07 y SPEC 08 siguen funcionando como antes.
- **Sí:** `CrawlerProcess` en un solo proceso. Evita lanzar 8 procesos de Scrapy y comparte settings, reactor y logging.
- **Sí:** `resolver_crawls` como función pura. Permite probar el plan sin red ni Supabase, incluido el caso vacío.
- **Sí:** `--dry-run`. Verifica preferencias y mapeo sin escribir en `noticias`.
- **Sí:** saltar solo el par sin mapeo. `hardware` en GitHub no debe impedir el crawl de `hardware` en Dev.to.
- **Sí:** preferencias vacías → 0 crawls y salida 0 con warning. No se inventan defaults que el usuario no eligió.
- **Sí:** deduplicar por `(spider, categoria)`. Si dos intereses comparten categoría, se crawlea una vez y gana el primer interés de `selected_interests`.
- **Sí:** borrar y re-crawlear las 34 filas viejas. El `upsert` por `url` actualizaría las que sigan en la primera página, pero las demás quedarían con el slug viejo.
- **Sí:** seed de 10 filas con una categoría por par. Cubre los 7 intereses sin inventar secciones que la fuente no tiene.
- **No:** cambiar el esquema de `noticias` o añadir `interes_id`. `categoria` ya es `text` y el valor cabe sin migración.
- **No:** tocar la app. El feed lee `categoria` como texto y no requiere cambios para guardar el interés.
- **No:** afectar a las fuentes fijas. InfoQ, The Hacker News y Hacker News no reciben categoría por argumento.
- **No:** purgar noticias de intereses deseleccionados. Es una decisión de producto y va en otra spec.
- **No:** programar el runner (cron/Actions). Sigue siendo una ejecución manual.
- **No:** varias categorías por par en el seed. El esquema lo permite, pero hoy no hay una segunda sección útil verificada.
- **No:** preferencias multiusuario. La fila fija `...0001` sigue siendo la única fuente.
- **No:** Playwright, proxies, reintentos o resúmenes con IA. No cambia el acceso a las fuentes.

## Identified risks

| Risk                                                          | Mitigation                                                                                                                            |
| :------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------ |
| `SUPABASE_KEY` es anon y RLS bloquea `intereses_fuentes`      | La migración crea política `SELECT` para `anon` y `authenticated`, igual que `intereses`. Si la clave es service role, RLS no aplica. |
| Un interés se renombra o se borra                             | FK con `on update cascade on delete cascade`; el mapeo no queda huérfano.                                                             |
| Dos intereses apuntan a la misma `(spider, categoria)`        | `resolver_crawls` deduplica y conserva el primer interés de `selected_interests`. Hoy el seed no tiene duplicados.                    |
| Una URL aparece en dos categorías de GitHub Blog (cross-post) | El `upsert` por `url` deja la `categoria` del último crawl. El orden es estable (por spider y categoría); se acepta y se documenta.   |
| El runner se ejecuta desde otra carpeta                       | `get_project_settings()` necesita `scrapy.cfg`; la spec documenta ejecutarlo desde `scraper/`.                                        |
| El borrado del paso 7 deja el feed sin fuentes dinámicas      | Se ejecuta inmediatamente antes del crawl real del paso 8, en la misma sesión.                                                        |
| Un tag o categoría deja de existir                            | El spider ya termina con 0 ítems y un warning (SPEC 07 y SPEC 08); el runner no se cae y sigue con los demás pares.                   |
| Un interés nuevo no tiene filas en `intereses_fuentes`        | El runner registra un warning y lo omite; no bloquea el resto.                                                                        |
| `CrawlerProcess` se instancia dos veces en la misma sesión    | Solo se crea en `main` cuando hay crawls y no es `--dry-run`; la función pura no lo toca.                                             |
| El seed se aplica dos veces                                   | `unique (interes_id, spider, categoria)` y un `insert` idempotente con `on conflict do nothing` si se reejecuta.                      |

## What is **not** in this spec

- Cambios en la app móvil, filtrado del feed u ocultamiento de noticias no seleccionadas.
- Fuentes fijas (`infoq_arquitectura`, `thehackernews`, `hacker_news`).
- Purga de noticias de intereses deseleccionados.
- Paginación, nuevos spiders o categorías adicionales por par.
- Programación periódica del runner.
- Cambios en `noticias`, `pipelines.py`, `settings.py`, `items.py` o `scrapy.cfg`.
- Preferencias multiusuario.
- Playwright, proxies, reintentos o resúmenes con IA.

Cada uno de esos puntos, si se aborda, va en su propia spec.
