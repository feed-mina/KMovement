import { haversineKm } from './savedCourse';

/** One stop of a 기본 or AI course, in visiting order. */
export type CourseStop = {
  id: string;
  name: string;
  address?: string;
  lat?: number;
  lng?: number;
  day: number;
  /** "오전 09:00–12:00" on an AI course. */
  when?: string;
  selectionReason?: string;
  aiReason?: string;
};
type Point = { lat: number; lng: number };
type GeoStop = CourseStop & Point;

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : undefined);
const number = (value: unknown) =>
  value === null || value === undefined || value === '' || !Number.isFinite(Number(value)) ? undefined : Number(value);

export const hasPoint = <T extends { lat?: number; lng?: number }>(stop: T): stop is T & Point =>
  stop.lat !== undefined && stop.lng !== undefined && Math.abs(stop.lat) <= 90 && Math.abs(stop.lng) <= 180;

/** Squared distance with the longitude squeezed by latitude: enough for sorting (web tourToRouteMapData). */
const roughDistance = (a: Point, b: Point) => {
  const dLat = a.lat - b.lat;
  const dLng = (a.lng - b.lng) * Math.cos(((a.lat + b.lat) / 2) * (Math.PI / 180));
  return dLat * dLat + dLng * dLng;
};

/** 기본 코스: starts at the first place and always goes to the nearest one left, like the web. */
export const orderByNearest = <T extends Point>(places: T[]): T[] => {
  if (places.length <= 2) return [...places];
  const rest = [...places];
  const ordered = [rest.shift() as T];
  while (rest.length > 0) {
    const last = ordered[ordered.length - 1];
    let best = 0;
    rest.forEach((place, index) => {
      if (roughDistance(last, place) < roughDistance(last, rest[best])) best = index;
    });
    ordered.push(rest.splice(best, 1)[0]);
  }
  return ordered;
};

export type TourRow = { contentId?: string; title: string; addr?: string; mapX?: number; mapY?: number };

/** The count places packed closest together: the seed whose count-1 nearest neighbours are nearest (web pickCompactCluster). */
export const pickCompact = <T extends Point>(places: T[], count: number): T[] => {
  if (places.length <= count) return [...places];
  let best: T[] = [];
  let bestCost = Infinity;
  places.forEach((seed) => {
    const near = places.map((p) => ({ p, d: roughDistance(seed, p) })).sort((a, b) => a.d - b.d).slice(0, count);
    const cost = near.reduce((sum, n) => sum + Math.sqrt(n.d), 0);
    if (cost < bestCost) {
      bestCost = cost;
      best = near.map((n) => n.p);
    }
  });
  return best;
};

/** 기본 코스 size: 5 places a day, like the web (당일치기 5, 1박2일 10). */
export const PLACES_PER_DAY = 5;
export const courseDays = (duration?: string) => (duration === '1박2일' ? 2 : 1);

/**
 * 기본 코스 stops: the days×5 places packed closest together, in the nearest order, split day by day.
 * The first 12 rows as they came spread over a whole city ("25시간", 2027-01-01).
 */
export const tourStops = (rows: TourRow[], days = 1): GeoStop[] => {
  const points = rows
    .map((row, index) => ({
      id: row.contentId ?? `poi-${index}`,
      name: row.title,
      address: text(row.addr),
      lat: number(row.mapY),
      lng: number(row.mapX),
      day: 1,
    }))
    .filter(hasPoint);
  const n = Math.max(1, Math.floor(days));
  const ordered = orderByNearest(pickCompact(points, n * PLACES_PER_DAY));
  return ordered.map((stop, i) => ({ ...stop, day: Math.min(n, Math.floor((i * n) / ordered.length) + 1) }));
};

const SLOTS: Array<[string, string]> = [['morning', '오전'], ['afternoon', '오후'], ['evening', '저녁']];

/** The places of a /recommend/itinerary answer, day by day and 오전 · 오후 · 저녁. */
export const aiStops = (result: any): CourseStop[] => {
  const days: any[] = Array.isArray(result?.itinerary) ? result.itinerary : [];
  return days.flatMap((day, dayIndex) =>
    SLOTS.flatMap(([slot, label]) =>
      (Array.isArray(day?.[slot]?.places) ? day[slot].places : []).map((place: any, index: number): CourseStop => {
        const time = text(place?.visitTime);
        const dayNumber = number(day?.day) ?? dayIndex + 1;
        return {
          id: String(place?.poiId ?? place?.id ?? `${dayNumber}-${slot}-${index}`),
          name: text(place?.name) ?? '코스 장소',
          address: text(place?.address),
          lat: number(place?.lat),
          lng: number(place?.lng ?? place?.lon),
          day: dayNumber,
          when: time ? `${label} ${time}` : label,
          selectionReason: text(place?.selectionReason),
          aiReason: text(place?.aiReason),
        };
      }),
    ),
  );
};

export const groupByDay = (stops: CourseStop[]) => {
  const days = new Map<number, CourseStop[]>();
  stops.forEach((stop) => days.set(stop.day, [...(days.get(stop.day) ?? []), stop]));
  return [...days.entries()].sort((a, b) => a[0] - b[0]).map(([day, list]) => ({ day, stops: list }));
};

/** Total distance and rough time: 45 minutes a stop and 15 minutes a km, the web's routeSummary. */
export const summarize = (stops: CourseStop[]) => {
  // Day by day: the night between two days is not a leg to walk or drive.
  let km = 0;
  groupByDay(stops).forEach(({ stops: day }) => {
    const points = day.filter(hasPoint);
    for (let i = 1; i < points.length; i += 1) km += haversineKm(points[i - 1], points[i]);
  });
  const rounded = Math.round(km * 10) / 10;
  const minutes = Math.round(stops.length * 45 + rounded * 15);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return { km: rounded, time: [hours ? `${hours}시간` : '', rest || !hours ? `${rest}분` : ''].filter(Boolean).join(' ') };
};

/** "다음까지 0.8km · 도보 약 12분"; up to 1.5 km counts as a walk (web RouteScreen.legLabel). */
export const legLabel = (km: number) => {
  const rounded = Math.round(km * 10) / 10;
  return `다음까지 ${rounded}km · ${km <= 1.5 ? '도보' : '이동'} 약 ${Math.max(1, Math.round(km * 15))}분`;
};

type Named = Point & { name: string };
/** A comma or slash inside a name would end the name early in Kakao's link. */
const kakaoPoint = ({ name, lat, lng }: Named) =>
  `${encodeURIComponent(name.replace(/[,/]/g, ' ').trim())},${Math.round(lat * 1e6) / 1e6},${Math.round(lng * 1e6) / 1e6}`;

/** Kakao Map directions: from where the person stands, or from one stop to the next. */
export const kakaoDirections = (to: Named, from?: Named) =>
  from
    ? `https://map.kakao.com/link/from/${kakaoPoint(from)}/to/${kakaoPoint(to)}`
    : `https://map.kakao.com/link/to/${kakaoPoint(to)}`;
