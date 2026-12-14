"""Lanza los crawls dinámicos según los intereses seleccionados por el usuario."""

import argparse
import logging
import os
import sys
from datetime import datetime

from dotenv import load_dotenv
from scrapy.crawler import CrawlerProcess
from scrapy.utils.project import get_project_settings
from supabase import create_client

from techfeed_scraper.limite import (
    LIMITE_POR_DEFECTO,
    ZONA_HORARIA,
    cargar_urls_conocidas,
    configurar_cupo,
    contar_noticias_de_hoy,
)
from techfeed_scraper.spiders.devto_spider import DevToSpider
from techfeed_scraper.spiders.github_spider import GithubBlogSpider
from techfeed_scraper.spiders.infoq_spider import InfoqArquitecturaSpider

import utils.transport
import utils.session
load_dotenv()

logger = logging.getLogger(__name__)

PREFERENCIAS_ID = "00000000-0000-0000-0000-000000000001"

SPIDERS = {
    "github_blog": GithubBlogSpider,
    "devto": DevToSpider,
    "infoq_arquitectura": InfoqArquitecturaSpider,
}

PARAMETROS = {
    "github_blog": "categoria",
    "devto": "tag",
    "infoq_arquitectura": "categoria",
}

# Peso de cada fuente al repartir el cupo. GitHub Blog pesa 2× frente a Dev.to
# e InfoQ, así que recibe la mitad del cupo de cada corrida.
PESOS_FUENTES = {
    "github_blog": 2,
    "devto": 1,
    "infoq_arquitectura": 1,
}

# Crawls fijos que se suman al plan en cada corrida, sin depender de las
# preferencias. InfoQ solo tiene la sección "arquitectura".
CRAWLS_FIJOS = [
    {
        "spider": "infoq_arquitectura",
        "categoria": "arquitectura",
        "interes": "arquitectura",
    },
]


def resolver_crawls(seleccionados, mapeo):
    """Resuelve el plan de crawls a partir de los intereses y el mapeo.

    Deduplica por ``(spider, categoria)`` conservando el primer interés de
    ``seleccionados`` y devuelve el plan ordenado por spider y categoría.
    Los intereses sin ninguna fila en el mapeo se omiten con un warning.
    """
    filas_por_interes = {}
    for fila in mapeo or []:
        filas_por_interes.setdefault(fila["interes_id"], []).append(fila)

    vistos = set()
    plan = []

    for interes in seleccionados or []:
        filas = filas_por_interes.get(interes)
        if not filas:
            logger.warning(
                "El interés '%s' no tiene fuentes mapeadas en intereses_fuentes; se omite.",
                interes,
            )
            continue

        for fila in filas:
            clave = (fila["spider"], fila["categoria"])
            if clave in vistos:
                continue
            vistos.add(clave)
            plan.append(
                {
                    "spider": fila["spider"],
                    "categoria": fila["categoria"],
                    "interes": interes,
                }
            )

    return sorted(plan, key=lambda crawl: (crawl["spider"], crawl["categoria"]))


def leer_limite_diario():
    """Lee ``LIMITE_NOTICIAS_DIARIO`` (noticias nuevas por día, en total)."""
    valor = os.getenv("LIMITE_NOTICIAS_DIARIO", str(LIMITE_POR_DEFECTO))
    try:
        return max(0, int(valor))
    except (TypeError, ValueError):
        logger.warning(
            "LIMITE_NOTICIAS_DIARIO='%s' no es un entero; se usa %d.",
            valor,
            LIMITE_POR_DEFECTO,
        )
        return LIMITE_POR_DEFECTO


