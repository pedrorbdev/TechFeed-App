import logging
import os

from dotenv import load_dotenv
from itemadapter import ItemAdapter
from supabase import create_client

from techfeed_scraper.limite import (
    LIMITE_POR_DEFECTO,
    cargar_urls_conocidas,
    configurar_cupo,
    contar_noticias_de_hoy,
    esta_configurado,
    obtener_cupo,
)
from techfeed_scraper.traduccion import traducir

load_dotenv()

logger = logging.getLogger(__name__)

# Columnas reales de la tabla noticias en Supabase.
# Un campo nuevo en el spider se ignora hasta que se agregue aquí (y a la tabla).
COLUMNAS_NOTICIAS = [
    "titulo",
    "url",
    "resumen",
    "image_url",
    "contenido",
    "fuente",
    "categoria",
    "score",
    "titulo_es",
    "resumen_es",
    "contenido_es",
]


class SupabasePipeline:
    def __init__(self):
        supabase_url = os.getenv("SUPABASE_URL")
        supabase_key = os.getenv("SUPABASE_KEY")

        if not supabase_url or not supabase_key:
            raise ValueError(
                "Faltan las variables de entorno SUPABASE_URL y/o SUPABASE_KEY."
            )

        self.supabase = create_client(supabase_url, supabase_key)

    def open_spider(self):
        """Inicializa el cupo diario si no lo hizo ``run_preferencias.py``."""
        if esta_configurado():
            return

        limite = os.getenv("LIMITE_NOTICIAS_DIARIO", str(LIMITE_POR_DEFECTO))
        try:
            configurar_cupo(
                limite=limite,
                consumidas=contar_noticias_de_hoy(self.supabase),
                urls_conocidas=cargar_urls_conocidas(self.supabase),
            )
        except Exception as exc:
            logger.warning(
                "No se pudo leer el cupo diario desde Supabase (%s); "
                "se usa el límite del entorno sin URLs conocidas.",
                exc,
            )
            configurar_cupo(limite=limite, consumidas=0, urls_conocidas=set())

    def process_item(self, item, spider):
        datos_completos = ItemAdapter(item).asdict()

        descartados = sorted(set(datos_completos) - set(COLUMNAS_NOTICIAS))
        if descartados:
            spider.logger.warning(
                "Campos ignorados (no declarados en COLUMNAS_NOTICIAS): %s",
                ", ".join(descartados),
            )

        datos = {
            clave: valor
            for clave, valor in datos_completos.items()
            if clave in COLUMNAS_NOTICIAS
        }

        url = datos.get("url")
        if not url:
            spider.logger.warning("Item sin 'url'; se omite el upsert en Supabase.")
            return item

        cupo = obtener_cupo()

        if cupo.ya_guardada(url):
            spider.logger.info("Noticia ya conocida; se omite: %s", url)
            return item

        if not cupo.asegurar_reserva(url):
            spider.logger.warning(
                "Cupo diario agotado (%s); se omite: %s", cupo.resumen(), url
            )
            return item

        for campo, destino, proteger_codigo in (
            ("titulo", "titulo_es", False),
            ("resumen", "resumen_es", False),
            ("contenido", "contenido_es", True),
        ):
            valor = datos.get(campo)
            if not isinstance(valor, str) or not valor.strip():
                datos[destino] = ""
                continue
            try:
                datos[destino] = traducir(valor, proteger_codigo=proteger_codigo)
            except Exception:
                spider.logger.exception(
                    "Fallo al traducir %s para %s; se deja vacío", campo, url
                )
                datos[destino] = ""

        try:
            (
                self.supabase.table("noticias")
                .upsert(datos, on_conflict="url")
                .execute()
            )
            cupo.confirmar(url)
            spider.logger.info(
                "Noticia guardada en Supabase: %s (cupo %s)", url, cupo.resumen()
            )
        except Exception as exc:
            cupo.descartar(url)
            spider.logger.error("Error al guardar en Supabase (%s): %s", url, exc)

        return item
