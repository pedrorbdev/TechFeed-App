import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { LoadingIndicator } from "@/components/loading-indicator";
import { BottomTabInset, Spacing } from "@/constants/theme";
import { useInteresesCatalogo } from "@/hooks/use-intereses-catalogo";
import { usePreferenciasIntereses } from "@/hooks/use-preferencias-intereses";
import { useTheme } from "@/hooks/use-theme";

export default function InteresesScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const {
    intereses,
    isLoading: isLoadingCatalogo,
    error: catalogoError,
  } = useInteresesCatalogo();
  const {
    selected,
    isLoading: isLoadingPrefs,
    toggle,
    saving,
    error: preferenciasError,
  } = usePreferenciasIntereses();

  const isLoading = isLoadingCatalogo || isLoadingPrefs;
  const hasError = catalogoError !== null || preferenciasError !== null;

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
      <Text style={[styles.title, { color: theme.text }]}>Intereses</Text>
      <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
        {saving ? " Guardando..." : ""}
      </Text>
      {hasError ? (
        <Text style={{ color: theme.textSecondary }}>
          No se pudieron cargar los intereses
        </Text>
      ) : isLoading && intereses.length === 0 ? (
        <LoadingIndicator />
      ) : (
        <View style={styles.chips}>
          {intereses.map((interest) => {
            const isSelected = selected.includes(interest.id);
            return (
              <Pressable
                key={interest.id}
                onPress={() => toggle(interest.id)}
                disabled={saving}
                style={[
                  styles.chip,
                  {
                    backgroundColor: theme.backgroundElement,
                    borderColor: theme.backgroundSelected,
                  },
                  isSelected && { backgroundColor: theme.backgroundSelected },
                  saving && { opacity: 0.6 },
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    { color: isSelected ? theme.text : theme.textSecondary },
                  ]}
                >
                  {interest.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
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
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.two,
  },
  chip: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Spacing.five,
    borderWidth: 1,
  },
  chipText: {
    fontSize: 14,
    fontWeight: "500",
  },
});
