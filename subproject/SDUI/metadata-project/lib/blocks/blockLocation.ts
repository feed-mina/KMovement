import { haversineKm } from '@/components/fields/kride/maps/routeSummary';

/** 성지에서 이 거리(미터) 안에 있어야 위치로 블록을 받을 수 있다. (2026-12-05 결정) */
export const COLLECT_RADIUS_M = 150;
/** 기기가 알려 준 오차가 이보다 크면 위치를 믿지 않는다(컴퓨터의 대략 위치 등). */
export const MAX_ACCURACY_M = 150;
/** 확인한 위치는 이 시간 동안만 쓴다. 지나면 다시 확인해야 한다. */
export const LOCATION_FRESH_MS = 5 * 60 * 1000;

/**
 * 도감이 알고 있는 내 위치.
 * ok 가 아닌 끝 상태(denied · unavailable · imprecise)에서는 방문 체크로 대신 받는다.
 * 좌표는 이 기기 안에서 거리 계산에만 쓰고 저장하거나 서버로 보내지 않는다.
 */
export type BlockLocation =
    | { status: 'idle' }
    | { status: 'asking' }
    | { status: 'ok'; lat: number; lng: number; accuracy: number; at: number }
    | { status: 'denied' }
    | { status: 'unavailable' }
    | { status: 'imprecise'; accuracy: number };

export function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
    return haversineKm(a, b) * 1000;
}

/** "약 80m", "약 3.2km" */
export function formatDistance(meters: number): string {
    if (meters < 1000) return `약 ${Math.max(10, Math.round(meters / 10) * 10)}m`;
    return `약 ${meters < 10_000 ? (meters / 1000).toFixed(1) : Math.round(meters / 1000)}km`;
}

/** 위치를 한 번 묻는다. 거절 · 실패 · 부정확도 값으로 돌려주고 던지지 않는다. */
export function readBlockLocation(now: () => number = Date.now): Promise<BlockLocation> {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return Promise.resolve({ status: 'unavailable' });
    return new Promise((resolve) => {
        try {
            navigator.geolocation.getCurrentPosition(
                ({ coords }) => {
                    const accuracy = Number.isFinite(coords.accuracy) ? Math.round(coords.accuracy) : Infinity;
                    if (!Number.isFinite(coords.latitude) || !Number.isFinite(coords.longitude)) resolve({ status: 'unavailable' });
                    else if (accuracy > MAX_ACCURACY_M) resolve({ status: 'imprecise', accuracy });
                    else resolve({ status: 'ok', lat: coords.latitude, lng: coords.longitude, accuracy, at: now() });
                },
                (error) => resolve({ status: error?.code === 1 ? 'denied' : 'unavailable' }),
                { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
            );
        } catch {
            resolve({ status: 'unavailable' });
        }
    });
}
