import { router } from "expo-router";
import { Pressable, SectionList, StyleSheet, Text } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BottomTabInset, Spacing } from "@/constants/theme";
import { getFeedGroups } from "@/data/mock-news";
import { useTheme } from "@/hooks/use-theme";

export default function FeedScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  const sections = getFeedGroups().map((group) => ({
    title: group.date,
    data: group.items,
  }));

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
      keyExtractor={(item) => item.id}
      stickySectionHeadersEnabled={false}
      showsVerticalScrollIndicator={false}
      ListHeaderComponent={
        <Text style={[styles.title, { color: theme.text }]}>Noticias</Text>
      }
      ListEmptyComponent={
        <Text style={[styles.empty, { color: theme.textSecondary }]}>
          Sin noticias recientes
        </Text>
      }
      renderSectionHeader={({ section }) => (
        <Text style={[styles.date, { color: theme.textSecondary }]}>
          {section.title}
        </Text>
      )}
      renderItem={({ item }) => (
        <Pressable
          onPress={() => router.push(`/noticia/${item.id}` as any)}
          style={[styles.item, { backgroundColor: theme.backgroundElement }]}
        >
          <Text style={[styles.itemTitle, { color: theme.text }]}>
            {item.title}
          </Text>
          <Text style={[styles.itemMeta, { color: theme.textSecondary }]}>
            {item.source} • {item.category}
          </Text>
          <Text style={[styles.itemSummary, { color: theme.textSecondary }]}>
            {item.summary}
          </Text>
        </Pressable>
      )}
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
