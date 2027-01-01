import { useEffect } from 'react';
import { Stack, usePathname, useRouter } from 'expo-router';
import { StatusBar, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { hydrateSession, setSessionStorage } from '@kride/core';
import { secureSessionStorage } from '../src/sessionStorage';
import { useBlockAlert } from '../src/blocks/useBlockAlert';
import { useShowAlertPress } from '../src/concerts/useShowAlertPress';
import BottomTabBar from '../src/components/BottomTabBar';
import { screenFromPath } from '../src/screenPolicy';
import '../global.css';

// Surface render-time exceptions on screen instead of a silent white screen —
// expo-router only installs its boundary when the root layout exports one.
export { ErrorBoundary } from 'expo-router';

const queryClient = new QueryClient();

// Registered at module scope so the adapter is in place before any screen
// renders and before `hydrateSession` runs.
setSessionStorage(secureSessionStorage);

export default function RootLayout() {
  const pathname = usePathname();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  useEffect(() => {
    void hydrateSession();
  }, []);
  useBlockAlert();
  useShowAlertPress();

  return (
    <QueryClientProvider client={queryClient}>
      {/* Every screen is light, so the clock and battery must be dark to be seen. */}
      <StatusBar barStyle="dark-content" />
      <View style={{ flex: 1 }}>
        <View style={{ flex: 1 }}>
          <Stack screenOptions={{ headerShown: false }} />
          {/* Scrolled text used to run through the clock; this strip keeps the two apart. */}
          <View
            pointerEvents="none"
            style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top, backgroundColor: 'rgba(253, 251, 247, 0.96)' }}
          />
        </View>
        <BottomTabBar screenId={screenFromPath(pathname)} onOpen={(sid) => router.navigate(`/${sid}` as never)} />
      </View>
    </QueryClientProvider>
  );
}
