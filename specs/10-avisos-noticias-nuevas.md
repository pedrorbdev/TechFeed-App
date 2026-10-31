# SPEC 10 — Avisos locales de noticias nuevas y scraper cada 12 h

> **Status:** Aprobado
> **Depends on:** SPEC 09
> **Date:** 2026-10-30
> **Objective:** Avisar con una notificación local al abrir la app cuando haya noticias nuevas desde la última visita al feed, sin repetir el aviso mientras siga activo, y programar el scraper cada 12 h en GitHub Actions.

## Motivo

El objetivo original era recibir un push cuando el GitHub Action terminara. La decisión tomada es usar una **notificación local al abrir la app**, para no montar EAS ni un development build. La consecuencia es explícita y hay que asumirla:

- Si la app está cerrada, **no llega ninguna notificación**. El aviso aparece al abrirla o al volver a primer plano.
- El GitHub Action **no envía notificaciones**. Solo ejecuta los crawls y actualiza `noticias`.
- Si el dispositivo está sin red al abrir la app, la consulta falla y se reintenta en la siguiente apertura.

Sin estado local, cada apertura mostraría un aviso por las mismas noticias. Por eso hacen falta dos piezas:

- Un **watermark** (`vistas_hasta`) con el `created_at` más reciente que el usuario ya vio en el feed.
- Una **notificación activa** con fecha de envío y caducidad de 24 h, para no repetir el aviso mientras el usuario no abra Noticias.

`noticias.created_at` sirve como watermark porque el `upsert` por `url` solo actualiza las columnas del ítem y no toca `created_at` en las filas existentes. Una noticia re-crawleada no vuelve a contar como nueva.

No existe `.github/workflows/` en el repo. Esta spec crea el workflow porque así se decidió, pero su único trabajo es ejecutar `scraper/run_preferencias.py`; la parte de avisos vive entera en la app.

## Scope

**In:**

- Instalar `expo-notifications` y declarar el plugin en `app.json` con `enableRemoteNotifications: false`.
- Pedir permiso de notificaciones al abrir la app, una sola vez por sesión.
- Crear el canal Android `noticias` con importancia alta.
- Guardar el estado de avisos en AsyncStorage bajo la clave versionada `techfeed:notificaciones:v1`.
- Inicializar el watermark con el `created_at` más reciente de `noticias`; si la tabla está vacía, usar `1970-01-01T00:00:00.000Z`.
- Revisar noticias nuevas al arrancar la app y en cada transición de `AppState` a `active`.
- Consultar el total y los 3 títulos más recientes con `created_at > vistas_hasta`.
- Mostrar una notificación local con título en singular/plural, hasta 3 títulos y la línea `+N más` cuando haya más.
- Abrir la pestaña Noticias al tocar la notificación, incluida la apertura en frío.
- Mantener activa la notificación durante 24 h o hasta que Noticias termine de cargar, lo que ocurra primero.
- Marcar Noticias como visto con el máximo `created_at` de las filas que el feed recibió, solo cuando `useNoticias` terminó sin error.
- Descartar de la bandeja la notificación anterior al mostrar una nueva o cuando Noticias termina de cargar sin error.
- No mostrar banner si la app ya está en Noticias; el feed se encarga de avanzar el watermark cuando termina de cargar.
- Servicio no-op para web, sin importar `expo-notifications` en el bundle web.
- Crear `scraper/requirements.txt` con las versiones que usa el venv local.
- Crear `.github/workflows/scraper.yml` con cron cada 12 h, `workflow_dispatch`, concurrencia y secretos.
- Documentar los secretos `SUPABASE_URL` y `SUPABASE_KEY` del repositorio.

**Out of scope (for future specs):**

