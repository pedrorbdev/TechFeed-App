import re

import scrapy

from techfeed_scraper.limite import obtener_cupo


class InfoqArquitecturaSpider(scrapy.Spider):
    name = "infoq_arquitectura"
    allowed_domains = ["www.infoq.com"]
    start_urls = ["https://www.infoq.com/architecture-design/news/"]

    custom_settings = {
        "USER_AGENT": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        "DEFAULT_REQUEST_HEADERS": {
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
        },
    }

    def __init__(self, categoria=None, interes=None, max_items=None, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._urls_vistas = set()
        self.max_items = int(max_items) if max_items not in (None, "") else None
        self._encolados = 0

    def _puede_encolar(self, url):
        """Reserva cupo local y global antes de encolar el ítem o su detalle."""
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
        # Decodificar entidades HTML y normalizar espacios
        texto = texto.replace("\xa0", " ").replace("&nbsp;", " ")
        # Colapsar espacios múltiples y saltos de línea
        texto = " ".join(texto.split())
        return texto.strip()

    def _texto_nodos(self, nodos):
        """Extrae y normaliza texto de una lista de nodos."""
        partes = []
        for nodo in nodos:
            # Obtener todo el texto del nodo
            texto = "".join(nodo.css("::text").getall())
            if texto:
                texto_norm = self._normalizar(texto)
                if texto_norm:
                    partes.append(texto_norm)
        return partes

    @staticmethod
    def _limpiar_imagen(valor):
        if not valor:
            return None
        valor = valor.strip()
        if not valor:
            return None
        if valor.startswith("data:image"):
            return None
        if "infoQ-logo-big" in valor:
            return None
        if valor.startswith("//"):
            valor = "https:" + valor
        return valor if valor.startswith("http") else None

    def _extraer_imagen_detalle(self, response):
        # Priorizar og:image, luego twitter:image
        og_image = response.css('meta[property="og:image"]::attr(content)').get()
        if og_image:
            imagen = self._limpiar_imagen(og_image)
            if imagen:
                return response.urljoin(imagen)

        twitter_image = response.css('meta[name="twitter:image"]::attr(content)').get()
        if twitter_image:
            imagen = self._limpiar_imagen(twitter_image)
            if imagen:
                return response.urljoin(imagen)

        # Fallback a otros meta tags
        image_meta = response.css('meta[property="og:image:secure_url"]::attr(content)').get()
        if image_meta:
            imagen = self._limpiar_imagen(image_meta)
            if imagen:
                return response.urljoin(imagen)

        return None

    def _extraer_contenido(self, response):
        """Extrae contenido de div.article__data p, excluyendo secciones del autor."""
        # Intentar primero con el selector específico
        parrafos = response.css("div.article__data p")
        
        if not parrafos:
            # Fallback
            parrafos = response.css("div.article p")
        
        partes = []
        for p in parrafos:
            # Excluir secciones del autor
            if p.css(".author-section-full") or p.xpath("ancestor::*[contains(@class, 'author')]"):
                continue
            # Verificar si es parte de la biografía del autor
            classes = p.attrib.get("class", "")
            if "author" in classes.lower():
                continue
            
            texto = "".join(p.css("::text").getall())
            if not texto:
                continue
            
            texto_norm = self._normalizar(texto)
            if not texto_norm:
                continue
            
            # Excluir párrafos que sean claramente biografía del autor
            if "About the Author" in texto_norm or texto_norm.lower().startswith("about the author"):
                continue
            
            partes.append(texto_norm)
        
        return "\n\n".join(partes)

    def parse(self, response):
        self.logger.info("Buscando noticias en: %s", response.url)
        items = response.css('ul[data-tax="news"] > li[data-path]')
        self.logger.info("Encontradas %d tarjetas de noticias", len(items))

        for item in items:
            # Extraer título
            titulo_elem = item.css("h3.card__title a")
            titulo = None
            if titulo_elem:
                titulo = titulo_elem.css("::text").get()
                if not titulo:
                    titulo = titulo_elem.attrib.get("title")
            
            if not titulo:
                continue
            
            titulo_norm = self._normalizar(titulo)
            if not titulo_norm:
                continue

            # Extraer URL
            href = None
            if titulo_elem:
                href = titulo_elem.attrib.get("href")
            
            if not href:
                continue
            
            url = response.urljoin(href)
            if not url.startswith("https://www.infoq.com/news/"):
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

            # Extraer resumen
            resumen = item.css("p.card__excerpt::text").get()
            if resumen:
                resumen_norm = self._normalizar(resumen)
            else:
                resumen_norm = ""

            spider_item = {
                "titulo": titulo_norm,
                "url": url,
                "resumen": resumen_norm,
                "image_url": None,
                "contenido": "",
                "fuente": "InfoQ",
                "categoria": "arquitectura",
                "score": 100,
            }

            yield scrapy.Request(
                url,
                callback=self.parse_detalle,
                errback=self.errback_detalle,
                cb_kwargs={"item": spider_item},
                meta={"handle_httpstatus_list": [403, 404, 410, 429, 500, 502, 503]},
            )

    def parse_detalle(self, response, item):
        if response.status >= 400:
            self.logger.warning("Detalle falló con status %d para %s", response.status, item["url"])
            item["contenido"] = ""
            # image_url ya es None, mantenerlo
            return item

        # Extraer imagen del detalle
        image_url = self._extraer_imagen_detalle(response)
        item["image_url"] = image_url

        # Extraer contenido
        contenido = self._extraer_contenido(response)
        item["contenido"] = contenido

        # Si el resumen está vacío, intentar obtenerlo de og:description
        if not item.get("resumen") or item["resumen"] == "":
            og_desc = response.css('meta[property="og:description"]::attr(content)').get()
            if og_desc:
                item["resumen"] = self._normalizar(og_desc)
            else:
                # Intentar twitter:description
                twitter_desc = response.css('meta[name="twitter:description"]::attr(content)').get()
                if twitter_desc:
                    item["resumen"] = self._normalizar(twitter_desc)
                else:
                    item["resumen"] = ""

        return item

    def errback_detalle(self, failure):
        self.logger.warning("Error al acceder al detalle: %s", failure.request.url)
        item = failure.request.cb_kwargs.get("item")
        if item is not None:
            item["contenido"] = ""
            # Mantener image_url como está (None)
            if "image_url" not in item or item["image_url"] is None:
                item["image_url"] = None
            return item
        return None
