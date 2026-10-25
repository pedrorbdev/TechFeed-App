import scrapy

PLACEHOLDER_PREFIX = "data:image/"

BOILERPLATE_PREFIX = (
    "En Xataka |",
    "Portada |",
    "Imagen |",
    "Vía |",
    "Más información |",
    "Fuente |",
    "Te puede interesar |",
)

CONTENEDORES_CONTENIDO = (
    "div.article-content",
    "div.blob-content",
    "div.js-post-images-container",
    "div.base-article",
    "article",
)

FRAGMENTOS_CONTENIDO = "p, h2, h3, h4, li, blockquote"


class XatakaCiberSpider(scrapy.Spider):
    name = 'xataka_ciber'
    allowed_domains = ["www.xataka.com"]
    start_urls = ["https://www.xataka.com/tag/ciberseguridad"]

    custom_settings = {
        "USER_AGENT": (
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
            "AppleWebKit/537.36 (KHTML, like Gecko) "
            "Chrome/131.0.0.0 Safari/537.36"
        ),
        "DEFAULT_REQUEST_HEADERS": {
            "Accept": (
                "text/html,application/xhtml+xml,application/xml;q=0.9,"
                "image/avif,image/webp,*/*;q=0.8"
            ),
            "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
        },
    }

    @staticmethod
    def _limpiar_imagen(valor):
        """Devuelve la URL de imagen o None si es un placeholder/valor inválido."""
        if not valor:
            return None

        valor = valor.strip()
        if not valor or valor.startswith(PLACEHOLDER_PREFIX):
            return None

        return valor

    @staticmethod
    def _normalizar(texto):
        """Colapsa espacios, tabs y saltos de línea."""
        if not texto:
            return ""

        return " ".join(texto.split())

    @classmethod
    def _texto_nodos(cls, nodos):
        """Concatena el texto completo de cada nodo y lo normaliza."""
        textos = [
            nodo.xpath("string(.)").get()
            for nodo in nodos
        ]
        return cls._normalizar(" ".join(texto for texto in textos if texto))

    def _extraer_imagen_listado(self, tarjeta, response):
        """Extrae la imagen del listado probando data-src, src y srcset."""
        candidatos = [
            tarjeta.css("img::attr(data-src)").get(),
            tarjeta.css("img::attr(src)").get(),
            tarjeta.css("source::attr(srcset)").get(),
        ]

        for candidato in candidatos:
            if not candidato:
                continue

            if "," in candidato or " " in candidato:
                candidato = candidato.split(",")[0].split(" ")[0]

            imagen = self._limpiar_imagen(candidato)
            if imagen:
                return response.urljoin(imagen)

        return None

    def _extraer_imagen_detalle(self, response):
        """Extrae la imagen del detalle priorizando og:image sobre twitter:image."""
        candidatos = [
            response.css('meta[property="og:image"]::attr(content)').get(),
            response.css('meta[name="twitter:image"]::attr(content)').get(),
            response.css('meta[property="twitter:image"]::attr(content)').get(),
        ]

        for candidato in candidatos:
            imagen = self._limpiar_imagen(candidato)
            if imagen:
                return response.urljoin(imagen)

        return None

    def _extraer_contenido(self, response):
        """Extrae el cuerpo completo probando contenedores y bloques de texto."""
        contenedor = None

        for selector in CONTENEDORES_CONTENIDO:
            candidatos = response.css(selector)
            if not candidatos:
                continue

            mejor = max(candidatos, key=lambda c: len(c.css(FRAGMENTOS_CONTENIDO)))
            if mejor.css(FRAGMENTOS_CONTENIDO):
                contenedor = mejor
                break

        if contenedor is None:
            return ""

        textos = []
        vistos = set()

        for nodo in contenedor.css(FRAGMENTOS_CONTENIDO):
            texto = self._normalizar(nodo.xpath("string(.)").get())
            if not texto or texto.startswith(BOILERPLATE_PREFIX):
                continue
            if texto in vistos:
                continue

            vistos.add(texto)
            textos.append(texto)

        return "\n\n".join(textos)

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._urls_vistas = set()

    def parse(self, response):
        tarjetas = response.css("article")
        self.logger.info(
            "Xataka: %d artículos encontrados en el listado", len(tarjetas)
        )

        for tarjeta in tarjetas:
            enlace = tarjeta.css("h2.abstract-title a")
            if not enlace:
                enlace = tarjeta.css("h3 a")
            if not enlace:
                enlace = tarjeta.css("h2 a")
            if not enlace:
                continue

            enlace = enlace[0]
            titulo = self._normalizar(enlace.xpath("string(.)").get())
            href = enlace.attrib.get("href")

            if not titulo or not href:
                continue

            full_url = response.urljoin(href).strip()
            if not full_url.startswith("https://www.xataka.com/"):
                continue
            if full_url in self._urls_vistas:
                continue
            self._urls_vistas.add(full_url)

            resumen = self._texto_nodos(tarjeta.css("div.abstract-excerpt p"))
            if not resumen:
                resumen = self._texto_nodos(tarjeta.css("div.poster-summary p"))
            if not resumen:
                resumen = self._texto_nodos(tarjeta.css("div.abstract p"))

            image_url = self._extraer_imagen_listado(tarjeta, response)

            item = {
                "titulo": titulo,
                "url": full_url,
                "resumen": resumen,
                "image_url": image_url,
                "contenido": "",
                "fuente": "Xataka",
                "categoria": "ciberseguridad",
                "score": 100,
            }

            yield scrapy.Request(
                full_url,
                callback=self.parse_detalle,
                errback=self.errback_detalle,
                cb_kwargs={"item": item},
                meta={
                    "handle_httpstatus_list": [403, 404, 410, 429, 500, 502, 503],
                },
            )

    def parse_detalle(self, response, item):
        if response.status >= 400:
            self.logger.warning(
                "Xataka: error HTTP %s en el detalle %s; se conserva el ítem sin contenido",
                response.status,
                response.url,
            )
            item["contenido"] = ""
            yield item
            return

        imagen_detalle = self._extraer_imagen_detalle(response)
        if imagen_detalle:
            item["image_url"] = imagen_detalle

        bloques = response.css(
            ".article-content .blob > p, "
            ".article-content .blob > h2, "
            ".article-content .blob > h3, "
            ".article-content .blob > blockquote, "
            ".article-content .blob > ul li, "
            ".article-content .blob > ol li"
        )
        textos = []
        for bloque in bloques:
            texto = self._normalizar(bloque.xpath("string(.)").get())
            if not texto or texto.startswith(BOILERPLATE_PREFIX):
                continue
            textos.append(texto)

        contenido = "\n\n".join(textos)
        item["contenido"] = contenido or self._extraer_contenido(response)
        yield item

    def errback_detalle(self, failure):
        self.logger.warning(
            "Xataka: fallo al visitar el detalle %s: %s",
            failure.request.url,
            failure.getErrorMessage(),
        )

        item = failure.request.cb_kwargs.get("item")
        if item is None:
            return

        item["contenido"] = ""
        yield item