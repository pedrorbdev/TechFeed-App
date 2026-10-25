type NewsImageFields = {
  image_url?: string | null;
  image?: string | null;
  imagen?: string | null;
  img?: string | null;
};

const IMAGE_FIELDS = ["image_url", "image", "imagen", "img"] as const;

const HTTP_URL = /^https?:\/\//i;

export function getNewsImageUri(item: NewsImageFields): string | undefined {
  for (const field of IMAGE_FIELDS) {
    const value = item[field]?.trim();

    if (value && HTTP_URL.test(value)) {
      return value;
    }
  }

  return undefined;
}
