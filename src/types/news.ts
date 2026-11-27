export type NewsItem = {
  id: string;
  title: string;
  summary: string;
  source: string;
  url: string;
  category: string;
  publishedAt: string; // ISO date
  isFeatured?: boolean;
  image_url?: string | null;
  titulo_es?: string | null;
  resumen_es?: string | null;
  contenido_es?: string | null;
};

export type FeedGroup = {
  date: string; // YYYY-MM-DD
  items: NewsItem[];
};

export type InterestCategory = {
  id: string;
  label: string;
  selected: boolean; // visual only
};
