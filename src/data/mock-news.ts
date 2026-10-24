import { FeedGroup, NewsItem } from '@/types/news';

const now = new Date();

function daysAgo(days: number): string {
  const d = new Date(now);
  d.setDate(d.getDate() - days);
  d.setHours(12, 0, 0, 0);
  return d.toISOString();
}

function dateKey(iso: string): string {
  return iso.split('T')[0];
}

export const mockNews: NewsItem[] = [
  {
    id: '1',
    title: 'NVIDIA anuncia nuevos GPUs para IA',
    summary: 'La nueva serie promete mayor rendimiento con menor consumo energético.',
    source: 'TechCrunch',
    url: 'https://images.unsplash.com/photo-1518770660439-4636190af475?q=80&w=2070&auto=format&fit=crop',
    category: 'Hardware',
    publishedAt: daysAgo(0),
    isFeatured: true,
  },
  {
    id: '2',
    title: 'OpenAI lanza nuevo modelo con capacidades multimodales',
    summary: 'El modelo mejora la comprensión de texto, imagen y audio.',
    source: 'The Verge',
    url: 'https://images.unsplash.com/photo-1677442136019-21780ecad995?q=80&w=1974&auto=format&fit=crop',
    category: 'IA',
    publishedAt: daysAgo(0),
    isFeatured: true,
  },
  {
    id: '3',
    title: 'Microsoft anuncia mejoras en Azure AI',
    summary: 'Nuevas herramientas para desarrolladores de IA.',
    source: 'Wired',
    url: 'https://images.unsplash.com/photo-1451187580459-43490279c0fa?q=80&w=2072&auto=format&fit=crop',
    category: 'IA',
    publishedAt: daysAgo(1),
  },
  {
    id: '4',
    title: 'Nuevo juego AAA revoluciona los gráficos',
    summary: 'Utiliza técnicas de trazado de rayos avanzadas.',
    source: 'IGN',
    url: 'https://images.unsplash.com/photo-1493711662062-fa541adb3fc8?q=80&w=2070&auto=format&fit=crop',
    category: 'Videojuegos',
    publishedAt: daysAgo(1),
  },
  {
    id: '5',
    title: 'Vulnerabilidad crítica descubierta en popular framework',
    summary: 'Se recomienda actualizar inmediatamente.',
    source: 'BleepingComputer',
    url: 'https://images.unsplash.com/photo-1550751827-4bd374c3f58b?q=80&w=2070&auto=format&fit=crop',
    category: 'Ciberseguridad',
    publishedAt: daysAgo(2),
  },
  {
    id: '6',
    title: 'TypeScript 6.0 llega con mejoras significativas',
    summary: 'Nuevas características para mejorar la experiencia de desarrollo.',
    source: 'Dev.to',
    url: 'https://images.unsplash.com/photo-1461749280684-dccba630e2f6?q=80&w=2069&auto=format&fit=crop',
    category: 'Programación',
    publishedAt: daysAgo(2),
  },
  {
    id: '7',
    title: 'AMD presenta nueva arquitectura de CPU',
    summary: 'Mayor rendimiento por núcleo y eficiencia energética mejorada.',
    source: 'AnandTech',
    url: 'https://images.unsplash.com/photo-1591799264318-7e6ef8ddb7ea?q=80&w=1974&auto=format&fit=crop',
    category: 'Hardware',
    publishedAt: daysAgo(3),
  },
  {
    id: '8',
    title: 'ChatGPT alcanza nuevo hito de usuarios',
    summary: 'La plataforma sigue creciendo exponencialmente.',
    source: 'TechCrunch',
    url: 'https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?q=80&w=2070&auto=format&fit=crop',
    category: 'IA',
    publishedAt: daysAgo(4),
  },
  {
    id: '9',
    title: 'Revelado nuevo título indie que promete revolucionar el género',
    summary: 'Sorprende con mecánicas únicas y arte distintivo.',
    source: 'PC Gamer',
    url: 'https://images.unsplash.com/photo-1550745165-9bc0b252726f?q=80&w=2070&auto=format&fit=crop',
    category: 'Videojuegos',
    publishedAt: daysAgo(5),
  },
  {
    id: '10',
    title: 'GitHub Copilot introduce nuevas funcionalidades',
    summary: 'Mejoras en autocompletado y generación de código.',
    source: 'GitHub Blog',
    url: 'https://images.unsplash.com/photo-1517694712202-14dd9538aa97?q=80&w=2070&auto=format&fit=crop',
    category: 'Programación',
    publishedAt: daysAgo(6),
  },
];

export function getFeaturedNews(): NewsItem[] {
  return mockNews.filter((item) => item.isFeatured);
}

export function getFeedGroups(): FeedGroup[] {
  const groups: Record<string, NewsItem[]> = {};

  for (const item of mockNews) {
    const key = dateKey(item.publishedAt);
    if (!groups[key]) {
      groups[key] = [];
    }
    groups[key].push(item);
  }

  const sortedDates = Object.keys(groups).sort((a, b) => (a < b ? 1 : -1));
  return sortedDates.map((date) => ({
    date,
    items: groups[date].sort((a, b) => (a.publishedAt < b.publishedAt ? 1 : -1)),
  }));
}

export function getNewsById(id: string): NewsItem | undefined {
  return mockNews.find((n) => n.id === id);
}

export function getRelatedNews(
  currentId: string,
  category: string,
  limit: number = 3
): NewsItem[] {
  return mockNews
    .filter((n) => n.id !== currentId && n.category === category)
    .slice(0, limit);
}
