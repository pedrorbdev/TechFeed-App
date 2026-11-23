import { router } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { LoadingIndicator } from "@/components/loading-indicator";
import { NewsImage } from "@/components/news-image";
import { BottomTabInset, Spacing } from "@/constants/theme";
import { useNoticias } from "@/hooks/use-noticias";
import { useTheme } from "@/hooks/use-theme";
import { getNewsImageUri } from "@/utils/news-image";

export default function TopScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { noticias, isLoading, error } = useNoticias();

  const featured = noticias.filter(
    (item: any) => item.isFeatured || item.destacado || item.featured,
  );
  const itemsToShow = featured.length > 0 ? featured : noticias.slice(0, 3);

  return (
    <ScrollView
      style={[styles.scrollView, { backgroundColor: theme.background }]}
      contentContainerStyle={[
        styles.content,
        {
          backgroundColor: theme.background,
          paddingTop: insets.top + Spacing.three,
          paddingBottom: insets.bottom + BottomTabInset + Spacing.three,
        },
      ]}
      showsVerticalScrollIndicator={false}
    >
      <Text style={[styles.title, { color: theme.text }]}>Inicio</Text>
      {isLoading ? (
        <LoadingIndicator />
      ) : error !== null ? (
        <Text style={[styles.empty, { color: theme.textSecondary }]}>
          No se pudieron cargar las noticias
        </Text>
      ) : (
        itemsToShow.map((item: any) => {
          const title =
            item.title ||
            item.titulo ||
            item.name ||
            item.nombre ||
            "Sin título";
          const summary =
            item.summary ||
            item.resumen ||
            item.description ||
            item.descripcion ||
            "";
          const source =
            item.source || item.fuente || item.origin || item.site || "";
          const category = item.category || item.categoria || item.tag || "";
          const publishedAt =
            item.published_at || item.publishedAt || item.created_at;
          const itemId = item.id || item.uuid || item._id;
          const imageUri = getNewsImageUri(item);

          return (
            <Pressable
              key={itemId?.toString?.() || title}
              onPress={() => itemId && router.push(`/noticia/${itemId}` as any)}
              style={[
                styles.card,
                imageUri ? styles.cardWithImage : null,
                { backgroundColor: theme.backgroundElement },
              ]}
            >
              <NewsImage
                uri={imageUri}
                variant="hero"
                style={imageUri ? styles.cardImage : undefined}
                overlayColor={imageUri ? theme.background : undefined}
              />
              <View
                style={[
                  styles.cardContent,
                  imageUri ? styles.cardContentOverlay : null,
                ]}
              >
                {category ? (
                  <Text
                    style={[styles.category, { color: theme.textSecondary }]}
                  >
                    {category}
                  </Text>
                ) : null}
                <Text style={[styles.cardTitle, { color: theme.text }]}>
                  {title}
                </Text>

                <Text style={[styles.meta, { color: theme.textSecondary }]}>
                  {source}
                  {publishedAt
                    ? ` - ${new Date(publishedAt).toLocaleDateString()}`
                    : ""}
                </Text>
              </View>
            </Pressable>
          );
        })
      )}
      {!isLoading && error === null && itemsToShow.length === 0 && (
        <Text style={[styles.empty, { color: theme.textSecondary }]}>
          No hay noticias
        </Text>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollView: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: Spacing.three,
    gap: Spacing.three,
  },
  title: {
    fontSize: 24,
    fontWeight: "bold",
  },
  subtitle: {
    fontSize: 14,
  },
  card: {
    borderRadius: Spacing.three,
    overflow: "hidden",
  },
  cardWithImage: {
    height: 240,
  },
  cardImage: {
    width: "100%",
    height: "100%",
  },
  cardContent: {
    padding: Spacing.three,
    gap: Spacing.two,
  },
  cardContentOverlay: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
  },
  category: {
    textTransform: "uppercase",
    fontSize: 12,
  },
  cardTitle: {
    fontSize: 20,
    fontWeight: "600",
  },
  summary: {
    fontSize: 14,
  },
  meta: {
    fontSize: 12,
  },
  empty: {
    textAlign: "center",
  },
});
