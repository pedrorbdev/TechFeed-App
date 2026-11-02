import scrapy

from techfeed_scraper.limite import obtener_cupo


class DevToSpider(scrapy.Spider):
    name = "devto"
    allowed_domains = ["dev.to"]

    custom_settings = {
        "USER_AGENT": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        "DEFAULT_REQUEST_HEADERS": {
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
        },
    }

    def __init__(
        self, tag="softwareengineering", interes=None, max_items=None, *args, **kwargs
    ):
        super().__init__(*args, **kwargs)
        self.tag = tag.strip().strip("/").lower()
        self.interes = (interes or self.tag).strip().lower()
        self.start_urls = [f"https://dev.to/t/{self.tag}"]
        self._urls_vistas = set()
        self.max_items = int(max_items) if max_items not in (None, "") else None
        self._encolados = 0

    def _puede_encolar(self, url):
        """Reserva cupo local y global antes de descargar el detalle."""
        if self.max_items is not None and self._encolados >= self.max_items:
            return False
        if not obtener_cupo().reservar(url):
            return False
        self._encolados += 1
        return True

    def _sin_cupo(self):
        if self.max_items is not None and self._encolados >= self.max_items:
            return True
        return obtener_cupo().restantes <= 0

    @staticmethod
    def _normalizar(texto):
        if not texto:
            return ""
        texto = texto.replace("\xa0", " ").replace("&nbsp;", " ")
        return " ".join(texto.split()).strip()

    def _texto_bloque(self, nodo):
        """Une el texto de todos los nodos de texto y lo normaliza."""
        return self._normalizar("".join(nodo.css("::text").getall()))

    def _texto_lista(self, nodo):
        elementos = [self._texto_bloque(li) for li in nodo.css("li")]
        return "\n".join(elemento for elemento in elementos if elemento)

    def _texto_codigo(self, nodo):
        pre = nodo.css("pre")
        if not pre:
            return ""
        texto = "".join(pre.css("::text").getall())
        lineas = [linea.rstrip() for linea in texto.splitlines()]
        return "\n".join(lineas)

    def _texto_blockquote(self, nodo):
        parrafos = [self._texto_bloque(p) for p in nodo.css("p")]
        return "\n\n".join(parrafo for parrafo in parrafos if parrafo)

    @staticmethod
    def _limpiar_imagen(valor):
        if not valor:
            return None
        valor = valor.strip()
        if not valor:
            return None
        if valor.startswith("data:image"):
            return None
        if valor.startswith("//"):
            valor = "https:" + valor
        return valor if valor.startswith("https://") else None

    def _extraer_imagen_detalle(self, response):
        candidatos = [
            "a.crayons-article__cover img::attr(src)",
            'meta[property="og:image"]::attr(content)',
            'meta[name="twitter:image"]::attr(content)',
            'meta[property="og:image:secure_url"]::attr(content)',
        ]
        for selector in candidatos:
            imagen = self._limpiar_imagen(response.css(selector).get())
            if imagen:
                return response.urljoin(imagen)
        return None

    def _extraer_contenido(self, response):
        """Extrae el cuerpo editorial de #article-body en orden de documento."""
        raiz = response.css("#article-body")
        if not raiz:
            raiz = response.css("div.crayons-article__body")
        if not raiz:
            return ""

        nodos = raiz.xpath(
            ".//p[not(ancestor::blockquote)]"
            "[not(ancestor::table)]"
            "[not(ancestor::div[contains(concat(' ', normalize-space(@class), ' '), ' highlight ')])]"
            " | .//h2"
            " | .//h3"
            " | .//h4"
            " | .//ul[not(ancestor::table)]"
            " | .//ol[not(ancestor::table)]"
            " | .//blockquote"
            " | .//div[contains(concat(' ', normalize-space(@class), ' '), ' highlight ')]"
        )

        bloques = []
        for nodo in nodos:
            etiqueta = nodo.root.tag
            clases = nodo.attrib.get("class", "").split()

            if etiqueta == "div" and "highlight" in clases:
                bloque = self._texto_codigo(nodo)
            elif etiqueta in ("ul", "ol"):
                bloque = self._texto_lista(nodo)
            elif etiqueta == "blockquote":
                bloque = self._texto_blockquote(nodo)
            else:
                bloque = self._texto_bloque(nodo)

            if bloque:
                bloques.append(bloque)

        return "\n\n".join(bloques)

    def parse_detalle(self, response, item):
        if response.status >= 400:
            self.logger.warning(
                "Detalle falló con status %d para %s", response.status, item["url"]
            )
            item["contenido"] = ""
            item["image_url"] = None
            return item

        item["image_url"] = self._extraer_imagen_detalle(response)
        item["contenido"] = self._extraer_contenido(response)

        if not item.get("resumen"):
            for selector in (
                'meta[property="og:description"]::attr(content)',
                'meta[name="twitter:description"]::attr(content)',
            ):
                descripcion = self._normalizar(response.css(selector).get())
                if descripcion:
                    item["resumen"] = descripcion
                    break
            else:
                item["resumen"] = ""

        return item

    def errback_detalle(self, failure):
        self.logger.warning(
            "Error al acceder al detalle: %s (%s)",
            failure.request.url,
            failure.value,
        )
        item = failure.request.cb_kwargs.get("item")
        if item is not None:
            item["contenido"] = ""
            item["image_url"] = None
            return item
        return None

    def parse(self, response):
        self.logger.info("Buscando noticias en: %s", response.url)
        tarjetas = response.css("div.crayons-story, article.crayons-story")
        self.logger.info("Encontradas %d tarjetas de noticias", len(tarjetas))

        for tarjeta in tarjetas:
            enlace = tarjeta.css("h2.crayons-story__title a")
            titulo = (
                self._normalizar("".join(enlace.css("::text").getall()))
                if enlace
                else ""
            )
            href = enlace.attrib.get("href") if enlace else None

            if not titulo or not href:
                oculto = tarjeta.css("a.crayons-story__hidden-navigation-link")
                if oculto:
                    titulo = titulo or self._normalizar(
                        "".join(oculto.css("::text").getall())
                    )
                    href = href or oculto.attrib.get("href")

            if not titulo or not href:
                continue

            url = response.urljoin(href)
            if not url.startswith("https://dev.to/"):
                continue
            if url in self._urls_vistas:
                continue

            if not self._puede_encolar(url):
                if self._sin_cupo():
                    self.logger.info(
                        "Cupo diario alcanzado (%s); se detiene el crawl.",
                        obtener_cupo().resumen(),
                    )
                    break
                continue

            self._urls_vistas.add(url)

            item = {
                "titulo": titulo,
                "url": url,
                "resumen": "",
                "image_url": None,
                "contenido": "",
                "fuente": "Dev.to",
                "categoria": self.interes,
                "score": 100,
            }

            yield scrapy.Request(
                url,
                callback=self.parse_detalle,
                errback=self.errback_detalle,
                cb_kwargs={"item": item},
                meta={"handle_httpstatus_list": [403, 404, 410, 429, 500, 502, 503]},
            )
