import os

from dotenv import load_dotenv
from itemadapter import ItemAdapter
from supabase import create_client

load_dotenv()

# Columnas reales de la tabla 
#oticias en Supabase.
# Un campo nuevo en el spider se ignora hasta que se agregue aqu (y a la tabla).
COLUMNAS_NOTICIAS = [
    "titulo",
    "url",
    "resumen",
    "image_url",
    "contenido",
    "fuente",
    "categoria",
    "score",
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

        if not datos.get("url"):
            spider.logger.warning("Item sin 'url'; se omite el upsert en Supabase.")
            return item

        try:
            (
                self.supabase.table("noticias")
                .upsert(datos, on_conflict="url")
                .execute()
            )
            spider.logger.info("Noticia guardada en Supabase: %s", datos.get("url"))
        except Exception as exc:
            spider.logger.error(
                "Error al guardar en Supabase (%s): %s", datos.get("url"), exc
            )

        return item
