# AGENTS.md

## Stack
- Expo SDK ~58, React Native 0.88, React 19.3.0, TypeScript ~6.0.3
- Expo Router (file-based, routes in `src/app/`, `_layout.tsx` defines navigators). Keep non-route code outside `src/app/`
- Main: `expo-router/entry`

## Commands
- `npx expo start` – dev server
- `npx expo lint` – lint
- `npx tsc --noEmit` – typecheck
- `npx expo-doctor` – deps/config check
- `npx expo install <pkg>` / `npx expo install --fix` – SDK-compatible installs (use instead of npm/yarn/pnpm/bun add)
- `npm run reset-project` – runs `node ./scripts/reset-project.js` (moves/deletes `src/` and `scripts/` to `example/` per prompt; see script)
- Use `bunx` if `bun.lock` exists

**Required before marking done:** `npx expo lint` and `npx tsc --noEmit`.

## Routing/structure
- Routes: `src/app/` (each file = screen). Root layout `src/app/_layout.tsx` wraps with `ThemeProvider`, shows `AnimatedSplashOverlay`, renders `AppTabs`.
- Path aliases: `@/* -> ./src/*`, `@/assets/* -> ./assets/*` (tsconfig)
- `app.json`: `scheme: nerdeala`, web `output: server`, `experiments.typedRoutes: true`, `reactCompiler: true`, Expo Router + Splash Screen plugins

## Native/infra
- No `ios/`/`android/` in repo (generated). Configure via `app.json` + config plugins. Don't edit generated native dirs.
- After adding native libs: need dev build (`npx expo run:ios|android` or `eas build --profile development`). Expo Go only has bundled modules.
- Assets in `assets/images/`; icono fuente `icono.jpg` → derivados `icon.png`, `android-icon-foreground.png`, `android-icon-monochrome.png`, `splash-icon.png`, `favicon.png`
- EAS: use `bunx eas-cli <cmd>` or `npx eas-cli@latest <cmd>`

## Scraper
- `scraper/` es un proyecto Scrapy que corre desde `.github/workflows/scraper.yml` 2 veces al día (6:00 am y 6:00 pm CDMX; crons `0 12 * * *` y `0 0 * * *` UTC)
- `LIMITE_NOTICIAS_DIARIO` (default 40) es el máximo de noticias **nuevas** por día en total; `LIMITE_NOTICIAS_POR_CORRIDA` (default: mitad del diario, 20) es el tope de cada corrida, para que la de la tarde tenga cupo aunque la mañana llene el suyo. El cupo se reparte entre los crawls del plan (`run_preferencias.py`) con pesos GitHub Blog 2, Dev.to 1 e InfoQ 1 (InfoQ se agrega como crawl fijo en cada corrida), y se cuenta con `noticias.created_at` del día en `America/Mexico_City`
- Para probar el plan sin crawlear: `cd scraper && python run_preferencias.py --dry-run`

## Gotchas
- README describes a full split (scraper + mobile in `mobile/`, `scraper/`) but current repo is the **Expo app only** at root (`src/`, `app.json`, no `mobile/`/`scraper/` dirs here).
- `npm run reset-project` is destructive to `src/` and `scripts/` unless you answer to move to `example/`. The script exists in repo.
- Web output is `server` (SSR) in `app.json` — be aware when using browser-only APIs.
- React Compiler + typed routes enabled (experiments).
- `SplashScreen.preventAutoHideAsync()` called in root layout; `AnimatedSplashOverlay` controls hiding.
