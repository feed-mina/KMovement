import React, { useEffect, useMemo, useState } from 'react';
import { Image, StyleSheet, Text, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';

/**
 * A map that needs no API key: OpenStreetMap picture tiles laid out with plain
 * React Native views, with numbered pins and the route drawn on top.
 *
 * The Google map (react-native-maps) aborts the Android app when the build has
 * no Maps key, so KrideMap shows this instead. It cannot be dragged or zoomed;
 * it frames every pin of the course so the whole route is visible at once.
 */
export type TileMarker = { id?: string; lat: number; lng: number; name?: string };

type Props = {
  center?: [number, number];
  markers?: TileMarker[];
  style?: StyleProp<ViewStyle>;
  /** A course joins its pins with a line; a plain list of places (탐색) does not. */
  showRoute?: boolean;
};

export const TILE_SIZE = 256;
const MIN_ZOOM = 10;
const MAX_ZOOM = 16;
const DEFAULT_ZOOM = 12;
const PADDING = 36;
// OpenStreetMap's tile policy asks every app to name itself instead of a library's default agent.
const TILE_HEADERS = { 'User-Agent': 'KRIDE-mobile (com.kride.mobile)' };

export const tileUrl = (z: number, x: number, y: number) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;

/** Web Mercator: degrees to world pixels at zoom z (the same maths every web map uses). */
export const project = (lat: number, lng: number, z: number) => {
  const scale = TILE_SIZE * 2 ** z;
  const clamped = Math.max(-85.0511, Math.min(85.0511, lat));
  const rad = (clamped * Math.PI) / 180;
  return {
    x: ((lng + 180) / 360) * scale,
    y: ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * scale,
  };
};

/** The closest zoom at which every pin fits inside the box, with some room at the edges. */
export const fitZoom = (points: Array<{ lat: number; lng: number }>, width: number, height: number) => {
  if (points.length < 2) return points.length === 1 ? 15 : DEFAULT_ZOOM;
  for (let z = MAX_ZOOM; z > MIN_ZOOM; z -= 1) {
    const projected = points.map((p) => project(p.lat, p.lng, z));
    const xs = projected.map((p) => p.x);
    const ys = projected.map((p) => p.y);
    if (Math.max(...xs) - Math.min(...xs) <= width - PADDING * 2
      && Math.max(...ys) - Math.min(...ys) <= height - PADDING * 2) return z;
  }
  return MIN_ZOOM;
};

/** Which tiles cover the box, and where each pin and route point sits inside it. */
export const layoutTiles = (
  markers: TileMarker[],
  center: [number, number],
  width: number,
  height: number,
) => {
  const z = fitZoom(markers, width, height);
  const projected = markers.map((m) => project(m.lat, m.lng, z));
  let mid = project(center[0], center[1], z);
  if (projected.length > 0) {
    const xs = projected.map((p) => p.x);
    const ys = projected.map((p) => p.y);
    mid = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
  }
  const left = mid.x - width / 2;
  const top = mid.y - height / 2;
  const last = 2 ** z - 1;
  const tiles: Array<{ key: string; uri: string; left: number; top: number }> = [];
  for (let ty = Math.floor(top / TILE_SIZE); ty <= Math.floor((top + height) / TILE_SIZE); ty += 1) {
    if (ty < 0 || ty > last) continue;
    for (let tx = Math.floor(left / TILE_SIZE); tx <= Math.floor((left + width) / TILE_SIZE); tx += 1) {
      const wrapped = ((tx % (last + 1)) + last + 1) % (last + 1);
      tiles.push({ key: `${z}-${tx}-${ty}`, uri: tileUrl(z, wrapped, ty), left: tx * TILE_SIZE - left, top: ty * TILE_SIZE - top });
    }
  }
  const points = projected.map((p) => ({ x: p.x - left, y: p.y - top }));
  return { zoom: z, tiles, points };
};

export default function KrideTileMap({ center = [37.5665, 126.978], markers = [], style, showRoute = true }: Props) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [failed, setFailed] = useState(0);
  // center is often a fresh array on every render of the caller, so compare its numbers.
  const [centerLat, centerLng] = center;
  const layout = useMemo(
    () => (size.width > 0 && size.height > 0
      ? layoutTiles(markers, [centerLat, centerLng], size.width, size.height)
      : null),
    [markers, centerLat, centerLng, size.width, size.height],
  );

  // New tiles get a fresh count, so an earlier failed batch does not hide a working one.
  useEffect(() => setFailed(0), [layout]);

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (Math.abs(width - size.width) > 1 || Math.abs(height - size.height) > 1) setSize({ width, height });
  };

  const allFailed = Boolean(layout && layout.tiles.length > 0 && failed >= layout.tiles.length);

  return (
    <View testID="kride-tile-map" onLayout={onLayout} style={[styles.container, !style && styles.defaultSize, style]}>
      {layout?.tiles.map((tile) => (
        <Image
          key={tile.key}
          source={{ uri: tile.uri, headers: TILE_HEADERS }}
          onError={() => setFailed((count) => count + 1)}
          style={[styles.tile, { left: tile.left, top: tile.top }]}
        />
      ))}

      {(showRoute ? layout?.points.slice(1) : undefined)?.map((point, index) => {
        const from = layout!.points[index];
        const dx = point.x - from.x;
        const dy = point.y - from.y;
        const length = Math.sqrt(dx * dx + dy * dy);
        if (length < 1) return null;
        return (
          <View
            key={`route-${index}`}
            testID="kride-tile-route"
            pointerEvents="none"
            style={[styles.route, {
              left: (from.x + point.x) / 2 - length / 2,
              top: (from.y + point.y) / 2 - 2,
              width: length,
              transform: [{ rotate: `${Math.atan2(dy, dx)}rad` }],
            }]}
          />
        );
      })}

      {layout?.points.map((point, index) => (
        <View
          key={markers[index]?.id ?? `pin-${index}`}
          testID="kride-tile-pin"
          accessibilityLabel={`${index + 1}번 ${markers[index]?.name ?? '장소'}`}
          style={[styles.pin, { left: point.x - 13, top: point.y - 13 }]}
        >
          <Text style={styles.pinText}>{index + 1}</Text>
        </View>
      ))}

      {allFailed ? (
        <View testID="kride-map-fallback" style={styles.fallback}>
          <Text className="text-center text-base font-semibold text-neutral-700">지도를 불러오지 못했어요</Text>
          <Text className="mt-1 text-center text-sm text-neutral-500">아래 순서대로 이동해 주세요.</Text>
        </View>
      ) : null}

      <Text style={styles.attribution}>© OpenStreetMap</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: '#e5e3df', overflow: 'hidden', position: 'relative', width: '100%' },
  defaultSize: { height: 256 },
  tile: { height: TILE_SIZE, position: 'absolute', width: TILE_SIZE },
  route: { backgroundColor: '#E50914', borderRadius: 2, height: 4, opacity: 0.85, position: 'absolute' },
  pin: {
    alignItems: 'center',
    backgroundColor: '#E50914',
    borderColor: '#ffffff',
    borderRadius: 13,
    borderWidth: 2,
    height: 26,
    justifyContent: 'center',
    position: 'absolute',
    width: 26,
  },
  pinText: { color: '#ffffff', fontSize: 12, fontWeight: '800' },
  fallback: {
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
    alignItems: 'center',
    backgroundColor: '#f5f5f5',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  attribution: {
    backgroundColor: 'rgba(255,255,255,0.8)',
    bottom: 0,
    color: '#3f3f46',
    fontSize: 9,
    paddingHorizontal: 4,
    paddingVertical: 1,
    position: 'absolute',
    right: 0,
  },
});
