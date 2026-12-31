import * as Location from 'expo-location';
import { distanceKm } from '../travel/tripPlaces';

/**
 * 성지 도감의 위치 규칙 (웹 metadata-project/lib/blocks/blockLocation.ts 와 같은 숫자).
 * 위치는 이 휴대폰 안에서 거리 계산에만 쓰고, 저장하거나 우리 서버로 보내지 않는다.
 */
export const COLLECT_RADIUS_M = 150;
/** 휴대폰이 알려 준 오차가 이보다 크면 위치를 믿지 않는다. */
export const MAX_ACCURACY_M = 150;
/** 확인한 위치는 이 시간 동안만 쓴다. */
export const LOCATION_FRESH_MS = 5 * 60 * 1000;
const TIMEOUT_MS = 20_000;

export type BlockLocation =
  | { status: 'idle' }
  | { status: 'asking' }
  | { status: 'ok'; lat: number; lng: number; accuracy: number; at: number }
  | { status: 'denied' }
  | { status: 'unavailable' }
  | { status: 'imprecise'; accuracy: number };

type Point = { lat: number; lng: number };

export const distanceMeters = (a: Point, b: Point) => distanceKm(a, b) * 1000;

/** "약 80m", "약 3.2km" */
export const formatDistance = (meters: number) => {
  if (meters < 1000) return `약 ${Math.max(10, Math.round(meters / 10) * 10)}m`;
  return `약 ${meters < 10_000 ? (meters / 1000).toFixed(1) : Math.round(meters / 1000)}km`;
};

/** 위치를 한 번 묻는다. 거절 · 실패 · 부정확도 값으로 돌려주고 던지지 않는다. */
export const readBlockLocation = async (now: () => number = Date.now): Promise<BlockLocation> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (!permission.granted) return { status: 'denied' };
    // 실내나 지하에서는 답이 끝없이 늦을 수 있다. 기다리는 시간을 정해 둔다.
    const late = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), TIMEOUT_MS);
    });
    const found = await Promise.race([Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }), late]);
    if (!found || !Number.isFinite(found.coords.latitude) || !Number.isFinite(found.coords.longitude)) return { status: 'unavailable' };
    const accuracy = found.coords.accuracy == null ? Infinity : Math.round(found.coords.accuracy);
    if (accuracy > MAX_ACCURACY_M) return { status: 'imprecise', accuracy };
    return { status: 'ok', lat: found.coords.latitude, lng: found.coords.longitude, accuracy, at: now() };
  } catch {
    return { status: 'unavailable' };
  } finally {
    clearTimeout(timer);
  }
};
