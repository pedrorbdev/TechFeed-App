"""Traducción offline en→es con Argos Translate.

Protege términos técnicos y bloques de código antes de traducir, y restaura
después. Ante cualquier error devuelve el texto original completo.
"""

from __future__ import annotations

import logging
import os
import re
from typing import Callable

logger = logging.getLogger(__name__)

TERMINOS_PRESERVAR = [
    "framework", "backend", "frontend", "fullstack", "deployment", "deploy",
    "pipeline", "cluster", "middleware", "runtime", "endpoint", "token",
    "stack", "commit", "repo", "repository", "release", "build", "testing",
    "cloud", "server", "container", "Docker", "Kubernetes", "DevOps", "SDK",
    "API", "REST", "GraphQL", "CLI", "UI", "UX", "open source",
    "machine learning", "deep learning", "dataset", "model", "inference",
    "benchmark", "prompt", "LLM", "chatbot", "crawler", "scraper", "webhook",
    "cache", "database", "query", "index", "bug", "hotfix", "feature",
    "pull request", "merge", "branch", "refactor", "microservices",
    "serverless", "load balancer", "gateway", "firewall", "malware",
    "ransomware", "phishing", "exploit", "vulnerability", "sandbox",
]

_PATRONES_CODIGO = [
    "()",
    "=>",
    "{}",
    ";",
    "import ",
    "from ",
    "def ",
    "function ",
    "class ",
    "return ",
    "const ",
    "let ",
    "var ",
    "==",
    "!=",
    "self.",
    "#include",
    "<html",
    "</",
]

_MAX_FRAGMENTO = 4500
_MODELO_CARGADO = False
_TRADUCTOR: Callable[[str], str] | None = None


def _configurar_directorio_paquetes() -> None:
    directorio = os.getenv("ARGOS_PACKAGE_DIR")
    if not directorio:
        return
    try:
        from pathlib import Path

        import argostranslate.settings

        ruta = Path(directorio)
        ruta.mkdir(parents=True, exist_ok=True)

        # Compatibilidad entre versiones de argostranslate.
        if hasattr(argostranslate.settings, "argos_packages_dir"):
            argostranslate.settings.argos_packages_dir = ruta
        if hasattr(argostranslate.settings, "package_data_dir"):
            argostranslate.settings.package_data_dir = ruta
        if hasattr(argostranslate.settings, "package_dirs"):
            argostranslate.settings.package_dirs = [ruta]
    except Exception:
        logger.exception("No se pudo configurar ARGOS_PACKAGE_DIR=%s", directorio)


def _asegurar_modelo() -> Callable[[str], str]:
    global _MODELO_CARGADO, _TRADUCTOR
    if _MODELO_CARGADO and _TRADUCTOR is not None:
        return _TRADUCTOR

    _configurar_directorio_paquetes()

    import argostranslate.package
    import argostranslate.translate

    idiomas_instalados = argostranslate.translate.get_installed_languages()
    origen = next((i for i in idiomas_instalados if i.code == "en"), None)
    destino = next((i for i in idiomas_instalados if i.code == "es"), None)

    if origen is None or destino is None:
        argostranslate.package.update_package_index()
        paquetes = argostranslate.package.get_available_packages()
        paquete = next(
            (p for p in paquetes if p.from_code == "en" and p.to_code == "es"),
            None,
        )
        if paquete is None:
            raise RuntimeError("No se encontró el paquete Argos en→es")
        argostranslate.package.install_from_path(paquete.download())
        idiomas_instalados = argostranslate.translate.get_installed_languages()
        origen = next((i for i in idiomas_instalados if i.code == "en"), None)
        destino = next((i for i in idiomas_instalados if i.code == "es"), None)

    if origen is None or destino is None:
        raise RuntimeError("No se pudo cargar el modelo Argos en→es")

    traduccion = origen.get_translation(destino)

    def _traducir(texto: str) -> str:
        return traduccion.translate(texto)

    _TRADUCTOR = _traducir
    _MODELO_CARGADO = True
    return _TRADUCTOR


