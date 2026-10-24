import { Image } from "expo-image";
import { router } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BottomTabInset, Spacing } from "@/constants/theme";
import { useNoticias } from "@/hooks/use-noticias";
import { useTheme } from "@/hooks/use-theme";

export default function TopScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { noticias, loading } = useNoticias();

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
      {/*<Text style={[styles.subtitle, { color: theme.textSecondary }]}>
        Noticias desde Supabase: {noticias.length}{" "}
        {loading ? "(cargando...)" : ""}
      </Text>*/}
      {itemsToShow.map((item: any) => {
        const title =
          item.title || item.titulo || item.name || item.nombre || "Sin título";
        const summary =
          item.summary ||
          item.resumen ||
          item.description ||
          item.descripcion ||
          "";
        const source =
          item.source || item.fuente || item.origin || item.site || "";
        const category = item.category || item.categoria || item.tag || "";
        const imageUrl =
          item.url || item.image_url || item.image || item.imagen || item.img;
        const publishedAt =
          item.published_at || item.publishedAt || item.created_at;
        const itemId = item.id || item.uuid || item._id;

        return (
          <Pressable
            key={itemId?.toString?.() || title}
            onPress={() => itemId && router.push(`/noticia/${itemId}` as any)}
            style={[styles.card, { backgroundColor: theme.backgroundElement }]}
          >
            {imageUrl ? (
              <Image
                source={{ uri: imageUrl }}
                style={styles.image}
                contentFit="cover"
              />
            ) : null}
            <View style={styles.cardContent}>
              {category ? (
                <Text style={[styles.category, { color: theme.textSecondary }]}>
                  {category}
                </Text>
              ) : null}
              <Text style={[styles.cardTitle, { color: theme.text }]}>
                {title}
              </Text>
              {/*{summary ? (
                <Text style={[styles.summary, { color: theme.textSecondary }]}>
                  {summary}
                </Text>
              ) : null}*/}
              <Text style={[styles.meta, { color: theme.textSecondary }]}>
                {source}
                {publishedAt
                  ? ` • ${new Date(publishedAt).toLocaleDateString()}`
                  : ""}
              </Text>
            </View>
          </Pressable>
        );
      })}
      {itemsToShow.length === 0 && (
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
  image: {
    width: "100%",
    height: 200,
  },
  cardContent: {
    padding: Spacing.three,
    gap: Spacing.two,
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