def leer_limite_por_corrida(limite_diario):
    """Lee ``LIMITE_NOTICIAS_POR_CORRIDA`` (noticias nuevas por corrida).

    Si no está definido, usa la mitad del límite diario para que las dos
    corridas del día se repartan el cupo equitativamente.
    """
    por_defecto = max(1, limite_diario // 2)
    valor = os.getenv("LIMITE_NOTICIAS_POR_CORRIDA")
    if valor is None:
        return por_defecto
    try:
        return max(0, int(valor))
    except (TypeError, ValueError):
        logger.warning(
            "LIMITE_NOTICIAS_POR_CORRIDA='%s' no es un entero; se usa %d.",
            valor,
            por_defecto,
        )
        return por_defecto


def repartir_cupo(plan, limite, dia_del_anio):
    """Reparte ``limite`` priorizando fuentes y rotando sobrantes cada día.

    Primero se reparte el cupo entre fuentes (spiders) según ``PESOS_FUENTES``:
    GitHub Blog recibe ~2/3 y Dev.to ~1/3. Después, dentro de cada fuente, el
    cupo se reparte en partes iguales entre sus categorías y los sobrantes se
    asignan a partir de una posición distinta cada día, para que no se los
    queden siempre las mismas categorías.
    """
    if not plan:
        return []

    limite = max(0, limite)

    por_fuente = {}
    for crawl in plan:
        por_fuente.setdefault(crawl["spider"], []).append(crawl)

    fuentes = list(por_fuente)
    pesos = [PESOS_FUENTES.get(fuente, 1) for fuente in fuentes]
    total_peso = sum(pesos) or 1

    # Reparto entre fuentes por resto mayor.
    cuotas = []
    for fuente, peso in zip(fuentes, pesos):
        exacta = limite * peso / total_peso
        entera = int(exacta)
        cuotas.append([fuente, entera, exacta - entera])

    sobrante = limite - sum(cuota[1] for cuota in cuotas)
    orden_fuentes = sorted(
        range(len(cuotas)),
        key=lambda i: (-cuotas[i][2], (i + dia_del_anio) % len(cuotas)),
    )
    for i in orden_fuentes[:sobrante]:
        cuotas[i][1] += 1

    cupo_fuente = {cuota[0]: cuota[1] for cuota in cuotas}

    # Reparto dentro de cada fuente, en partes iguales entre sus categorías.
    asignaciones = {}
    for fuente, crawls in por_fuente.items():
        base, extra = divmod(cupo_fuente[fuente], len(crawls))
        inicio = dia_del_anio % len(crawls)
        orden = crawls[inicio:] + crawls[:inicio]
        for i, crawl in enumerate(orden):
            clave = (crawl["spider"], crawl["categoria"])
            asignaciones[clave] = base + (1 if i < extra else 0)

    return [
        dict(crawl, max_items=asignaciones[(crawl["spider"], crawl["categoria"])])
        for crawl in plan
    ]


def leer_preferencias(supabase):
    """Devuelve ``(selected_interests, mapeo activo)`` desde Supabase."""
    preferencias = (
        supabase.table("preferencias_usuario")
        .select("selected_interests")
        .eq("id", PREFERENCIAS_ID)
        .single()
        .execute()
    )
    datos = preferencias.data or {}
    if isinstance(datos, list):
        datos = datos[0] if datos else {}

    mapeo = (
        supabase.table("intereses_fuentes")
        .select("interes_id, spider, categoria")
        .eq("activo", True)
        .execute()
    )

    return datos.get("selected_interests") or [], mapeo.data or []


def imprimir_plan(plan):
    logger.info("Plan de crawls (%d):", len(plan))
    for crawl in plan:
        logger.info(
            "  %s -a %s=%s -a interes=%s -a max_items=%d",
            crawl["spider"],
            PARAMETROS[crawl["spider"]],
            crawl["categoria"],
            crawl["interes"],
            crawl["max_items"],
        )


def main(dry_run=False):
    supabase_url = os.getenv("SUPABASE_URL")
    supabase_key = os.getenv("SUPABASE_KEY")

    if not supabase_url or not supabase_key:
        logger.error("Faltan las variables de entorno SUPABASE_URL y/o SUPABASE_KEY.")
        return 1

    supabase = create_client(supabase_url, supabase_key)

    try:
        seleccionados, mapeo = leer_preferencias(supabase)
        consumidas_hoy = contar_noticias_de_hoy(supabase)
        urls_conocidas = cargar_urls_conocidas(supabase)
    except Exception as exc:
        logger.error("Error al leer preferencias, mapeo o cupo desde Supabase: %s", exc)
        return 1

    limite = leer_limite_diario()
    por_corrida = leer_limite_por_corrida(limite)
    restantes = max(0, limite - consumidas_hoy)
    cupo_corrida = min(restantes, por_corrida)
    logger.info(
        "Cupo diario: %d noticias; ya insertadas hoy: %d; disponibles: %d; "
        "tope de esta corrida: %d.",
        limite,
        consumidas_hoy,
        restantes,
        cupo_corrida,
    )

    plan = resolver_crawls(seleccionados, mapeo)

    if not plan:
        logger.warning(
            "No hay crawls para ejecutar: selected_interests está vacío o sin mapeo."
        )
        return 0

    plan = plan + CRAWLS_FIJOS

    if restantes == 0:
        logger.info(
            "El cupo diario ya está completo (%d/%d); no se crawlea hoy.",
            consumidas_hoy,
            limite,
        )
        return 0

    if cupo_corrida == 0:
        logger.info("El tope por corrida es 0; no se crawlea hoy.")
        return 0

    dia_del_anio = datetime.now(ZONA_HORARIA).timetuple().tm_yday
    plan = repartir_cupo(plan, cupo_corrida, dia_del_anio)

    imprimir_plan(plan)

    if dry_run:
        return 0

    configurar_cupo(
        limite=cupo_corrida,
        consumidas=0,
        urls_conocidas=urls_conocidas,
    )

    process = CrawlerProcess(get_project_settings())
    for crawl in plan:
        process.crawl(
            SPIDERS[crawl["spider"]],
            **{
                PARAMETROS[crawl["spider"]]: crawl["categoria"],
                "interes": crawl["interes"],
                "max_items": crawl["max_items"],
            },
        )
    process.start()

    return 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description="Lanza los crawls dinámicos según las preferencias del usuario."
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Imprime el plan de crawls sin crawlear ni escribir en noticias.",
    )
    args = parser.parse_args()

    logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
    sys.exit(main(dry_run=args.dry_run))
