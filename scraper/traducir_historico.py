"""Traduce el histórico de noticias que aún no tienen titulo_es.

Idempotente: solo procesa filas donde titulo_es es NULL o vacío. No respeta el
cupo diario ni altera created_at, published_at ni las columnas originales.
"""

import argparse
import logging
import os
import sys

from dotenv import load_dotenv
from supabase import create_client

from techfeed_scraper.traduccion import inicializar, traducir

load_dotenv()

logger = logging.getLogger(__name__)

TAMANO_LOTE = 20
CAMPOS = (
    ("titulo", "titulo_es", False),
    ("resumen", "resumen_es", False),
    ("contenido", "contenido_es", True),
)


def obtener_client():
    supabase_url = os.getenv("SUPABASE_URL")
    supabase_key = os.getenv("SUPABASE_KEY")
    if not supabase_url or not supabase_key:
        raise ValueError("Faltan las variables de entorno SUPABASE_URL y/o SUPABASE_KEY.")
    return create_client(supabase_url, supabase_key)


def filas_pendientes(supabase, limite=TAMANO_LOTE):
    respuesta = (
        supabase.table("noticias")
        .select("id, titulo, resumen, contenido")
        .or_("titulo_es.is.null,titulo_es.eq.")
        .order("created_at", desc=False)
        .limit(limite)
        .execute()
    )
    return respuesta.data or []


def traducir_fila(fila):
    actualizacion = {}
    for campo, destino, proteger_codigo in CAMPOS:
        valor = fila.get(campo)
        if not isinstance(valor, str) or not valor.strip():
            actualizacion[destino] = ""
            continue
        try:
            actualizacion[destino] = traducir(valor, proteger_codigo=proteger_codigo)
        except Exception:
            logger.exception("Fallo al traducir %s de noticia %s", campo, fila.get("id"))
            actualizacion[destino] = ""
    return actualizacion


def main(limite_lote=TAMANO_LOTE):
    supabase = obtener_client()
    inicializar()

    procesadas = 0
    while True:
        filas = filas_pendientes(supabase, limite=limite_lote)
        if not filas:
            break

        for fila in filas:
            actualizacion = traducir_fila(fila)
            try:
                respuesta = (
                    supabase.table("noticias")
                    .update(actualizacion)
                    .eq("id", fila["id"])
                    .execute()
                )
                filas_afectadas = len(respuesta.data or [])
                if filas_afectadas == 0:
                    logger.error(
                        "Noticia %s no se actualizó (0 filas afectadas; revisa permisos/RLS)",
                        fila.get("id"),
                    )
                    continue
                procesadas += 1
                logger.info(
                    "Noticia %s traducida (%d procesadas)", fila.get("id"), procesadas
                )
            except Exception:
                logger.exception("Error al actualizar noticia %s", fila.get("id"))

        # Si ninguna fila salió del filtro por error de actualización, evitamos bucle infinito.
        pendientes = filas_pendientes(supabase, limite=1)
        if pendientes and pendientes[0].get("id") == filas[0].get("id"):
            logger.error(
                "La primera fila pendiente no se pudo actualizar; se detiene para evitar bucle infinito."
            )
            return 1

    logger.info("Histórico traducido. Filas actualizadas: %d", procesadas)
    return 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description="Traduce al español las noticias históricas sin titulo_es."
    )
    parser.add_argument(
        "--lote",
        type=int,
        default=TAMANO_LOTE,
        help="Cantidad de filas por pasada (default: 20).",
    )
    args = parser.parse_args()

    logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
    sys.exit(main(limite_lote=max(1, args.lote)))