- Push remoto, Expo Push API, EAS, `projectId`, tokens de dispositivo o development build.
- `expo-background-task`, `expo-task-manager`, background fetch o cualquier intento de avisar con la app cerrada.
- Tablas o columnas nuevas en Supabase (`notificaciones`, `push_tokens`, `vistas`, etc.).
- Badge en el icono, notificaciones agrupadas, imágenes, sonidos personalizados o acciones interactivas.
- Una notificación por noticia.
- Historial de avisos dentro de la app.
- Interruptor o pantalla de ajustes de notificaciones.
- Filtrar las noticias contadas por `preferencias_usuario.selected_interests`.
- Ejecutar los spiders fijos (`infoq_arquitectura`, `thehackernews`, `hacker_news`) desde el workflow.
- Cambios en `scraper/`, en los spiders, en `pipelines.py`, en `settings.py`, en `items.py` o en el esquema de `noticias`.
- Reintentos con backoff, colas o envío diferido.
- Notificaciones en web.

## Data model

### Estado local de avisos

```ts
// src/types/notificaciones.ts
export type EstadoNotificaciones = {
  version: 1;
  vistas_hasta: string | null; // ISO UTC; max(noticias.created_at) ya visto en el feed
  activa: { enviada_at: string } | null; // ISO UTC; null cuando no hay aviso vigente
};

export type MensajeNotificacion = {
  title: string;
  body: string;
  data: { url: "/feed" };
};
```

Clave de AsyncStorage: `techfeed:notificaciones:v1`.

Estado inicial:

```ts
{
  version: 1,
  vistas_hasta: null,
  activa: null,
}
```

### Constantes

```ts
// src/utils/notificaciones.ts
export const CLAVE_ESTADO = "techfeed:notificaciones:v1";
export const VIGENCIA_ACTIVA_MS = 24 * 60 * 60 * 1000;
export const MAX_TITULOS = 3;
export const MAX_CARACTERES_TITULO = 90;
export const EPOCH = "1970-01-01T00:00:00.000Z";
export const CANAL_ANDROID = "noticias";
```

Una notificación está activa si `activa !== null` y `Date.now() - Date.parse(activa.enviada_at) < VIGENCIA_ACTIVA_MS`. Si `enviada_at` no se puede parsear, se considera inactiva.

### Contrato de las consultas

Todas las consultas usan el cliente `supabase` existente (`src/services/supabase.ts`) y la clave anon. No hay escrituras en la base.

- **Watermark inicial / máximo actual:** `select created_at from noticias where created_at is not null order by created_at desc limit 1`.
  - Si hay fila: `watermark = created_at`.
  - Si no hay filas: `watermark = EPOCH`.
  - Si la consulta falla: no se guarda nada y se reintenta en la siguiente apertura.
- **Noticias nuevas:** `select titulo, created_at from noticias where created_at > :vistas_hasta and titulo is not null order by created_at desc limit 3`, con `count: "exact"`.
  - `total = count ?? data.length`.
  - `titulos = data.map((fila) => fila.titulo)`.
  - Si la consulta falla o `total === 0`, no se muestra nada y no se toca el estado.
- **Marcar feed visto:** `marcarFeedVisto(maxCreatedAt)` recibe el máximo `created_at` de las filas que el feed acaba de mostrar y guarda `vistas_hasta = maxCreatedAt`, `activa = null`.
  - No hace una segunda consulta: usa exactamente lo que el usuario vio.
  - Si el feed no cargó (`loading` o `error`), no se llama.

`noticias.created_at` es nullable en el esquema; por eso todas las consultas filtran `is not null`.

### Contenido de la notificación

```ts
{
  title: total === 1 ? "1 noticia nueva" : `${total} noticias nuevas`,
  body: "Título uno\nTítulo dos\nTítulo tres\n+2 más", // "+N más" solo si total > 3
  data: { url: "/feed" },
}
```

Convenciones:

- Cada título se normaliza con `titulo.replace(/\s+/g, " ").trim()`.
- Cada título se recorta a 90 caracteres; si se recorta, termina en `…`.
- Se muestran como máximo 3 títulos, uno por línea.
- Si `total > 3`, la última línea es `+${total - 3} más`.
- Si no hay títulos utilizables, el cuerpo es `"Abre Noticias para verlas."`.
- El payload usa `trigger: null` en iOS y `{ channelId: "noticias" }` en Android.

