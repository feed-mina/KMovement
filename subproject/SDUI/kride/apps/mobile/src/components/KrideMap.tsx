import { Platform, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

type MarkerData = { id?: string; lat: number; lng: number; name?: string };
type Props = {
  provider?: 'google' | 'default';
  center?: [number, number];
  markers?: MarkerData[];
  onMarkerPress?: (marker: MarkerData) => void;
  style?: StyleProp<ViewStyle>;
};

type MapsModule = typeof import('react-native-maps');

let cachedMapsModule: MapsModule | null | undefined;

// Resolved lazily: componentMap imports this file at startup, so a top-level
// react-native-maps import would run before any MAP_VIEW renders and could take
// the whole app down if the native module is missing or misconfigured.
//
// No Expo Go check any more: Expo Go for SDK 58 bundles react-native-maps
// (inExpoGo: true), so the map renders there too. If the module still cannot
// be required (custom build without the native module) we fall back to a notice.
const getMapsModule = (): MapsModule | null => {
  if (cachedMapsModule !== undefined) return cachedMapsModule;

  try {
    cachedMapsModule = require('react-native-maps') as MapsModule;
  } catch {
    cachedMapsModule = null;
  }

  return cachedMapsModule;
};

/**
 * On Android react-native-maps draws with Google Maps, which aborts the whole
 * app ("API key not found", seen in the 2026-12-14 screen test on KRIDE_FOCUS)
 * when the build carries no com.google.android.geo.API_KEY. app.config.js puts
 * the key into the manifest only when EXPO_PUBLIC_GOOGLE_MAPS_API_KEY is set at
 * build time, so the same variable tells us here whether a map may be drawn.
 */
export const hasNativeMapKey = () =>
  Platform.OS !== 'android' || Boolean(process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY);

export default function KrideMap({
  provider = 'default',
  center = [37.5665, 126.978],
  markers = [],
  onMarkerPress,
  style,
}: Props) {
  // Check the key before touching the module: requiring react-native-maps is
  // safe, but mounting MapView without a key is what crashes on Android.
  const Maps = hasNativeMapKey() ? getMapsModule() : null;

  if (!Maps) {
    return (
      <View
        testID="kride-map-fallback"
        accessibilityRole="text"
        style={[styles.container, !style && styles.defaultSize, style, styles.fallback]}
      >
        <Text className="text-center text-base font-semibold text-neutral-700">지도를 불러오지 못했어요</Text>
        <Text className="mt-1 text-center text-sm text-neutral-500">아래 순서대로 이동해 주세요.</Text>
      </View>
    );
  }

  const MapView = Maps.default;
  const { Marker, Polyline, PROVIDER_GOOGLE } = Maps;
  return (
    <View testID="kride-map-container" style={[styles.container, !style && styles.defaultSize, style]}>
      <MapView
        style={StyleSheet.absoluteFill}
        provider={provider === 'google' ? PROVIDER_GOOGLE : undefined}
        initialRegion={{ latitude: center[0], longitude: center[1], latitudeDelta: 0.08, longitudeDelta: 0.08 }}
      >
        {markers.map((marker: MarkerData) => (
          <Marker
            key={marker.id ?? `${marker.lat}-${marker.lng}`}
            coordinate={{ latitude: marker.lat, longitude: marker.lng }}
            title={marker.name}
            onPress={() => onMarkerPress?.(marker)}
          />
        ))}
        {markers.length > 1 && (
          <Polyline
            coordinates={markers.map((marker) => ({ latitude: marker.lat, longitude: marker.lng }))}
            strokeColor="#E50914"
            strokeWidth={4}
          />
        )}
      </MapView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    overflow: 'hidden',
    position: 'relative',
    width: '100%',
  },
  defaultSize: {
    height: 256,
  },
  fallback: {
    alignItems: 'center',
    backgroundColor: '#f5f5f5',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
});
