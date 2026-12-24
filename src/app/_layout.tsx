import { Fraunces_600SemiBold } from '@expo-google-fonts/fraunces/600SemiBold';
import { Geist_400Regular } from '@expo-google-fonts/geist/400Regular';
import { Geist_500Medium } from '@expo-google-fonts/geist/500Medium';
import { Geist_600SemiBold } from '@expo-google-fonts/geist/600SemiBold';
import { Literata_400Regular } from '@expo-google-fonts/literata/400Regular';
import { Lora_400Regular } from '@expo-google-fonts/lora/400Regular';
import { Merriweather_400Regular } from '@expo-google-fonts/merriweather/400Regular';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ImportProvider } from '../services/ImportProvider';
import { SyncProvider } from '../sync/SyncProvider';
import { colors } from '../ui/theme';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useFonts({
    Fraunces_600SemiBold, Geist_400Regular, Geist_500Medium, Geist_600SemiBold,
    Literata_400Regular, Lora_400Regular, Merriweather_400Regular,
  });
  const ready = loaded || error != null;

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <ImportProvider>
        <SyncProvider>
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
            <Stack.Screen name="index" />
            <Stack.Screen name="settings" />
            <Stack.Screen name="storage" />
            <Stack.Screen name="licenses/index" />
            <Stack.Screen name="licenses/[id]" />
            {/* Swiping back would fight with swiping pages. */}
            <Stack.Screen name="reader/[id]" options={{ gestureEnabled: false, animation: 'fade' }} />
          </Stack>
        </SyncProvider>
      </ImportProvider>
    </SafeAreaProvider>
  );
}