### Base de datos

Esta spec **no introduce tablas, columnas, políticas RLS ni migraciones**. `noticias`, `preferencias_usuario` e `intereses_fuentes` quedan como están.

## Implementation plan

1. **Instalar la dependencia y declarar el plugin**  
   Ejecutar `npx expo install expo-notifications`. Añadir a `app.json`, dentro de `expo.plugins`, la entrada `["expo-notifications", { "enableRemoteNotifications": false }]`. Verificar con `npx expo start` que la app arranca en Expo Go y que `npx expo-doctor` no reporta una dependencia incompatible.

2. **Crear tipos y utilidades puras**  
   Crear `src/types/notificaciones.ts` con `EstadoNotificaciones` y `MensajeNotificacion`. Crear `src/utils/notificaciones.ts` con las constantes, `estadoInicial()`, `esActiva(estado, ahoraMs)`, `normalizarTitulo(titulo)` y `construirMensaje(total, titulos)`. `esActiva` y `construirMensaje` no importan React Native ni Expo. Verificar con `npx tsc --noEmit` que no aparecen errores nuevos.

3. **Implementar el servicio nativo de notificaciones**  
   Crear `src/services/notificaciones.ts` con:
   - `Notifications.setNotificationHandler` en el ámbito del módulo, con `shouldShowBanner: true`, `shouldShowList: true`, `shouldPlaySound: true`, `shouldSetBadge: false`.
   - `prepararNotificaciones()`: crea el canal Android `noticias` antes de pedir permiso; lee `getPermissionsAsync()`; si no está concedido y `canAskAgain`, llama a `requestPermissionsAsync()`; cachea el resultado en una variable de módulo para no repetir el prompt en la misma sesión. Cuenta `ios.status === PROVISIONAL` como concedido.
   - `cargarEstado()` / `guardarEstado()`: leen y escriben la clave versionada; si el JSON es inválido, devuelven el estado inicial y lo sobrescriben.
   - `mostrarNotificacion(mensaje)`: descarta las notificaciones de la bandeja y programa una inmediata.
   - `descartarNotificacionActiva()`: llama a `dismissAllNotificationsAsync()`.
   - `obtenerRespuestaPendiente()` / `suscribirRespuesta(handler)`: leen la última respuesta, la limpian y extraen `data.url`; el listener hace lo mismo en caliente.
     Verificar con una llamada temporal de desarrollo que aparece una notificación local y que el handler la muestra con la app abierta; retirar la llamada antes del commit.

4. **Crear el no-op de web**  
   Crear `src/services/notificaciones.web.ts` con las mismas firmas exportadas: `prepararNotificaciones()` siempre `false`, `cargarEstado()` devolviendo el estado inicial, `guardarEstado()` sin efecto, `mostrarNotificacion` y `descartarNotificacionActiva` sin efecto, `obtenerRespuestaPendiente()` devolviendo `null`, y `suscribirRespuesta` devolviendo una función vacía. Verificar con `npx expo start --web` que la app carga sin el error de módulo nativo.

5. **Implementar el servicio de avisos**  
   Crear `src/services/avisos-noticias.ts` con `revisarNoticiasNuevas(enFeed)` y `marcarFeedVisto(maxCreatedAt)`:
   - `revisarNoticiasNuevas` devuelve sin hacer nada en web; si no hay permiso, también.
   - Si `vistas_hasta === null`, consulta el máximo, guarda el watermark y termina sin notificar.
   - Si `activa` existe pero ya venció, la limpia y guarda.
   - Si `enFeed` es `true`, termina sin notificar; el feed marca visto cuando termina de cargar.
   - Consulta las nuevas; si no hay o falla, termina.
   - Si hay una activa vigente, registra el motivo y termina sin avanzar el watermark.
   - Si no hay activa, muestra la notificación y guarda `activa.enviada_at = new Date().toISOString()`. No avanza `vistas_hasta`; eso solo ocurre al ver el feed.
   - `marcarFeedVisto(maxCreatedAt)` guarda `vistas_hasta = maxCreatedAt` y `activa = null`, descarta la bandeja y registra el nuevo watermark. No hace consultas a Supabase.
     Añadir logs de desarrollo con el prefijo `[avisos]` para ver el estado y la decisión.

