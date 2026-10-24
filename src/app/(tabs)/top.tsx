import { Image } from "expo-image";
import { router } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BottomTabInset, Spacing } from "@/constants/theme";
import { getFeaturedNews } from "@/data/mock-news";
import { useNoticias } from "@/hooks/use-noticias";
import { useTheme } from "@/hooks/use-theme";

export default function TopScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const featured = getFeaturedNews();
  const { noticias, loading } = useNoticias();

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
        Noticias desde Supabase: {noticias.length} {loading ? "(cargando...)" : ""}
      </Text>*/}
      {featured.map((item) => (
        <Pressable
          key={item.id}
          onPress={() => router.push(`/noticia/${item.id}` as any)}
          style={[styles.card, { backgroundColor: theme.backgroundElement }]}
        >
          <Image
            source={{ uri: item.url }}
            style={styles.image}
            contentFit="cover"
          />
          <View style={styles.cardContent}>
            <Text style={[styles.category, { color: theme.textSecondary }]}>
              {item.category}
            </Text>
            <Text style={[styles.cardTitle, { color: theme.text }]}>
              {item.title}
            </Text>
            <Text style={[styles.summary, { color: theme.textSecondary }]}>
              {item.summary}
            </Text>
            <Text style={[styles.meta, { color: theme.textSecondary }]}>
              {item.source} • {new Date(item.publishedAt).toLocaleDateString()}
            </Text>
          </View>
        </Pressable>
      ))}
      {featured.length === 0 && (
        <Text style={[styles.empty, { color: theme.textSecondary }]}>
          No hay destacados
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
