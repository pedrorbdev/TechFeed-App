import re

import scrapy

# Prefijo de los placeholders de lazy-loading (SVGs en base64).
PLACEHOLDER_PREFIX = "data:image/"


class TheHackerNewsSpider(scrapy.Spider):
    name = "thehackernews"
    allowed_domains = ["thehackernews.com"]
    start_urls = ["https://thehackernews.com/"]

    @staticmethod
    def _limpiar_imagen(valor):
        """Devuelve la URL de imagen o None si es un placeholder/valor inválido."""
        if not valor:
            return None

        valor = valor.strip()
        if not valor or valor.startswith(PLACEHOLDER_PREFIX):
            return None

        return valor

    def _extraer_imagen_listado(self, post):
        """Extrae la imagen del listado, priorizando data-src sobre src."""
        candidatos = [
            post.css(".home-img img::attr(data-src)").get(),
            post.css("img::attr(data-src)").get(),
            post.css(".home-img img::attr(src)").get(),
            post.css("img::attr(src)").get(),
        ]

        style = post.css(".img-ratio::attr(style)").get()
        if style and "background-image" in style:
            match = re.search(r"url\(['\"]?([^'\"\)]+)['\"]?\)", style)
            if match:
                candidatos.append(match.group(1))

        for candidato in candidatos:
            imagen = self._limpiar_imagen(candidato)
            if imagen:
                return imagen

        return None

    def parse(self, response):
        posts = response.css(".body-post")
        if not posts:
            posts = response.css(".blog-post")
        if not posts:
            posts = response.css("article")

        for post in posts:
            titulo = post.css(".home-title::text").get()
            if not titulo:
                titulo = post.css("h2 a::text").get()
            if not titulo:
                titulo = post.css(".story-title a::text").get()
            if not titulo:
                titulo = post.css("a[rel='bookmark']::text").get()
            if not titulo:
                titulo = post.css("a::attr(title)").get()

            url = post.css(".home-title a::attr(href)").get()
            if not url:
                url = post.css("h2 a::attr(href)").get()
            if not url:
                url = post.css(".story-title a::attr(href)").get()
            if not url:
                url = post.css("a[rel='bookmark']::attr(href)").get()
            if not url:
                url = post.css("a::attr(href)").get()

            if not titulo or not url:
                continue

            full_url = response.urljoin(url)

            resumen = post.css(".home-desc::text").get()
            if not resumen:
                resumen = post.css(".post-body::text").get()
            if not resumen:
                resumen = post.css("p::text").get()
            if not resumen:
                resumen = ""

            image_url = self._extraer_imagen_listado(post)

            item = {
                "titulo": titulo.strip() if titulo else "",
                "url": full_url.strip() if full_url else "",
                "resumen": resumen.strip() if resumen else "",
                "image_url": response.urljoin(image_url) if image_url else None,
                "fuente": "The Hacker News",
                "categoria": "ciberseguridad",
                "score": 100,
            }

            # Si el listado no dio una imagen válida, se entra al detalle
            # para usar el meta Open Graph (nunca es un placeholder).
            if item["image_url"]:
                yield item
                continue

            yield scrapy.Request(
                full_url,
                callback=self.parse_detalle,
                errback=self.errback_detalle,
                cb_kwargs={"item": item},
            )

    def parse_detalle(self, response, item):
        og_image = response.css('meta[property="og:image"]::attr(content)').get()
        imagen = self._limpiar_imagen(og_image)
        item["image_url"] = response.urljoin(imagen) if imagen else None
        yield item

    def errback_detalle(self, failure):
        item = failure.request.cb_kwargs.get("item")
        if item is not None:
            item["image_url"] = None
            yield item