6. **Enganchar el hook al layout raíz**  
   Crear `src/hooks/use-notificaciones-nuevas.ts` con un `usePathname()` para saber si la ruta actual empieza por `/feed`, un ref para evitar revisiones concurrentes y tres efectos:
   - Revisión al montar.
   - Listener de `AppState` que revisa al pasar a `active`.
   - Listener de respuestas de notificación que hace `router.push("/feed")` y procesa la respuesta pendiente al arrancar en frío.
     Llamar al hook desde `RootLayout` en `src/app/_layout.tsx`. Verificar que la app sigue arrancando y que el log `[avisos]` aparece una vez por apertura.

7. **Marcar Noticias como visto**  
   En `src/app/(tabs)/feed.tsx`, usar un ref para llamar a `marcarFeedVisto(maxCreatedAt)` una sola vez por montaje, solo cuando `loading === false` y `error === null`. Calcular `maxCreatedAt` recorriendo las filas de `noticias` que el feed recibió; si la lista está vacía o ninguna fila tiene `created_at`, usar `EPOCH`. Verificar que abrir Noticias descarta la notificación de la bandeja y que el siguiente foreground no repite el aviso de las mismas noticias.

8. **Fijar las dependencias del scraper**  
   Crear `scraper/requirements.txt` con las versiones del venv local:

   ```text
   Scrapy==2.19.0
   supabase==2.33.0
   python-dotenv==1.2.4
   ```

   Verificar con `scraper\venv\Scripts\python.exe -m pip install --dry-run -r scraper\requirements.txt` que resuelve sin conflictos.

9. **Crear el workflow de GitHub Actions**  
   Crear `.github/workflows/scraper.yml`:

   ```yaml
   name: Scraper TechFeed

   on:
     schedule:
       - cron: "0 */12 * * *"
     workflow_dispatch:

   permissions:
     contents: read

   concurrency:
     group: scraper-techfeed
     cancel-in-progress: false

   jobs:
     scrape:
       runs-on: ubuntu-latest
       timeout-minutes: 30
       defaults:
         run:
           working-directory: scraper
       steps:
         - uses: actions/checkout@v4
         - uses: actions/setup-python@v5
           with:
             python-version: "3.14"
             cache: pip
             cache-dependency-path: scraper/requirements.txt
         - run: python -m pip install --upgrade pip
         - run: python -m pip install -r requirements.txt
         - run: python -u run_preferencias.py
           env:
             SUPABASE_URL: ${{ secrets.SUPABASE_URL }}
             SUPABASE_KEY: ${{ secrets.SUPABASE_KEY }}
   ```

   Verificar que el YAML es válido y que `run_preferencias.py --dry-run` sigue funcionando en local. El workflow no ejecuta los spiders fijos.

## Acceptance criteria