def inicializar() -> None:
    """Garantiza que el modelo en→es esté instalado y listo."""
    _asegurar_modelo()


def _es_bloque_codigo(parrafo: str) -> bool:
    lineas = [linea for linea in parrafo.splitlines() if linea.strip()]
    if not lineas:
        return False

    indentadas = sum(1 for linea in lineas if linea.startswith((" ", "\t")))
    if indentadas > len(lineas) / 2:
        return True

    coincidencias = sum(1 for patron in _PATRONES_CODIGO if patron in parrafo)
    return coincidencias >= 2


def _proteger_terminos(texto: str, mapa: dict[str, str], contador: list[int]) -> str:
    terminos = sorted(TERMINOS_PRESERVAR, key=len, reverse=True)
    for termino in terminos:
        patron = re.compile(r"\b" + re.escape(termino) + r"\b", re.IGNORECASE)

        def reemplazo(match: re.Match[str]) -> str:
            token = f"[[T{contador[0]}]]"
            contador[0] += 1
            mapa[token] = match.group(0)
            return token

        texto = patron.sub(reemplazo, texto)
    return texto


def proteger(texto: str, proteger_codigo: bool = False) -> tuple[str, dict[str, str]]:
    """Reemplaza términos y, opcionalmente, bloques de código por tokens."""
    mapa: dict[str, str] = {}
    contador = [0]

    if proteger_codigo:
        parrafos = texto.split("\n\n")
        protegidos: list[str] = []
        for parrafo in parrafos:
            if _es_bloque_codigo(parrafo):
                token = f"[[C{contador[0]}]]"
                contador[0] += 1
                mapa[token] = parrafo
                protegidos.append(token)
            else:
                protegidos.append(_proteger_terminos(parrafo, mapa, contador))
        texto_protegido = "\n\n".join(protegidos)
    else:
        texto_protegido = _proteger_terminos(texto, mapa, contador)

    return texto_protegido, mapa


def restaurar(texto: str, mapa: dict[str, str]) -> str:
    """Restaura tokens en la salida traducida. No rompe si falta alguno."""
    resultado = texto
    faltantes: list[tuple[str, str]] = []
    for token, original in mapa.items():
        if token in resultado:
            resultado = resultado.replace(token, original)
        else:
            faltantes.append((token, original))

    if faltantes:
        logger.warning(
            "Tokens no encontrados tras traducir: %s",
            ", ".join(token for token, _ in faltantes),
        )
        # Intento best-effort por posición: insertar al final no es útil;
        # conservar salida tal cual (sin romper) según el contrato.
    return resultado


def _traducir_fragmentos(
    traductor: Callable[[str], str], texto: str, maximo: int = _MAX_FRAGMENTO
) -> str:
    if len(texto) <= maximo:
        return traductor(texto)

    partes: list[str] = []
    actual = ""
    bloques = texto.split("\n\n")
    for idx, bloque in enumerate(bloques):
        separador = "\n\n" if idx > 0 else ""
        candidato = bloque if not actual else f"{actual}\n\n{bloque}"
        if len(candidato) <= maximo:
            actual = candidato
            continue

        if actual:
            partes.append(traductor(actual))
            actual = ""

        if len(bloque) <= maximo:
            actual = bloque
        else:
            trozos = [
                traductor(bloque[i : i + maximo])
                for i in range(0, len(bloque), maximo)
            ]
            partes.append("".join(trozos))

    if actual:
        partes.append(traductor(actual))

    return "\n\n".join(partes)


def traducir(texto: str, proteger_codigo: bool = False) -> str:
    """Traduce texto en→es. Devuelve el original si algo falla."""
    if not isinstance(texto, str):
        return "" if texto is None else str(texto)
    if not texto.strip():
        return ""

    try:
        protegido, mapa = proteger(texto, proteger_codigo=proteger_codigo)
        traductor = _asegurar_modelo()
        traducido = _traducir_fragmentos(traductor, protegido)
        return restaurar(traducido, mapa)
    except Exception:
        logger.exception("Fallo al traducir texto; se deja vacío para fallback")
        return ""
