import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import * as SystemUI from 'expo-system-ui';
import { useEffect } from 'react';
import { Appearance } from 'react-native';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { Colors, NavigationTheme } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useNotificacionesNuevas } from '@/hooks/use-notificaciones-nuevas';
import { asyncStoragePersister, queryClient } from '@/services/query-client';

SplashScreen.preventAutoHideAsync();

// Pinta el root view nativo antes del primer frame de React. En Android el
// `windowBackground` es blanco por defecto y es la capa que se ve detrás de las
// pantallas durante las transiciones (flash blanco en modo oscuro).
SystemUI.setBackgroundColorAsync(
  Colors[Appearance.getColorScheme() === 'dark' ? 'dark' : 'light'].background,
).catch(() => {});

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const isDark = colorScheme === 'dark';
  const theme = Colors[isDark ? 'dark' : 'light'];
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
            query.state.status === 'success' && query.state.data != null,
        },
      }}
    >
      <ThemeProvider value={isDark ? NavigationTheme.dark : NavigationTheme.light}>
        <AnimatedSplashOverlay />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: theme.background },
            // `fade` vuelve translúcida la pantalla en Android y deja ver el
            // contenedor nativo durante toda la animación. `slide_from_right`
            // tapa en vez de mezclar, así que no expone ningún fondo.
            animation: 'slide_from_right',
          }}
        >
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="noticia/[id]" />
        </Stack>
      </ThemeProvider>
    </PersistQueryClientProvider>
  );
}
