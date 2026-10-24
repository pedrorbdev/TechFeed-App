import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BottomTabInset, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useNoticia } from "@/hooks/use-noticia";
import { useNoticiasRelacionadas } from "@/hooks/use-noticias-relacionadas";

export default function NewsDetailScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();

  const { noticia: item, loading } = useNoticia(id);

  const category = item?.category || item?.categoria;
  const newsId = item?.id || item?.uuid || item?._id;
  const { relacionadas } = useNoticiasRelacionadas(newsId?.toString(), category, 3);

  if (loading) {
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
          Cargando...
        </Text>
      </View>
    );
  }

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

  const title = item.title || item.titulo || item.name || item.nombre || "Sin título";
  const summary =
    item.summary ||
    item.resumen ||
    item.description ||
    item.descripcion ||
    item.content ||
    item.contenido ||
    item.body ||
    item.texto ||
    "";
  const source = item.source || item.fuente || item.origin || item.site || "Fuente desconocida";
  const categoryFinal = item.category || item.categoria || item.tag || "General";
  const imageUrl = item.url || item.image_url || item.image || item.imagen || item.img;
  const publishedAt = item.published_at || item.publishedAt || item.created_at || item.date;
  const originalUrl = item.url || item.original_url || item.link || item.link_url || item.source_url;

  const publishedDate = publishedAt ? new Date(publishedAt) : new Date();
  const fullDate = publishedDate.toLocaleString();
  const wordCount =
    (summary +
      " Esta noticia forma parte del feed de TechFeed. Para conocer todos los detalles, actualizaciones y el contenido completo, puedes consultar la fuente original utilizando el botón a continuación.")
      .split(/\s+/)
      .filter(Boolean).length;
  const readingTime = Math.max(1, Math.ceil(wordCount / 200));

  const handleOpenOriginal = async () => {
    try {
      if (originalUrl) {
        await WebBrowser.openBrowserAsync(originalUrl);
      }
    } catch (error) {
      // Fallback could be implemented here if needed
    }
  };

  const related = relacionadas;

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

        {imageUrl ? (
          <Image source={{ uri: imageUrl }} style={styles.image} contentFit="cover" />
        ) : null}

        <View style={styles.header}>
          <Text style={[styles.category, { color: theme.textSecondary }]}>
            {categoryFinal}
          </Text>
          <Text style={[styles.title, { color: theme.text }]}>
            {title}
          </Text>
          <Text style={[styles.meta, { color: theme.textSecondary }]}>
            {source} • {publishedDate.toLocaleDateString()}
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
              {source}
            </Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={[styles.infoLabel, { color: theme.textSecondary }]}>
              Categoría
            </Text>
            <Text style={[styles.infoValue, { color: theme.text }]}>
              {categoryFinal}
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
          {summary ? (
            <Text style={[styles.summary, { color: theme.text }]}>
              {summary}
            </Text>
          ) : null}
          <Text style={[styles.additionalText, { color: theme.textSecondary }]}>
            Esta noticia forma parte del feed de TechFeed. Para conocer todos los
            detalles, actualizaciones y el contenido completo, puedes consultar la
            fuente original utilizando el botón a continuación.
          </Text>
          <Text style={[styles.additionalText, { color: theme.textSecondary }]}>
            Mantente al día con las últimas novedades en {String(categoryFinal).toLowerCase()}{" "}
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
              Más sobre {categoryFinal}
            </Text>
            {related.map((relatedItem) => {
              const relTitle =
                relatedItem.title ||
                relatedItem.titulo ||
                relatedItem.name ||
                relatedItem.nombre ||
                "Sin título";
              const relSource =
                relatedItem.source ||
                relatedItem.fuente ||
                relatedItem.origin ||
                "Fuente desconocida";
              const relImage =
                relatedItem.url ||
                relatedItem.image_url ||
                relatedItem.image ||
                relatedItem.imagen;
              const relDate =
                relatedItem.published_at ||
                relatedItem.publishedAt ||
                relatedItem.created_at;
              const relId = relatedItem.id || relatedItem.uuid || relatedItem._id;

              return (
                <Pressable
                  key={relId || relTitle}
                  onPress={() => relId && router.push(`/noticia/${relId}` as any)}
                  style={[styles.relatedCard, { backgroundColor: theme.backgroundElement }]}
                >
                  {relImage ? (
                    <Image
                      source={{ uri: relImage }}
                      style={styles.relatedImage}
                      contentFit="cover"
                    />
                  ) : null}
                  <View style={styles.relatedContent}>
                    <Text
                      style={[styles.relatedCardTitle, { color: theme.text }]}
                      numberOfLines={2}
                    >
                      {relTitle}
                    </Text>
                    <Text
                      style={[styles.relatedCardMeta, { color: theme.textSecondary }]}
                    >
                      {relSource}
                      {relDate ? ` • ${new Date(relDate).toLocaleDateString()}` : ""}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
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
