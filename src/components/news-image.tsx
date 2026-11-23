import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useState, type ReactElement } from "react";
import { StyleSheet, View, type ImageStyle, type StyleProp } from "react-native";

import { Spacing } from "@/constants/theme";
import { getNewsImageUri } from "@/utils/news-image";

type NewsImageVariant = "hero" | "detail" | "related";

type NewsImageProps = {
  uri?: string | null;
  variant: NewsImageVariant;
  style?: StyleProp<ImageStyle>;
  overlayColor?: string;
};

export function NewsImage({
  uri,
  variant,
  style,
  overlayColor,
}: NewsImageProps): ReactElement | null {
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const resolvedUri = getNewsImageUri({ image_url: uri });

  if (!resolvedUri || failedUri === resolvedUri) {
    return null;
  }

  if (!overlayColor) {
    return (
      <Image
        source={{ uri: resolvedUri }}
        style={[styles[variant], style]}
        contentFit="cover"
        onError={() => setFailedUri(resolvedUri)}
      />
    );
  }

  return (
    <View style={[styles[variant], style]}>
      <Image
        source={{ uri: resolvedUri }}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        onError={() => setFailedUri(resolvedUri)}
      />
      <LinearGradient
        colors={["transparent", overlayColor]}
        style={StyleSheet.absoluteFill}
      />
    </View>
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
