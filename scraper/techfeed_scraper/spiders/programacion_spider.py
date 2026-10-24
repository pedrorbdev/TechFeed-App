import scrapy


class HackerNewsSpider(scrapy.Spider):
    name = "hacker_news"
    allowed_domains = ["news.ycombinator.com"]
    start_urls = ["https://news.ycombinator.com/"]

    def parse(self, response):
        for row in response.css("tr.athing")[:10]:
            titulo = row.css("span.titleline > a::text").get()
            url = row.css("span.titleline > a::attr(href)").get()

            if not titulo or not url:
                continue

            full_url = response.urljoin(url)

            yield {
                "titulo": titulo.strip(),
                "url": full_url.strip(),
                "resumen": "Noticia destacada desde Hacker News.",
                "fuente": "Hacker News",
                "categoria": "programacion",
                "score": 100,
            }
