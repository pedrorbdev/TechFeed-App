export const DIAS_CHIP = 7;

export type DiaChip = {
  key: string;
  label: string;
  date: Date;
};

const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"] as const;

export function claveDia(date: Date): string {
  const year = String(date.getFullYear()).padStart(4, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

export function obtenerFechaNoticia(noticia: unknown): Date | null {
  if (typeof noticia !== "object" || noticia === null) return null;

  const record = noticia as Record<string, unknown>;
  const values = [
    record.published_at,
    record.publishedAt,
    record.created_at,
    record.createdAt,
  ];

  for (const value of values) {
    if (value instanceof Date) {
      if (!Number.isNaN(value.getTime())) return new Date(value.getTime());
      continue;
    }

    if (typeof value !== "string" && typeof value !== "number") continue;

    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return date;
  }

  return null;
}

export function construirChipsDias(now = new Date()): DiaChip[] {
  return Array.from({ length: DIAS_CHIP }, (_, offset) => {
    const date = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - offset,
    );
    const label =
      offset === 0
        ? "Hoy"
        : offset === 1
          ? "Ayer"
          : `${DIAS[date.getDay()]} ${date.getDate()}`;

    return { key: claveDia(date), label, date };
  });
}

export function filtrarNoticiasPorDia(noticias: unknown[], dia: string): any[] {
  const matches: { noticia: any; index: number; date: Date }[] = [];

  noticias.forEach((noticia, index) => {
    const date = obtenerFechaNoticia(noticia);
    if (date && claveDia(date) === dia) {
      matches.push({ noticia, index, date });
    }
  });

  matches.sort(
    (a, b) => b.date.getTime() - a.date.getTime() || a.index - b.index,
  );

  return matches.map(({ noticia }) => noticia);
}