- [ ] `expo-notifications` está en `package.json` y el plugin en `app.json` tiene `enableRemoteNotifications: false`.
- [ ] En el primer arranque con permiso sin decidir, aparece el prompt del sistema una sola vez; negarlo no rompe la app ni vuelve a preguntar en la misma sesión.
- [ ] La primera revisión con filas existentes guarda `vistas_hasta` igual al máximo `created_at` no nulo y no muestra ninguna notificación.
- [ ] La primera revisión con `noticias` vacía guarda `vistas_hasta = "1970-01-01T00:00:00.000Z"` y no muestra ninguna notificación.
- [ ] Con una fila nueva (`created_at > vistas_hasta`) y sin aviso activo, volver a primer plano en una pestaña distinta de Noticias muestra exactamente una notificación local.
- [ ] El título es `"1 noticia nueva"` para una y `"N noticias nuevas"` para N > 1.
- [ ] El cuerpo muestra como máximo 3 títulos, uno por línea, cada uno de 90 caracteres o menos; si hay más de 3, la última línea es `+N más`.
- [ ] Tocar la notificación abre la pestaña Noticias, tanto con la app en segundo plano como con la app cerrada.
- [ ] Abrir Noticias con `loading === false` y `error === null` deja `activa = null`, avanza `vistas_hasta` al máximo `created_at` de las filas mostradas y descarta la notificación de la bandeja.
- [ ] Con una notificación activa de menos de 24 h y filas nuevas, no se muestra otra notificación y `vistas_hasta` no cambia.
- [ ] Con una notificación activa de más de 24 h y filas nuevas, el siguiente foreground muestra un aviso cuyo total incluye todas las filas posteriores a `vistas_hasta`.
- [ ] Abrir la app directamente en Noticias no muestra banner y marca las noticias como vistas.
- [ ] Si la consulta a Supabase falla (sin red), no se muestra nada, no hay excepción no controlada y el estado queda intacto para reintentar en el siguiente foreground.
- [ ] El estado se guarda bajo `techfeed:notificaciones:v1`; un JSON inválido se reemplaza por el estado inicial sin romper la app.
- [ ] La app web arranca sin importar `expo-notifications` y sin errores de módulo nativo.
- [ ] `npx expo lint` no añade errores nuevos.
- [ ] `npx tsc --noEmit` no añade errores nuevos; los preexistentes de `src/hooks/use-color-scheme.web.ts` y `src/components/app-tabs.web.tsx` quedan fuera de esta spec.
- [ ] `scraper/requirements.txt` fija `Scrapy==2.19.0`, `supabase==2.33.0` y `python-dotenv==1.2.4`, e instala sin conflictos en Python 3.14.
- [ ] `.github/workflows/scraper.yml` tiene `schedule` con `0 */12 * * *`, `workflow_dispatch`, `permissions: contents: read` y concurrencia sin cancelación.
- [ ] Una ejecución manual del workflow termina en éxito, imprime el plan de crawls y actualiza `noticias`.
- [ ] El workflow lee `SUPABASE_URL` y `SUPABASE_KEY` de secretos; ninguna de las dos aparece en el repo ni en los logs.
- [ ] `python run_preferencias.py --dry-run` sigue funcionando y el workflow no lanza `infoq_arquitectura`, `thehackernews` ni `hacker_news`.
- [ ] No se crean tablas ni columnas nuevas, y la app solo hace `select` sobre `noticias`.

## Verification

### Flujo local de avisos

```powershell
cd "C:\Users\Pedro Ramírez\Documents\Proyectos\TechFeed-App"
npx expo start
```

Con la app abierta en Expo Go:

1. Aceptar el permiso de notificaciones.
2. Confirmar en Metro el log `[avisos]` con `vistas_hasta` igual al máximo `created_at`.
3. Insertar una noticia de prueba:

   ```sql
   insert into public.noticias
     (titulo, url, resumen, contenido, fuente, categoria, image_url, score)
   values
     ('Prueba de aviso', 'https://example.com/aviso-' || gen_random_uuid(),
      '', '', 'Prueba', 'ia', null, 0)
   returning id, created_at;
   ```

4. Poner la app en segundo plano y volver a abrirla en una pestaña distinta de Noticias.
5. Comprobar la notificación, el título y el cuerpo.
6. Tocarla y confirmar que abre Noticias.
7. Volver a segundo plano y primer plano: no debe aparecer otra notificación.
8. Insertar otra fila y repetir: el aviso debe seguir bloqueado por la notificación activa.
9. Abrir Noticias, insertar una tercera fila y volver a primer plano: debe aparecer un aviso nuevo.
10. Limpiar las filas de prueba:

```sql
delete from public.noticias where fuente = 'Prueba';
```

