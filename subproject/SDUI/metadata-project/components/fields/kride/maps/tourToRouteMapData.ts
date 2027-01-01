import { TourPoi } from '@/services/tourApi';
import { DEFAULT_ROUTE_MAP_CENTER, DEFAULT_ROUTE_MAP_ZOOM, RouteMapData, RouteMapMarker } from './mapTypes';

type GeoPoi = TourPoi & { mapX: number; mapY: number };

/** 두 지점의 대략적 거리(제곱) — 위도 보정으로 경도 압축을 반영. 정렬용이라 sqrt 불필요. */
function roughDistSq(a: GeoPoi, b: GeoPoi): number {
    const meanLatRad = ((a.mapY + b.mapY) / 2) * (Math.PI / 180);
    const dLat = a.mapY - b.mapY;
    const dLng = (a.mapX - b.mapX) * Math.cos(meanLatRad);
    return dLat * dLat + dLng * dLng;
}

/**
 * 최근접이웃 그리디 정렬 — 첫 지점에서 시작해 매번 가장 가까운 미방문 지점을 잇는다.
 * 하루 동선을 사람이 다닐 만한 순서(A→B→C)로 만든다.
 * Epic #74 · Dev-3(#77).
 */
export function orderByNearestNeighbor(pois: GeoPoi[]): GeoPoi[] {
    if (pois.length <= 2) return [...pois];

    const remaining = [...pois];
    const ordered: GeoPoi[] = [remaining.shift() as GeoPoi];

    while (remaining.length > 0) {
        const last = ordered[ordered.length - 1];
        let nearestIdx = 0;
        let nearestDist = Infinity;
        for (let i = 0; i < remaining.length; i++) {
            const d = roughDistSq(last, remaining[i]);
            if (d < nearestDist) {
                nearestDist = d;
                nearestIdx = i;
            }
        }
        ordered.push(remaining.splice(nearestIdx, 1)[0]);
    }
    return ordered;
}

/**
 * 가장 촘촘하게 모인 count 곳을 고른다. 곳마다 가까운 이웃 count-1 곳까지의 거리 합을 재고,
 * 그 합이 가장 작은 곳과 이웃들을 돌려준다. 목록 앞 12곳을 그대로 쓰면 서울 끝에서 끝까지
 * 흩어져 "하루 25시간" 같은 코스가 나왔다(2027-01-01).
 */
export function pickCompactCluster(pois: GeoPoi[], count: number): GeoPoi[] {
    if (count <= 0) return [];
    if (pois.length <= count) return [...pois];
    let best: GeoPoi[] = [];
    let bestCost = Infinity;
    for (const seed of pois) {
        const near = pois
            .map((p) => ({ p, d: roughDistSq(seed, p) }))
            .sort((a, b) => a.d - b.d)
            .slice(0, count);
        const cost = near.reduce((sum, n) => sum + Math.sqrt(n.d), 0);
        if (cost < bestCost) {
            bestCost = cost;
            best = near.map((n) => n.p);
        }
    }
    return best;
}

export interface TourCourseShape {
    /** 며칠짜리 코스인지(당일치기 1, 1박2일 2). */
    days: number;
    /** 하루에 들를 곳 수. */
    perDay: number;
}

/**
 * TourAPI POI 배열을 RouteMap(구글/카카오 공용) 데이터로 변환.
 * Epic #74 · Dev-3(#77) — Dev-2 TourAPI 데이터를 기존 지도 인프라에 연결하는 브리지.
 *
 * TourAPI 좌표계: mapX=경도(lng), mapY=위도(lat). 좌표가 없는 POI는 제외하고,
 * 남은 POI를 최근접이웃으로 정렬해 index(동선 순서)를 부여한다.
 * shape 를 주면 days×perDay 곳만 가까이 모인 곳으로 고르고, 순서대로 하루씩 나눠 day 를 붙인다.
 */
export function tourPoisToRouteMapData(pois: TourPoi[], shape?: TourCourseShape): RouteMapData {
    const geoPois = pois.filter(
        (p): p is GeoPoi => typeof p.mapX === 'number' && typeof p.mapY === 'number',
    );
    const days = shape ? Math.max(1, Math.floor(shape.days)) : 1;
    const perDay = shape ? Math.max(1, Math.floor(shape.perDay)) : geoPois.length;
    const chosen = shape ? pickCompactCluster(geoPois, days * perDay) : geoPois;
    const ordered = orderByNearestNeighbor(chosen);
    // 곳 수가 모자라면 날마다 고르게 나눈다(예: 7곳·2일 → 4곳, 3곳).
    const dayOf = (i: number) => (shape ? Math.min(days, Math.floor((i * days) / ordered.length) + 1) : undefined);

    const markers: RouteMapMarker[] = ordered.map((p, i) => ({
        id: p.contentId ?? `poi-${i}`,
        index: i,
        name: p.title,
        address: p.addr || undefined,
        lat: p.mapY,
        lng: p.mapX,
        imageUrl: p.firstImage || undefined,
        ...(shape ? { day: dayOf(i) } : {}),
    }));

    const center: [number, number] = markers.length
        ? [markers[0].lat, markers[0].lng]
        : DEFAULT_ROUTE_MAP_CENTER;

    return {
        provider: 'google',
        center,
        zoom: DEFAULT_ROUTE_MAP_ZOOM,
        markers,
    };
}
