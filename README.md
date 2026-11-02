# TechFeed App (React Native + Supabase + Scrapy)

Una aplicación móvil automatizada que recopila, resume y clasifica noticias diarias sobre Programación, Inteligencia Artificial, Ciberseguridad y Hardware utilizando técnicas avanzadas de Web Scraping y un backend Serverless.

## Arquitectura del Proyecto

El proyecto está dividido en dos ecosistemas principales que operan de forma desacoplada:

1.  **El Motor de Recolección (Scraper):** Desarrollado en Python con Scrapy y Playwright, orquestado automáticamente mediante GitHub Actions. Extrae la información, genera resúmenes y la almacena en la base de datos.
2.  **El Cliente Móvil (App):** Desarrollada con React Native y Expo, que consume los datos directamente desde Supabase, ofreciendo una experiencia fluida y notificaciones push.

## Características Principales

- **Scraping Híbrido:** Uso de Scrapy para sitios web estáticos y Playwright para plataformas SPA y redes sociales (ej. posts de CEOs en LinkedIn/X).
- **Historial Efímero de 7 Días:** Optimización de base de datos con limpieza automática de registros antiguos para mantener el contenido siempre fresco.
- **Sistema de Ranking:** Las noticias se ordenan según su relevancia y popularidad en la fuente original.
- **Notificaciones Push Inteligentes:** Integración con Expo Notifications para alertar sobre la noticia principal del día, con soporte para entrega asíncrona (cuando el dispositivo recupere la conexión).
- **Feed Curado por Categorías:** Filtros personalizables instantáneos (IA, Ciberseguridad, Hardware, etc.) desde la pantalla de configuración.
- **Resúmenes Rápidos:** Previsualización del contexto de la noticia antes de abrir el enlace original.

## Tecnologías Utilizadas

**Frontend (Móvil)**

- React Native (Expo)
- React Navigation (Stack & Bottom Tabs)
- Supabase JS SDK

**Backend & Datos**

- Supabase (PostgreSQL + API REST generada automáticamente)
- pg_cron (Para la limpieza automática de la base de datos)

**Scraping & Automatización**

- Python 3.11+
- Scrapy
- scrapy-playwright
- GitHub Actions (CI/CD)

## Estructura del Repositorio

```text
├── .github/
│   └── workflows/
│       └── scraper.yml         # Cron diario 6:00 am CDMX (límite 20 noticias/día)
├── mobile/                     # Código fuente de React Native (Expo)
│   ├── src/
│   │   ├── screens/            # Inicio, Noticias, Settings, DetalleNoticia
│   │   ├── navigation/         # Configuración de React Navigation
│   │   └── services/           # Conexión con Supabase y Notificaciones
│   └── package.json
├── scraper/                    # Motor de recolección en Python
│   ├── spiders/                # Spiders de Scrapy
│   ├── pipelines.py            # Inserción de datos a Supabase
│   └── requirements.txt
└── README.md
```
