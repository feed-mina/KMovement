import { useEffect } from 'react';
import { Stack, usePathname, useRouter } from 'expo-router';
import { View } from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { hydrateSession, setSessionStorage } from '@kride/core';
import { secureSessionStorage } from '../src/sessionStorage';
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
  useEffect(() => {
    void hydrateSession();
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <View style={{ flex: 1 }}>
        <View style={{ flex: 1 }}>
          <Stack screenOptions={{ headerShown: false }} />
        </View>
        <BottomTabBar screenId={screenFromPath(pathname)} onOpen={(sid) => router.navigate(`/${sid}` as never)} />
      </View>
    </QueryClientProvider>
  );
}