### Caducidad de 24 h

Cambiar temporalmente `VIGENCIA_ACTIVA_MS` a `10_000`, repetir los pasos 3 a 5, esperar 11 s, insertar otra fila y volver a primer plano. Debe aparecer un aviso nuevo con el total acumulado desde la última visita al feed. Restaurar `VIGENCIA_ACTIVA_MS` a `24 * 60 * 60 * 1000`.

### Web

```powershell
npx expo start --web
```

La app debe cargar sin el error de `expo-notifications` y sin intentar pedir permisos.

### Lint y tipos

```powershell
npx expo lint
npx tsc --noEmit
```

Se comparan los resultados con la línea base actual. No se aceptan errores nuevos.

### Workflow

```powershell
gh secret set SUPABASE_URL
gh secret set SUPABASE_KEY
gh workflow run scraper.yml
gh run list --workflow scraper.yml --limit 1
gh run watch
```

Los valores de los secretos se pegan en el prompt de `gh`; no se escriben en el repo ni en la terminal compartida. Después del run:

```sql
select count(*) as total, max(created_at) as ultima
from public.noticias;
```

El conteo debe ser mayor o igual al anterior y el plan de crawls debe aparecer en el log.

## Decisions taken and discarded

- **Sí:** notificación local al abrir. Fue la decisión explícita para evitar EAS y un development build; se acepta que no hay aviso con la app cerrada.
- **Sí:** el workflow solo actualiza `noticias`. Un runner de GitHub no puede mostrar una notificación local en el dispositivo.
- **Sí:** estado en AsyncStorage. El aviso es por dispositivo y no necesita tabla, RLS ni tokens.
- **Sí:** clave versionada `techfeed:notificaciones:v1`. Permite migrar el estado sin romper instalaciones viejas.
- **Sí:** watermark con `max(noticias.created_at)`. El `upsert` por `url` no modifica `created_at`, así que una noticia re-crawleada no vuelve a contar.
- **Sí:** primera revisión sin aviso. El watermark se inicializa con lo que ya existe; no se notifica el histórico.
- **Sí:** `EPOCH` cuando la tabla está vacía. Evita tratar `null` como "sin inicializar" en cada arranque.
- **Sí:** notificación activa durante 24 h. Evita un banner por cada apertura y no silencia el aviso para siempre.
- **Sí:** ver Noticias limpia la activa y avanza el watermark. Es la señal de que el usuario ya vio el feed.
- **Sí:** no avanzar el watermark mientras hay una activa. Si el aviso caduca sin que el usuario abra el feed, el siguiente aviso incluye todo lo acumulado, no solo lo último.
- **Sí:** contar todas las noticias nuevas, sin filtrar por `selected_interests`. El feed tampoco filtra hoy; filtrar el aviso crearía una discrepancia.
- **Sí:** 3 títulos y `+N más`. Da contexto sin convertir el push en una lista larga.
- **Sí:** tocar abre `/feed`. Es la pantalla donde el usuario resuelve el aviso.
- **Sí:** no mostrar banner si ya está en Noticias. Sería redundante y el feed ya está visible.
- **Sí:** marcar visto solo con `loading === false` y `error === null`. Si el feed no cargó, el usuario no vio las noticias.
- **Sí:** servicio `.web.ts` no-op. `expo-notifications` no soporta web y el proyecto tiene `output: server`.
- **Sí:** plugin con `enableRemoteNotifications: false`. La app solo usa notificaciones locales; no necesita el entitlement de APNs.
- **Sí:** `requirements.txt` con versiones del venv local. El workflow necesita una instalación reproducible.
- **Sí:** Python 3.14 en el workflow. Es la versión con la que se probó el scraper en local.
- **Sí:** cron `0 */12 * * *`. Dos ejecuciones diarias en UTC, como se decidió.
- **Sí:** concurrencia sin cancelación. Evita que dos crawls escriban a la vez; no corta un run a medias.
- **No:** push remoto/EAS. Exige projectId, credenciales y development build; se descartó.
- **No:** background tasks. No garantizan puntualidad y también exigen development build.
- **No:** tablas de notificaciones o tokens. No hay push ni estado compartido entre dispositivos.
- **No:** badge, imágenes, sonidos personalizados o acciones. No aportan al caso actual.
- **No:** una notificación por noticia. Un run puede traer decenas.
- **No:** historial o pantalla de ajustes. No se pidió y añade UI.
- **No:** filtrar por intereses. El feed completo es la fuente de verdad.
- **No:** ejecutar los spiders fijos en el workflow. `run_preferencias.py` solo orquesta las fuentes dinámicas.
- **No:** tocar `scraper/`, los spiders o el esquema de `noticias`. La feature es de app y orquestación.

