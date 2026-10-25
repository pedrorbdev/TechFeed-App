import scrapy

class XatakaCiberSpider(scrapy.Spider):
    name = 'xataka_ciber'
    
    # Usamos start_urls nativo para forzar a Scrapy a arrancar sin complicaciones
    start_urls = [
        "https://www.xataka.com/categoria/ciberseguridad"
    ]

    def start_requests(self):
        for url in self.start_urls:
            yield scrapy.Request(
                url=url,
                callback=self.parse,
                meta={'playwright': True}
            )

    def parse(self, response):
        self.logger.info("=== ¡ÉXITO! PORTADA CARGADA CON PLAYWRIGHT ===")
        tarjetas = response.css('article')
        
        for tarjeta in tarjetas:
            titulo = tarjeta.css('h2 a::text, h3 a::text').get()
            url = tarjeta.css('h2 a::attr(href), h3 a::attr(href)').get()
            resumen = tarjeta.css('div.abstract p::text, p::text').get()
            image_url = tarjeta.css('picture source::attr(srcset), img::attr(data-src), img::attr(src)').get()
            
            if titulo and url:
                item = {
                    'titulo': titulo.strip(),
                    'url': response.urljoin(url),
                    'resumen': resumen.strip() if resumen else None,
                    'image_url': image_url.split(',')[0].strip().split(' ')[0] if image_url else None,
                    'fuente': 'Xataka',
                    'categoria': 'ciberseguridad',
                    'score': 100
                }
                
                yield scrapy.Request(
                    url=item['url'],
                    callback=self.parse_article,
                    cb_kwargs={'item': item},
                    meta={'playwright': True}
                )

    def parse_article(self, response, item):
        parrafos = response.css('div.blob-content p *::text, div.article-content p *::text').getall()
        texto_limpio = [p.strip() for p in parrafos if p.strip()]
        item['contenido'] = '\n\n'.join(texto_limpio)
        
        if not item['image_url']:
            item['image_url'] = response.css('meta[property="og:image"]::attr(content)').get()

        if item['image_url'] and item['image_url'].startswith('data:image'):
            item['image_url'] = None

        yield item