import { router } from "expo-router";
import { useEffect, useMemo, useRef } from "react";
import { Pressable, SectionList, StyleSheet, Text } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BottomTabInset, Spacing } from "@/constants/theme";
import { useNoticias } from "@/hooks/use-noticias";
import { useTheme } from "@/hooks/use-theme";
import { marcarFeedVisto } from "@/services/avisos-noticias";
import { EPOCH } from "@/utils/notificaciones";

export default function FeedScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { noticias, loading, error } = useNoticias();
  const marcadoRef = useRef(false);

  useEffect(() => {
    console.log("NOTICIAS EN FEED:", JSON.stringify(noticias, null, 2));
  }, [noticias]);

  useEffect(() => {
    if (marcadoRef.current) return;
    if (loading) return;
    if (error) return;
    if (!Array.isArray(noticias) || noticias.length === 0) {
      // Si no hay filas, marcar con EPOCH para no bloquear indebidamente
      marcadoRef.current = true;
      marcarFeedVisto(EPOCH).catch(() => {});
      return;
    }
    let maxCreatedAt: string | null = null;
    for (let i = 0; i < noticias.length; i++) {
      const n: any = noticias[i];
      const ca = n?.created_at || n?.createdAt || null;
      if (typeof ca === "string") {
        if (!maxCreatedAt || ca > maxCreatedAt) {
          maxCreatedAt = ca;
        }
      }
    }
    if (!maxCreatedAt) {
      marcadoRef.current = true;
      marcarFeedVisto(EPOCH).catch(() => {});
      return;
    }
    marcadoRef.current = true;
    marcarFeedVisto(maxCreatedAt).catch(() => {});
  }, [loading, error, noticias]);

  const sections = useMemo(() => {
    const groups: Record<string, any[]> = {};

    for (const noticia of noticias) {
      if (!noticia || typeof noticia !== "object") {
        console.log("Noticia inválida:", noticia);
        continue;
      }
      const date =
        noticia.published_at || noticia.publishedAt
          ? new Date(
              noticia.published_at || noticia.publishedAt,
            ).toLocaleDateString()
          : "Sin fecha";

      if (!groups[date]) groups[date] = [];
      groups[date].push(noticia);
    }

    const sortedEntries = Object.entries(groups).sort(([dateA], [dateB]) => {
      const timeA = new Date(dateA).getTime();
      const timeB = new Date(dateB).getTime();
      if (isNaN(timeA) || isNaN(timeB)) return dateB.localeCompare(dateA);
      return timeB - timeA;
    });

    return sortedEntries.map(([title, data]) => ({ title, data }));
  }, [noticias]);

  return (
    <SectionList
      style={[styles.list, { backgroundColor: theme.background }]}
      contentContainerStyle={[
        styles.content,
        {
          backgroundColor: theme.background,
          paddingTop: insets.top + Spacing.three,
          paddingBottom: insets.bottom + BottomTabInset + Spacing.three,
        },
      ]}
      sections={sections}
      keyExtractor={(item, index) =>
        item?.id?.toString?.() || item?.uuid?.toString?.() || index.toString()
      }
      stickySectionHeadersEnabled={false}
      showsVerticalScrollIndicator={false}
      ListHeaderComponent={
        <Text style={[styles.title, { color: theme.text }]}>
          Noticias {loading ? "(cargando...)" : ""}
        </Text>
      }
      ListEmptyComponent={
        <Text style={[styles.empty, { color: theme.textSecondary }]}>
          {loading ? "Cargando noticias..." : "Sin noticias recientes"}
        </Text>
      }
      renderSectionHeader={({ section }) => (
        <Text style={[styles.date, { color: theme.textSecondary }]}>
          {section.title}
        </Text>
      )}
      renderItem={({ item, index }) => {
        if (!item || typeof item !== "object") {
          console.log("ITEM NO OBJETO EN FEED:", item);
          return (
            <Pressable
              style={[
                styles.item,
                { backgroundColor: theme.backgroundElement },
              ]}
            >
              <Text style={[styles.itemTitle, { color: theme.text }]}>
                {String(item)}
              </Text>
            </Pressable>
          );
        }

        const title =
          item.title ||
          item.titulo ||
          item.name ||
          item.nombre ||
          item.headline ||
          item.headline_es ||
          item.titular ||
          (item.id ? `Noticia ${item.id}` : `Sin título ${index + 1}`);

        const source =
          item.source || item.fuente || item.origin || item.site || null;
        const category =
          item.category || item.categoria || item.tag || item.tags || null;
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

        const metaParts = [source, category].filter(
          (v) => v && String(v).trim() !== "",
        );
        const meta =
          metaParts.length > 0 ? metaParts.map(String).join(" • ") : null;

        const newsId = item.id || item.uuid || item._id;

        return (
          <Pressable
            onPress={() => newsId && router.push(`/noticia/${newsId}` as any)}
            style={[styles.item, { backgroundColor: theme.backgroundElement }]}
          >
            <Text style={[styles.itemTitle, { color: theme.text }]}>
              {String(title)}
            </Text>
            {meta ? (
              <Text style={[styles.itemMeta, { color: theme.textSecondary }]}>
                {meta}
              </Text>
            ) : null}
            {/*{summary ? (
              <Text style={[styles.itemSummary, { color: theme.textSecondary }]}>
                {String(summary)}
              </Text>
            ) : null}*/}
          </Pressable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  list: {
    flex: 1,
  },
  content: {
    paddingHorizontal: Spacing.three,
  },
  title: {
    fontSize: 24,
    fontWeight: "bold",
    marginBottom: Spacing.three,
  },
  date: {
    fontSize: 16,
    fontWeight: "600",
    marginTop: Spacing.three,
    marginBottom: Spacing.two,
  },
  item: {
    padding: Spacing.three,
    borderRadius: Spacing.two,
    marginBottom: Spacing.two,
    gap: Spacing.one,
  },
  itemTitle: {
    fontSize: 16,
    fontWeight: "500",
  },
  itemMeta: {
    fontSize: 12,
  },
  itemSummary: {
    fontSize: 14,
  },
  empty: {
    textAlign: "center",
    marginTop: Spacing.four,
  },
});
