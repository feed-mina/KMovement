/**
 * 여행 한 번의 모양과 계산 (웹 metadata-project/lib/travel/trips.ts 와 같은 규칙).
 * 화면도 저장도 모르는 순수한 함수만 둔다. 저장과 계정 맞추기는 tripStore.ts.
 */
export type TripStopStatus = 'PLANNED' | 'VISITED' | 'SKIPPED' | 'REPLACED';
export type TripReason = 'rain' | 'waiting' | 'closed' | 'other';

export type TripStop = {
  id: string;
  title: string;
  addr?: string;
  lat: number;
  lng: number;
  areaCode?: string;
  status: TripStopStatus;
  memo?: string;
  /** Name of the place chosen instead (status REPLACED). */
  replacedBy?: string;
  reason?: TripReason;
  /** HH:mm */
  plannedTime?: string;
};

export type Trip = {
  /** Made on this phone: `trip-…` (the server also accepts it as the anti-duplicate key). Read from the account: `srv-<number>`. */
  id: string;
  serverId?: number;
  /** Changed here and not yet accepted by the account server. */
  pendingSync?: boolean;
  /** Counts local changes, so an answer about an older copy never marks a newer one as saved. */
  rev?: number;
  title: string;
  travelDate: string;
  createdAt: number;
  source: 'saved' | 'route';
  stops: TripStop[];
};

export type TripPlace = Omit<TripStop, 'status' | 'memo' | 'replacedBy' | 'reason'>;

// Server limits (TravelOpsService.cleanTrip). One trip over them would be refused for good.
export const MAX_STOPS = 40;
export const MAX_MEMO = 200;
const MAX_TITLE = 120;

/** Today in Seoul as YYYY-MM-DD. */
export const todayInSeoul = (now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

const validPlace = (p: TripPlace) =>
  Boolean(p?.id && p.title?.trim()) &&
  Number.isFinite(p.lat) && Number.isFinite(p.lng) &&
  Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180 && !(p.lat === 0 && p.lng === 0);

/** null when none of the places can be put on a map. */
export const newTrip = (input: { title: string; travelDate: string; source: Trip['source']; places: TripPlace[] }): Trip | null => {
  const seen = new Set<string>();
  const stops = input.places
    .filter((p) => validPlace(p) && !seen.has(p.id) && seen.add(p.id))
    .slice(0, MAX_STOPS)
    .map((p): TripStop => ({
      id: p.id.slice(0, 120),
      title: p.title.trim().slice(0, 200),
      addr: p.addr,
      lat: p.lat,
      lng: p.lng,
      areaCode: p.areaCode,
      plannedTime: /^\d{2}:\d{2}$/.test(p.plannedTime ?? '') ? p.plannedTime : undefined,
      status: 'PLANNED',
    }));
  if (stops.length === 0) return null;
  return {
    id: `trip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7) || '0'}`,
    title: input.title.trim().slice(0, MAX_TITLE) || `${input.travelDate} 코스`,
    travelDate: input.travelDate,
    createdAt: Date.now(),
    source: input.source,
    stops,
  };
};

export const withStop = (trip: Trip, stopId: string, patch: Partial<TripStop>): Trip => ({
  ...trip,
  stops: trip.stops.map((s) => (s.id === stopId ? { ...s, ...patch } : s)),
});

/** The old place stays as REPLACED and the new one comes right after it. */
export const withReplacement = (trip: Trip, stopId: string, place: TripPlace, reason: TripReason): Trip => {
  const known = trip.stops.some((s) => s.id === place.id);
  // A full trip has no room for one more line, so there the new place takes the old one's line.
  const full = trip.stops.length >= MAX_STOPS;
  return {
    ...trip,
    stops: trip.stops.flatMap((stop): TripStop[] => {
      if (stop.id !== stopId) return [stop];
      if (known) return [{ ...stop, status: 'REPLACED', replacedBy: place.title, reason }];
      const next: TripStop = { ...place, status: 'PLANNED' };
      return full ? [next] : [{ ...stop, status: 'REPLACED', replacedBy: place.title, reason }, next];
    }),
  };
};

export const nextStop = (trip: Trip | null | undefined) => trip?.stops.find((s) => s.status === 'PLANNED');

export const tripProgress = (trip: Trip): { visited: number; total: number; state: '예정' | '진행 중' | '완료' } => {
  const counted = trip.stops.filter((s) => s.status !== 'REPLACED');
  const visited = counted.filter((s) => s.status === 'VISITED').length;
  const done = counted.length > 0 && counted.every((s) => s.status !== 'PLANNED');
  const touched = trip.stops.some((s) => s.status !== 'PLANNED');
  return { visited, total: counted.length, state: done ? '완료' : touched ? '진행 중' : '예정' };
};

export const sortTrips = (trips: Trip[]) =>
  [...trips].sort((a, b) => b.travelDate.localeCompare(a.travelDate) || b.createdAt - a.createdAt || (b.serverId ?? 0) - (a.serverId ?? 0));

/** Places for "이 코스 다시 쓰기": what was really on the course, without the ones swapped out. */
export const placesToReuse = (trip: Trip): TripPlace[] =>
  trip.stops
    .filter((s) => s.status !== 'REPLACED')
    .map(({ id, title, addr, lat, lng, areaCode, plannedTime }) => ({ id, title, addr, lat, lng, areaCode, plannedTime }));

/** Stops of an AI course (the CPU course shape: day → morning/afternoon/evening → places). */
export const placesOfCourse = (days: unknown): TripPlace[] =>
  (Array.isArray(days) ? days : []).flatMap((day) =>
    ['morning', 'afternoon', 'evening'].flatMap((slot) =>
      (Array.isArray(day?.[slot]?.places) ? day[slot].places : []).map((p: any): TripPlace => ({
        id: String(p?.poiId ?? p?.id ?? `${p?.name}@${p?.lat},${p?.lng ?? p?.lon}`),
        title: String(p?.name ?? p?.title ?? ''),
        addr: typeof p?.address === 'string' ? p.address : undefined,
        lat: Number(p?.lat ?? p?.latitude ?? NaN),
        lng: Number(p?.lng ?? p?.lon ?? p?.longitude ?? NaN),
        plannedTime: /^\d{2}:\d{2}/.exec(String(p?.visitTime ?? ''))?.[0],
      })),
    ),
  ).filter(validPlace);
