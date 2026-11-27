import { router } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { LoadingIndicator } from "@/components/loading-indicator";
import { NewsImage } from "@/components/news-image";
import { BottomTabInset, Spacing } from "@/constants/theme";
import { useNoticias } from "@/hooks/use-noticias";
import { useTheme } from "@/hooks/use-theme";
import { marcarFeedVisto } from "@/services/avisos-noticias";
import { construirChipsDias, filtrarNoticiasPorDia } from "@/utils/feed-days";
import { getNewsImageUri } from "@/utils/news-image";
import { EPOCH } from "@/utils/notificaciones";

function esCategoriaConImagen(item: any): boolean {
  const valores: unknown[] = [];

  for (const valor of [item.category, item.categoria, item.tag, item.tags]) {
    if (Array.isArray(valor)) {
      valores.push(...valor);
    } else {
      valores.push(valor);
    }
  }

  return valores.some(
    (valor) =>
      typeof valor === "string" &&
      (/^programaci[oó]n$/i.test(valor.trim()) || /^ia$/i.test(valor.trim())),
  );
}

export default function FeedScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { noticias, isLoading, error } = useNoticias();
  const marcadoRef = useRef(false);
  const chips = useMemo(() => construirChipsDias(), []);
  const [diaSeleccionado, setDiaSeleccionado] = useState(chips[0].key);
  const noticiasDelDia = useMemo(
    () => filtrarNoticiasPorDia(noticias, diaSeleccionado),
    [noticias, diaSeleccionado],
  );
  const { noticiasConImagen, noticiasSinImagen } = useMemo(() => {
    const conImagen: any[] = [];
    const sinImagen: any[] = [];

    noticiasDelDia.forEach((item: any) => {
      if (esCategoriaConImagen(item) && getNewsImageUri(item)) {
        conImagen.push(item);
      } else {
        sinImagen.push(item);
      }
    });

    return { noticiasConImagen: conImagen, noticiasSinImagen: sinImagen };
  }, [noticiasDelDia]);

  useEffect(() => {
    console.log("NOTICIAS EN FEED:", JSON.stringify(noticias, null, 2));
  }, [noticias]);

  useEffect(() => {
    if (marcadoRef.current) return;
    if (isLoading) return;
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
  }, [isLoading, error, noticias]);

  const renderHorizontalItem = ({ item }: { item: any }) => {
    const title =
      item.title ||
      item.titulo_es ||
      item.titulo ||
      item.name ||
      item.nombre ||
      item.headline ||
      item.headline_es ||
      item.titular ||
      (item.id ? `Noticia ${item.id}` : "Sin título");
    const source = item.source || item.fuente || item.origin || item.site || "";
    const category = item.category || item.categoria || item.tag || "";
    const newsId = item.id || item.uuid || item._id;
    const imageUri = getNewsImageUri(item);

    return (
      <Pressable
        onPress={() => newsId && router.push(`/noticia/${newsId}` as any)}
        style={[styles.carouselCard, { backgroundColor: theme.backgroundElement }]}
      >
        <NewsImage
          uri={imageUri}
          variant="hero"
          style={styles.carouselImage}
          overlayColor={theme.background}
        />
        <View style={styles.carouselContent}>
          {category ? (
            <Text
              style={[styles.carouselCategory, { color: theme.textSecondary }]}
            >
              {String(category)}
            </Text>
          ) : null}
          <Text
            style={[styles.carouselTitle, { color: theme.text }]}
            numberOfLines={2}
          >
            {String(title)}
          </Text>
          {source ? (
            <Text
              style={[styles.carouselMeta, { color: theme.textSecondary }]}
              numberOfLines={1}
            >
              {String(source)}
            </Text>
          ) : null}
        </View>
      </Pressable>
    );
  };

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <View
        style={[
          styles.header,
          {
            backgroundColor: theme.background,
            paddingTop: insets.top + Spacing.three,
          },
        ]}
      >
        <Text style={[styles.title, { color: theme.text }]}>Noticias</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
        >
          {chips.map((chip) => {
            const selected = chip.key === diaSeleccionado;
            return (
              <Pressable
                key={chip.key}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => setDiaSeleccionado(chip.key)}
                style={[
                  styles.dayChip,
                  {
                    backgroundColor: selected
                      ? theme.backgroundSelected
                      : theme.backgroundElement,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.dayChipText,
                    {
                      color: selected ? theme.text : theme.textSecondary,
                    },
                  ]}
                >
                  {chip.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
      {isLoading ? (
        <LoadingIndicator />
      ) : (
        <FlatList
          style={[styles.list, { backgroundColor: theme.background }]}
          contentContainerStyle={[
            styles.content,
            {
              backgroundColor: theme.background,
              paddingBottom: insets.bottom + BottomTabInset + Spacing.three,
            },
          ]}
          ListHeaderComponent={
            noticiasConImagen.length > 0 ? (
              <FlatList
                horizontal
                data={noticiasConImagen}
                keyExtractor={(item, index) =>
                  item?.id?.toString?.() ||
                  item?.uuid?.toString?.() ||
                  index.toString()
                }
                renderItem={renderHorizontalItem}
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.carouselRow}
                snapToInterval={CAROUSEL_WIDTH + Spacing.two}
                decelerationRate="fast"
              />
            ) : undefined
          }
          data={noticiasSinImagen}
          keyExtractor={(item, index) =>
            item?.id?.toString?.() ||
            item?.uuid?.toString?.() ||
            index.toString()
          }
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            noticiasDelDia.length === 0 ? (
              <View style={styles.emptyState}>
                <Text style={[styles.empty, { color: theme.textSecondary }]}>
                  {error
                    ? "No se pudieron cargar las noticias"
                    : "Sin noticias para este día"}
                </Text>
              </View>
            ) : undefined
          }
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
              item.titulo_es ||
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

            const metaParts = [source, category].filter(
              (v) => v && String(v).trim() !== "",
            );
            const meta =
              metaParts.length > 0 ? metaParts.map(String).join(" • ") : null;

            const newsId = item.id || item.uuid || item._id;

            return (
              <Pressable
                onPress={() =>
                  newsId && router.push(`/noticia/${newsId}` as any)
                }
                style={[
                  styles.item,
                  { backgroundColor: theme.backgroundElement },
                ]}
              >
                <Text style={[styles.itemTitle, { color: theme.text }]}>
                  {String(title)}
                </Text>
                {meta ? (
                  <Text
                    style={[styles.itemMeta, { color: theme.textSecondary }]}
                  >
                    {meta}
                  </Text>
                ) : null}
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}

const CAROUSEL_WIDTH = 260;

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  header: {
    paddingHorizontal: Spacing.three,
    gap: Spacing.two,
  },
  list: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: Spacing.three,
  },
  title: {
    fontSize: 24,
    fontWeight: "bold",
  },
  chipRow: {
    gap: Spacing.two,
    paddingBottom: Spacing.two,
  },
  dayChip: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Spacing.five,
  },
  dayChipText: {
    fontSize: 14,
    fontWeight: "500",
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
  carouselRow: {
    gap: Spacing.two,
    paddingVertical: Spacing.two,
  },
  carouselCard: {
    width: CAROUSEL_WIDTH,
    height: 180,
    borderRadius: Spacing.three,
    overflow: "hidden",
  },
  carouselImage: {
    width: "100%",
    height: "100%",
  },
  carouselContent: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    padding: Spacing.three,
    gap: Spacing.one,
  },
  carouselCategory: {
    fontSize: 12,
    textTransform: "uppercase",
  },
  carouselTitle: {
    fontSize: 18,
    fontWeight: "600",
  },
  carouselMeta: {
    fontSize: 12,
  },
  emptyState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  empty: {
    textAlign: "center",
  },
});
