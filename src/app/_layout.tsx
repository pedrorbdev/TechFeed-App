import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { Stack, ThemeProvider } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import * as SystemUI from "expo-system-ui";
import { useEffect } from "react";
import { Appearance } from "react-native";

import { AnimatedSplashOverlay } from "@/components/animated-icon";
import { Colors, NavigationTheme } from "@/constants/theme";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { useNotificacionesNuevas } from "@/hooks/use-notificaciones-nuevas";
import { asyncStoragePersister, queryClient } from "@/services/query-client";

SplashScreen.preventAutoHideAsync();

SystemUI.setBackgroundColorAsync(
  Colors[Appearance.getColorScheme() === "dark" ? "dark" : "light"].background,
).catch(() => {});

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const isDark = colorScheme === "dark";
  const theme = Colors[isDark ? "dark" : "light"];
  useNotificacionesNuevas();

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(theme.background).catch(() => {});
  }, [theme.background]);

  return (
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{
        persister: asyncStoragePersister,
        maxAge: 24 * 60 * 60 * 1000,
        dehydrateOptions: {
          shouldDehydrateQuery: (query) =>
            query.state.status === "success" && query.state.data != null,
        },
      }}
    >
      <ThemeProvider
        value={isDark ? NavigationTheme.dark : NavigationTheme.light}
      >
        <AnimatedSplashOverlay />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: theme.background },
            animation: "slide_from_right",
          }}
        >
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="noticia/[id]" />
        </Stack>
      </ThemeProvider>
    </PersistQueryClientProvider>
  );
}