## Identified risks

| Risk                                                     | Mitigation                                                                                                                                |
| :------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------- |
| La app está cerrada y no llega nada                      | Consecuencia aceptada de la notificación local. El aviso aparece al abrir o volver a primer plano.                                        |
| El usuario niega el permiso                              | No se notifica y no se rompe nada. Si lo concede después, el watermark ya está inicializado y no se avisa del histórico.                  |
| El usuario nunca abre Noticias                           | La activa caduca a las 24 h y el siguiente aviso incluye todo lo acumulado.                                                               |
| Sin red al abrir la app                                  | La consulta falla, no se modifica el estado y se reintenta en el siguiente foreground.                                                    |
| `created_at` duplicado al microsegundo                   | La consulta usa `>`; una fila con el mismo timestamp que el watermark podría no contar. La precisión de Postgres hace el caso improbable. |
| Reloj del dispositivo adelantado o atrasado              | El watermark usa `created_at` del servidor. Solo la caducidad de 24 h usa el reloj del dispositivo.                                       |
| AsyncStorage corrupto o de una versión anterior          | `cargarEstado` valida el JSON y cae al estado inicial; la clave incluye `:v1`.                                                            |
| El feed falla al cargar                                  | `marcarFeedVisto` no se llama y la notificación sigue activa; el usuario puede reintentar.                                                |
| GitHub retrasa el cron o lo desactiva por inactividad    | Hay `workflow_dispatch`; GitHub desactiva schedules tras 60 días sin actividad en el repo y se reactivan a mano.                          |
| `SUPABASE_KEY` con permisos insuficientes                | Debe ser la misma service role del `scraper/.env`; la clave anon no puede hacer `upsert` porque `noticias` solo tiene política `SELECT`.  |
| Fuga de la service role en logs                          | Se usa `secrets` y `run_preferencias.py` no imprime la clave. No se escribe ningún secreto en el repo.                                    |
| El workflow solo actualiza fuentes dinámicas             | InfoQ, The Hacker News y Hacker News siguen dependiendo de ejecuciones manuales; se documenta como fuera de alcance.                      |
| Expo Go no aplica el plugin                              | Las notificaciones locales funcionan en Expo Go; el plugin aplica al generar un build. Se verifica también en un build cuando exista.     |
| El handler no muestra la notificación con la app abierta | Se configura `shouldShowBanner` y `shouldShowList`, y se prueba el caso de foreground en la verificación.                                 |

## What is **not** in this spec

- Push remoto, Expo Push, EAS, tokens o development build.
- Avisos con la app cerrada o tareas en segundo plano.
- Tablas, columnas, migraciones o políticas RLS nuevas.
- Badge, imágenes, sonidos personalizados, acciones o notificaciones agrupadas.
- Una notificación por noticia.
- Historial de avisos o pantalla de ajustes de notificaciones.
- Filtrar los avisos por `selected_interests`.
- Ejecutar los spiders fijos desde el workflow.
- Cambios en `scraper/`, los spiders, `pipelines.py`, `settings.py`, `items.py` o el esquema de `noticias`.
- Reintentos, colas o envío diferido.
- Notificaciones en web.

Cada uno de esos puntos, si se aborda, va en su propia spec.
