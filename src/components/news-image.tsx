import { Image } from "expo-image";
import { useState, type ReactElement } from "react";
import { StyleSheet, type ImageStyle, type StyleProp } from "react-native";

import { Spacing } from "@/constants/theme";
import { getNewsImageUri } from "@/utils/news-image";

type NewsImageVariant = "hero" | "detail" | "related";

type NewsImageProps = {
  uri?: string | null;
  variant: NewsImageVariant;
  style?: StyleProp<ImageStyle>;
};

export function NewsImage({
  uri,
  variant,
  style,
}: NewsImageProps): ReactElement | null {
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const resolvedUri = getNewsImageUri({ image_url: uri });

  if (!resolvedUri || failedUri === resolvedUri) {
    return null;
  }

  return (
    <Image
      source={{ uri: resolvedUri }}
      style={[styles[variant], style]}
      contentFit="cover"
      onError={() => setFailedUri(resolvedUri)}
    />
  );
}

const styles = StyleSheet.create({
  hero: {
    width: "100%",
    height: 200,
  },
  detail: {
    width: "100%",
    height: 250,
    borderRadius: Spacing.three,
  },
  related: {
    width: 100,
    height: 100,
  },
});
