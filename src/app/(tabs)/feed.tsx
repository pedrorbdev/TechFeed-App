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
import { BottomTabInset, Spacing } from "@/constants/theme";
import { useNoticias } from "@/hooks/use-noticias";
import { useTheme } from "@/hooks/use-theme";
import { marcarFeedVisto } from "@/services/avisos-noticias";
import { construirChipsDias, filtrarNoticiasPorDia } from "@/utils/feed-days";
import { EPOCH } from "@/utils/notificaciones";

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
          data={noticiasDelDia}
          keyExtractor={(item, index) =>
            item?.id?.toString?.() ||
            item?.uuid?.toString?.() ||
            index.toString()
          }
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Text style={[styles.empty, { color: theme.textSecondary }]}>
                {error
                  ? "No se pudieron cargar las noticias"
                  : "Sin noticias para este día"}
              </Text>
            </View>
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
  emptyState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  empty: {
    textAlign: "center",
  },
});
