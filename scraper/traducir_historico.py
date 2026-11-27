"""Traduce el histórico de noticias que aún no tienen titulo_es.

Idempotente: por defecto solo procesa filas donde titulo_es es NULL o vacío.
Con --reparar-tokens, reprocesa filas ya traducidas que contienen tokens rotos
([[2]], [[Tn]] manglados, etc.). No respeta el cupo diario ni altera
created_at, published_at ni las columnas originales.
"""

import argparse
import logging
import os
import sys

from dotenv import load_dotenv
from supabase import create_client

from techfeed_scraper.traduccion import inicializar, tiene_tokens_rotos, traducir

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


CAMPOS_ES = ("titulo_es", "resumen_es", "contenido_es")


def _fila_tiene_tokens_rotos(fila):
    return any(tiene_tokens_rotos(fila.get(campo)) for campo in CAMPOS_ES)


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


def _filas_lote(supabase, limite, reparar_tokens, offset):
    consulta = supabase.table("noticias").select(
        "id, titulo, resumen, contenido, titulo_es, resumen_es, contenido_es"
    )
    if reparar_tokens:
        consulta = (
            consulta.not_.is_("titulo_es", "null")
            .neq("titulo_es", "")
            .order("created_at", desc=False)
            .range(offset, offset + limite - 1)
        )
    else:
        consulta = (
            consulta.or_("titulo_es.is.null,titulo_es.eq.")
            .order("created_at", desc=False)
            .limit(limite)
        )
    respuesta = consulta.execute()
    return respuesta.data or []


def main(limite_lote=TAMANO_LOTE, reparar_tokens=False):
    supabase = obtener_client()
    inicializar()

    procesadas = 0
    offset = 0
    while True:
        filas = _filas_lote(supabase, limite_lote, reparar_tokens, offset)
        if not filas:
            break

        filas_a_procesar = (
            [fila for fila in filas if _fila_tiene_tokens_rotos(fila)]
            if reparar_tokens
            else filas
        )

        for fila in filas_a_procesar:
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
                    "Noticia %s %s (%d procesadas)",
                    fila.get("id"),
                    "reparada" if reparar_tokens else "traducida",
                    procesadas,
                )
            except Exception:
                logger.exception("Error al actualizar noticia %s", fila.get("id"))

        if reparar_tokens:
            offset += len(filas)
            continue

        # Si ninguna fila salió del filtro por error de actualización, evitamos bucle infinito.
        pendientes = _filas_lote(supabase, 1, reparar_tokens, 0)
        if pendientes and pendientes[0].get("id") == filas[0].get("id"):
            logger.error(
                "La primera fila pendiente no se pudo actualizar; se detiene para evitar bucle infinito."
            )
            return 1

    accion = "reparadas" if reparar_tokens else "traducidas"
    logger.info("Histórico %s. Filas actualizadas: %d", accion, procesadas)
    return 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description=(
            "Traduce al español las noticias históricas sin titulo_es. "
            "Usa --reparar-tokens para reprocesar filas con tokens rotos."
        )
    )
    parser.add_argument(
        "--lote",
        type=int,
        default=TAMANO_LOTE,
        help="Cantidad de filas por pasada (default: 20).",
    )
    parser.add_argument(
        "--reparar-tokens",
        action="store_true",
        help="Reprocesa filas ya traducidas que contienen tokens rotos ([[2]], etc.).",
    )
    args = parser.parse_args()

    logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
    sys.exit(
        main(
            limite_lote=max(1, args.lote),
            reparar_tokens=args.reparar_tokens,
        )
    )
