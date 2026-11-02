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

load_dotenv()

logger = logging.getLogger(__name__)

PREFERENCIAS_ID = "00000000-0000-0000-0000-000000000001"

SPIDERS = {
    "github_blog": GithubBlogSpider,
    "devto": DevToSpider,
}

PARAMETROS = {
    "github_blog": "categoria",
    "devto": "tag",
}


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


def repartir_cupo(plan, limite, dia_del_anio):
    """Reparte ``limite`` entre los crawls y rota los sobrantes cada día.

    Cada crawl recibe ``limite // len(plan)`` y los ``limite % len(plan)``
    sobrantes se asignan a partir de una posición distinta cada día, para que
    no se los queden siempre las mismas categorías.
    """
    if not plan:
        return []

    base, sobrante = divmod(max(0, limite), len(plan))
    inicio = dia_del_anio % len(plan)
    orden = plan[inicio:] + plan[:inicio]

    def clave(crawl):
        return (crawl["spider"], crawl["categoria"])

    asignaciones = {clave(crawl): base for crawl in plan}
    for crawl in orden[:sobrante]:
        asignaciones[clave(crawl)] += 1

    return [dict(crawl, max_items=asignaciones[clave(crawl)]) for crawl in plan]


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
    restantes = max(0, limite - consumidas_hoy)
    logger.info(
        "Cupo diario: %d noticias; ya insertadas hoy: %d; disponibles: %d.",
        limite,
        consumidas_hoy,
        restantes,
    )

    plan = resolver_crawls(seleccionados, mapeo)

    if not plan:
        logger.warning(
            "No hay crawls para ejecutar: selected_interests está vacío o sin mapeo."
        )
        return 0

    if restantes == 0:
        logger.info(
            "El cupo diario ya está completo (%d/%d); no se crawlea hoy.",
            consumidas_hoy,
            limite,
        )
        return 0

    dia_del_anio = datetime.now(ZONA_HORARIA).timetuple().tm_yday
    plan = repartir_cupo(plan, restantes, dia_del_anio)

    imprimir_plan(plan)

    if dry_run:
        return 0

    configurar_cupo(
        limite=limite,
        consumidas=consumidas_hoy,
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
