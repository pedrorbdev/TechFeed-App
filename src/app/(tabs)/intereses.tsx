import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { LoadingIndicator } from "@/components/loading-indicator";
import { BottomTabInset, Spacing } from "@/constants/theme";
import { useInteresesCatalogo } from "@/hooks/use-intereses-catalogo";
import { usePreferenciaIdioma } from "@/hooks/use-preferencia-idioma";
import { usePreferenciasIntereses } from "@/hooks/use-preferencias-intereses";
import { useTheme } from "@/hooks/use-theme";
import type { IdiomaContenido } from "@/types/idioma-contenido";

const OPCIONES_IDIOMA: { value: IdiomaContenido; label: string }[] = [
  { value: "es", label: "Español" },
  { value: "en", label: "English" },
];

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
  const {
    idioma,
    isLoading: isLoadingIdioma,
    saving: savingIdioma,
    setIdioma,
    error: idiomaError,
  } = usePreferenciaIdioma();

  const isLoading = isLoadingCatalogo || isLoadingPrefs || isLoadingIdioma;
  const hasError = catalogoError !== null || preferenciasError !== null;
  const estaGuardando = saving || savingIdioma;
  const mensajeIdiomaError =
    idiomaError instanceof Error
      ? idiomaError.message
      : idiomaError
        ? String(idiomaError)
        : "";
  const faltaColumnaIdioma = /idioma_contenido/i.test(mensajeIdiomaError);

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
        {estaGuardando ? " Guardando..." : ""}
      </Text>
      {hasError ? (
        <Text style={{ color: theme.textSecondary }}>
          No se pudieron cargar los intereses
        </Text>
      ) : isLoading && intereses.length === 0 ? (
        <LoadingIndicator />
      ) : (
        <>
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

          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>
              Idioma de contenido
            </Text>

            <View style={styles.chips}>
              {OPCIONES_IDIOMA.map((opcion) => {
                const isSelected = idioma === opcion.value;
                return (
                  <Pressable
                    key={opcion.value}
                    onPress={() => setIdioma(opcion.value)}
                    disabled={savingIdioma}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: theme.backgroundElement,
                        borderColor: theme.backgroundSelected,
                      },
                      isSelected && {
                        backgroundColor: theme.backgroundSelected,
                      },
                      savingIdioma && { opacity: 0.6 },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        {
                          color: isSelected ? theme.text : theme.textSecondary,
                        },
                      ]}
                    >
                      {opcion.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {idiomaError ? (
              <Text style={[styles.errorText, { color: theme.textSecondary }]}>
                {faltaColumnaIdioma
                  ? "Falta aplicar la migración de idioma_contenido en Supabase."
                  : `No se pudo guardar/cargar el idioma: ${mensajeIdiomaError || "error desconocido"}`}
              </Text>
            ) : null}
          </View>
        </>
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
  section: {
    gap: Spacing.two,
    marginTop: Spacing.two,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "600",
  },
  sectionSubtitle: {
    fontSize: 14,
  },
  errorText: {
    fontSize: 13,
  },
});
