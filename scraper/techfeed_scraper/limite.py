"""Cupo diario de noticias compartido por todos los spiders de una corrida.

El cupo se cuenta sobre las noticias realmente insertadas en el día (columna
``created_at`` de la tabla ``noticias``), por lo que una corrida manual extra el
mismo día solo inserta lo que falte para llegar al límite.
"""

import os
from datetime import datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

try:
    ZONA_HORARIA = ZoneInfo("America/Mexico_City")
except ZoneInfoNotFoundError:  # Windows sin el paquete tzdata instalado
    # México no aplica horario de verano desde 2022: UTC-6 todo el año.
    ZONA_HORARIA = timezone(timedelta(hours=-6), name="America/Mexico_City")
LIMITE_POR_DEFECTO = 20
TAMANO_PAGINA = 1000


def _normalizar_limite(valor):
    try:
        return max(0, int(valor))
    except (TypeError, ValueError):
        return LIMITE_POR_DEFECTO


def inicio_del_dia(momento=None):
    """Inicio del día actual en hora de México (UTC-6, sin horario de verano)."""
    momento = momento or datetime.now(ZONA_HORARIA)
    fecha_local = momento.astimezone(ZONA_HORARIA).date()
    return datetime.combine(fecha_local, time.min, tzinfo=ZONA_HORARIA)


class CupoDiario:
    """Cupo compartido entre todos los spiders del mismo proceso.

    - ``reservar`` aparta un lugar para una URL nueva (evita repetidas y no
      permite pasar del límite).
    - ``confirmar`` se llama al insertar de verdad en Supabase.
    - ``descartar`` libera la reserva si el insert falla.
    """

    def __init__(self, limite=LIMITE_POR_DEFECTO, consumidas=0, urls_conocidas=None):
        self.limite = _normalizar_limite(limite)
        self.consumidas = max(0, int(consumidas or 0))
        self._vistas = set(urls_conocidas or ())
        self._reservadas = set()

    @property
    def restantes(self):
        return max(0, self.limite - self.consumidas - len(self._reservadas))

    def ya_guardada(self, url):
        """True si la URL ya está en Supabase (o ya se confirmó en esta corrida)."""
        return url in self._vistas

    def reservar(self, url):
        """Reserva un lugar para una URL nueva. False si ya está vista o no hay cupo."""
        if not url or self.ya_guardada(url) or url in self._reservadas:
            return False
        if self.restantes <= 0:
            return False
        self._reservadas.add(url)
        return True

    def asegurar_reserva(self, url):
        """Como ``reservar``, pero acepta URLs que el spider ya había reservado."""
        if url in self._reservadas:
            return True
        return self.reservar(url)

    def descartar(self, url):
        self._reservadas.discard(url)

    def confirmar(self, url):
        self._reservadas.discard(url)
        self._vistas.add(url)
        self.consumidas += 1

    def resumen(self):
        return f"{self.consumidas}/{self.limite} (reservadas: {len(self._reservadas)})"


_cupo_actual = None


def configurar_cupo(limite=None, consumidas=0, urls_conocidas=None):
    """Inicializa el cupo global de la corrida."""
    global _cupo_actual
    if limite is None:
        limite = os.getenv("LIMITE_NOTICIAS_DIARIO", LIMITE_POR_DEFECTO)
    _cupo_actual = CupoDiario(limite, consumidas, urls_conocidas)
    return _cupo_actual


def esta_configurado():
    return _cupo_actual is not None


def obtener_cupo():
    """Devuelve el cupo global; si nadie lo configuró usa el límite del entorno."""
    global _cupo_actual
    if _cupo_actual is None:
        _cupo_actual = CupoDiario(
            os.getenv("LIMITE_NOTICIAS_DIARIO", LIMITE_POR_DEFECTO)
        )
    return _cupo_actual


def contar_noticias_de_hoy(supabase):
    """Cuenta las noticias insertadas hoy (hora de México)."""
    respuesta = (
        supabase.table("noticias")
        .select("id", count="exact")
        .gte("created_at", inicio_del_dia().isoformat())
        .limit(1)
        .execute()
    )
    return respuesta.count or 0


def cargar_urls_conocidas(supabase):
    """Carga todas las URLs ya guardadas para no gastar cupo en repetidas."""
    urls = set()
    desde = 0
    while True:
        respuesta = (
            supabase.table("noticias")
            .select("url")
            .range(desde, desde + TAMANO_PAGINA - 1)
            .execute()
        )
        filas = respuesta.data or []
        urls.update(fila["url"] for fila in filas if fila.get("url"))
        if len(filas) < TAMANO_PAGINA:
            break
        desde += TAMANO_PAGINA
    return urls
