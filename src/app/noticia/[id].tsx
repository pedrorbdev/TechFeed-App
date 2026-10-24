import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BottomTabInset, Spacing } from "@/constants/theme";
import { getNewsById, getRelatedNews } from "@/data/mock-news";
import { useTheme } from "@/hooks/use-theme";

export default function NewsDetailScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();

  const item = getNewsById(id as string);
  const related = item ? getRelatedNews(item.id, item.category, 3) : [];

  if (!item) {
    return (
      <View
        style={[
          styles.container,
          styles.emptyContainer,
          {
            backgroundColor: theme.background,
            paddingTop: insets.top + Spacing.three,
            paddingBottom: insets.bottom + BottomTabInset + Spacing.three,
          },
        ]}
      >
        <Text style={[styles.emptyTitle, { color: theme.text }]}>
          Noticia no encontrada
        </Text>
        <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
          No se encontró la noticia con el ID solicitado.
        </Text>
        <Pressable
          style={[styles.backButton, { backgroundColor: theme.backgroundElement }]}
          onPress={() => router.back()}
        >
          <Text style={[styles.backButtonText, { color: theme.text }]}>
            Volver
          </Text>
        </Pressable>
      </View>
    );
  }

  const publishedDate = new Date(item.publishedAt);
  const fullDate = publishedDate.toLocaleString();
  const wordCount = (item.summary + " Esta noticia forma parte del feed de TechFeed. Para conocer todos los detalles, actualizaciones y el contenido completo, puedes consultar la fuente original utilizando el botón a continuación.").split(/\s+/).length;
  const readingTime = Math.max(1, Math.ceil(wordCount / 200));

  const handleOpenOriginal = async () => {
    try {
      await WebBrowser.openBrowserAsync(item.url);
    } catch (error) {
      // Fallback could be implemented here if needed
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView
        style={[styles.scrollView, { backgroundColor: theme.background }]}
        contentContainerStyle={[
          styles.content,
          {
            backgroundColor: theme.background,
            paddingTop: insets.top + Spacing.three,
            paddingBottom: insets.bottom + BottomTabInset + Spacing.four,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <Pressable onPress={() => router.back()} style={styles.backLink}>
          <Text style={[styles.backLinkText, { color: theme.textSecondary }]}>
            ← Volver
          </Text>
        </Pressable>

        <Image
          source={{ uri: item.url }}
          style={styles.image}
          contentFit="cover"
        />

        <View style={styles.header}>
          <Text style={[styles.category, { color: theme.textSecondary }]}>
            {item.category}
          </Text>
          <Text style={[styles.title, { color: theme.text }]}>
            {item.title}
          </Text>
          <Text style={[styles.meta, { color: theme.textSecondary }]}>
            {item.source} • {publishedDate.toLocaleDateString()}
          </Text>
        </View>

        <View style={[styles.infoCard, { backgroundColor: theme.backgroundElement }]}>
          <Text style={[styles.infoCardTitle, { color: theme.text }]}>
            Información
          </Text>
          <View style={styles.infoRow}>
            <Text style={[styles.infoLabel, { color: theme.textSecondary }]}>
              Fuente
            </Text>
            <Text style={[styles.infoValue, { color: theme.text }]}>
              {item.source}
            </Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={[styles.infoLabel, { color: theme.textSecondary }]}>
              Categoría
            </Text>
            <Text style={[styles.infoValue, { color: theme.text }]}>
              {item.category}
            </Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={[styles.infoLabel, { color: theme.textSecondary }]}>
              Publicado
            </Text>
            <Text style={[styles.infoValue, { color: theme.text }]}>
              {fullDate}
            </Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={[styles.infoLabel, { color: theme.textSecondary }]}>
              Tiempo de lectura
            </Text>
            <Text style={[styles.infoValue, { color: theme.text }]}>
              {readingTime} min
            </Text>
          </View>
        </View>

        <View style={styles.body}>
          <Text style={[styles.summary, { color: theme.text }]}>
            {item.summary}
          </Text>
          <Text style={[styles.additionalText, { color: theme.textSecondary }]}>
            Esta noticia forma parte del feed de TechFeed. Para conocer todos los
            detalles, actualizaciones y el contenido completo, puedes consultar la
            fuente original utilizando el botón a continuación.
          </Text>
          <Text style={[styles.additionalText, { color: theme.textSecondary }]}>
            Mantente al día con las últimas novedades en {item.category.toLowerCase()}{" "}
            y descubre más contenido relacionado con este tema directamente desde
            TechFeed.
          </Text>
        </View>

        <Pressable
          style={[styles.button, { backgroundColor: theme.text }]}
          onPress={handleOpenOriginal}
        >
          <Text style={[styles.buttonText, { color: theme.background }]}>
            Ver noticia original
          </Text>
        </Pressable>
        <Text style={[styles.buttonHint, { color: theme.textSecondary }]}>
          Se abrirá en el navegador interno
        </Text>

        {related.length > 0 && (
          <View style={styles.relatedSection}>
            <Text style={[styles.relatedTitle, { color: theme.text }]}>
              Más sobre {item.category}
            </Text>
            {related.map((relatedItem) => (
              <Pressable
                key={relatedItem.id}
                onPress={() => router.push(`/noticia/${relatedItem.id}` as any)}
                style={[styles.relatedCard, { backgroundColor: theme.backgroundElement }]}
              >
                <Image
                  source={{ uri: relatedItem.url }}
                  style={styles.relatedImage}
                  contentFit="cover"
                />
                <View style={styles.relatedContent}>
                  <Text
                    style={[styles.relatedCardTitle, { color: theme.text }]}
                    numberOfLines={2}
                  >
                    {relatedItem.title}
                  </Text>
                  <Text
                    style={[styles.relatedCardMeta, { color: theme.textSecondary }]}
                  >
                    {relatedItem.source} • {new Date(relatedItem.publishedAt).toLocaleDateString()}
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: Spacing.three,
    gap: Spacing.three,
  },
  emptyContainer: {
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: Spacing.four,
    gap: Spacing.three,
  },
  emptyTitle: {
    fontSize: 24,
    fontWeight: "bold",
    textAlign: "center",
  },
  emptyText: {
    fontSize: 16,
    textAlign: "center",
  },
  backButton: {
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
    borderRadius: Spacing.two,
    marginTop: Spacing.two,
  },
  backButtonText: {
    fontSize: 16,
    fontWeight: "500",
  },
  backLink: {
    marginBottom: Spacing.one,
  },
  backLinkText: {
    fontSize: 14,
  },
  image: {
    width: "100%",
    height: 250,
    borderRadius: Spacing.three,
  },
  header: {
    gap: Spacing.two,
  },
  category: {
    textTransform: "uppercase",
    fontSize: 12,
  },
  title: {
    fontSize: 24,
    fontWeight: "bold",
    lineHeight: 32,
  },
  meta: {
    fontSize: 12,
  },
  infoCard: {
    borderRadius: Spacing.three,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  infoCardTitle: {
    fontSize: 18,
    fontWeight: "600",
    marginBottom: Spacing.one,
  },
  infoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  infoLabel: {
    fontSize: 14,
  },
  infoValue: {
    fontSize: 14,
    fontWeight: "500",
  },
  body: {
    gap: Spacing.three,
  },
  summary: {
    fontSize: 18,
    fontWeight: "500",
    lineHeight: 26,
  },
  additionalText: {
    fontSize: 16,
    lineHeight: 24,
  },
  button: {
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.four,
    borderRadius: Spacing.two,
    alignItems: "center",
    marginTop: Spacing.two,
  },
  buttonText: {
    fontSize: 16,
    fontWeight: "600",
  },
  buttonHint: {
    fontSize: 12,
    textAlign: "center",
    marginTop: -Spacing.one,
  },
  relatedSection: {
    gap: Spacing.two,
    marginTop: Spacing.two,
  },
  relatedTitle: {
    fontSize: 20,
    fontWeight: "600",
  },
  relatedCard: {
    flexDirection: "row",
    borderRadius: Spacing.two,
    overflow: "hidden",
    gap: Spacing.two,
  },
  relatedImage: {
    width: 100,
    height: 100,
  },
  relatedContent: {
    flex: 1,
    padding: Spacing.two,
    gap: Spacing.one,
    justifyContent: "center",
  },
  relatedCardTitle: {
    fontSize: 14,
    fontWeight: "500",
    lineHeight: 20,
  },
  relatedCardMeta: {
    fontSize: 11,
  },
});
