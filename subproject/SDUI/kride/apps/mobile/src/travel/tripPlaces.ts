import { DEFAULT_AREA, TRAVEL_AREAS } from '../travelAreas';
import type { TripPlace, TripStop } from './trips';

/** 여행 중 모드가 쓰는 바깥 자료: 대신 갈 곳, 날씨, 지도 앱 주소 (웹 TripLiveScreen.tsx · booking.ts 와 같은 규칙). */
export type SwapKind = 'rain' | 'waiting' | 'closed';
export type Alternative = TripPlace & { km: number };
export type Weather = { label: string; pop: number | null; rainy: boolean };

type Point = { lat: number; lng: number };

export const distanceKm = (a: Point, b: Point) => {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
};

/** The province of a stop: its own code, or the first word of its address (서울특별시, 충청북도 …). */
export const areaCodeOf = (stop: Pick<TripStop, 'areaCode' | 'addr'>) => {
  if (stop.areaCode) return stop.areaCode;
  const first = stop.addr?.trim().split(/\s+/)[0] ?? '';
  return TRAVEL_AREAS.find((a) => [a.name, ...(a.fullNames ?? [])].some((name) => first.startsWith(name)))?.code ?? DEFAULT_AREA;
};

export const alternativesUrl = (apiBase: string, kind: SwapKind, areaCode: string) =>
  `${apiBase}/api/v1/tour/${{
    waiting: `restaurants?areaCode=${areaCode}&numOfRows=48&pageNo=1`,
    rain: `poi?areaCode=${areaCode}&contentTypeId=14&numOfRows=48`,
    closed: `holy?areaCode=${areaCode}`,
  }[kind]}`;

/** The lists write one place in more than one way: 북촌한옥마을 · 북촌 한옥마을. */
const sameName = (a: string, b: string) => a.replace(/\s+/g, '') === b.replace(/\s+/g, '');

export const distanceLabel = (km: number) => (km < 0.1 ? '바로 근처' : `${km}km`);

/** Up to three nearest places not already on the course; 1km for food, 3km for the rest. */
export const fetchAlternatives = async (apiBase: string, kind: SwapKind, stop: TripStop, onCourse: string[], signal?: AbortSignal): Promise<Alternative[]> => {
  const response = await fetch(alternativesUrl(apiBase, kind, areaCodeOf(stop)), { signal });
  if (!response.ok) throw new Error(String(response.status));
  const rows = (await response.json())?.data;
  if (!Array.isArray(rows)) throw new Error('invalid list');
  const limit = kind === 'waiting' ? 1 : 3;
  return rows
    .filter((p) => p?.contentId && p.title && p.mapX != null && p.mapY != null && !onCourse.includes(String(p.contentId)) && !sameName(String(p.title), stop.title))
    .map((p): Alternative => {
      const at = { lat: Number(p.mapY), lng: Number(p.mapX) };
      return { id: String(p.contentId), title: String(p.title), addr: p.addr ?? undefined, areaCode: p.areaCode ?? undefined, ...at, km: distanceKm(stop, at) };
    })
    .filter((p) => p.km <= limit)
    .sort((a, b) => a.km - b.km)
    .slice(0, 3)
    .map((p) => ({ ...p, km: Math.round(p.km * 10) / 10 }));
};

/** null when the server has no real weather (today it always answers with a stand-in value). */
export const fetchWeather = async (apiBase: string, at: Point, signal?: AbortSignal): Promise<Weather | null> => {
  try {
    const response = await fetch(`${apiBase}/api/kride/route/weather?lat=${at.lat}&lon=${at.lng}`, { signal });
    const body = response.ok ? await response.json() : null;
    const label = String(body?.weather_label || body?.sky || '');
    if (!body || body.fallback || !label) return null;
    const pop = typeof body.pop === 'number' ? body.pop : null;
    return { label, pop, rainy: (pop ?? 0) >= 60 || Boolean(body.pty && body.pty !== '없음') };
  } catch {
    return null;
  }
};

const coord = (n: number) => String(Math.round(n * 1e6) / 1e6);

export const directionsUrl = (place: Point & { title: string }) =>
  `https://map.kakao.com/link/to/${encodeURIComponent(place.title.replace(/,/g, ' '))},${coord(place.lat)},${coord(place.lng)}`;

export const nearbyUrl = (keyword: string, at: Point) =>
  `https://www.google.com/maps/search/${encodeURIComponent(keyword)}/@${coord(at.lat)},${coord(at.lng)},17z`;
