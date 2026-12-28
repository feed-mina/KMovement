import { authFetch, useSessionStore } from '@kride/core';
import { TRAVEL_AREAS } from '../travelAreas';
import { formatClock, type CourseStop as SavedStop, type SavedPlace, type VisitHours } from './savedCourse';
import type { TourRow } from './courseStops';

/** Server calls of the course builder. The addresses and bodies are the web's. */

export class HttpError extends Error {
  constructor(public status: number, public code?: string) {
    super(`HTTP ${status}`);
  }
}

const readData = async (response: Response) => {
  if (!response.ok) throw new HttpError(response.status);
  const data = (await response.json())?.data;
  if (!Array.isArray(data)) throw new Error('invalid list');
  return data;
};

/** 기본 코스 places: 맛집, and when TourAPI has none the 성지 맛집, then any 성지 of the province. */
export const fetchTourCourse = async (apiBase: string, region: string): Promise<{ rows: TourRow[]; fallback: boolean }> => {
  const area = TRAVEL_AREAS.find((item) => item.name === region)?.code ?? '1';
  const list = (path: string): Promise<TourRow[]> => fetch(`${apiBase}/api/v1/tour/${path}`).then(readData);
  const food = await list(`restaurants?areaCode=${area}&numOfRows=12&pageNo=1`).catch(() => []);
  if (food.length > 0) return { rows: food, fallback: false };
  const holyFood = await list(`holy?areaCode=${area}&kind=FOOD`).catch(() => []);
  const rows = holyFood.length > 0 ? holyFood : await list(`holy?areaCode=${area}`);
  if (rows.length === 0) throw new Error('empty');
  return { rows: rows.slice(0, 12), fallback: true };
};

/** The server refuses the call when this is not the account the login belongs to, so accounts never mix. */
const accountHeader = (): Record<string, string> => {
  const account = useSessionStore.getState().user?.userSqno;
  return account ? { 'X-Kride-Travel-Account': String(account) } : {};
};

const isPlace = (value: any): value is SavedPlace =>
  Boolean(value) && typeof value.id === 'string' && typeof value.title === 'string' &&
  Number.isFinite(value.lat) && Number.isFinite(value.lng) &&
  Math.abs(value.lat) <= 90 && Math.abs(value.lng) <= 180 && !(value.lat === 0 && value.lng === 0);

/** ♥ places kept in the account, in the server's order: the same list the web shows. */
export const fetchSavedPlaces = async (apiBase: string): Promise<SavedPlace[]> => {
  const response = await authFetch(`${apiBase}/api/v1/travel/me/saved-places`, { headers: accountHeader() });
  return (await readData(response)).filter(isPlace);
};

const HOURS_LIMIT = 30; // what one /visit-hours call answers for

export const fetchVisitHours = async (apiBase: string, places: SavedPlace[]): Promise<Record<string, VisitHours>> => {
  const parts: SavedPlace[][] = [];
  for (let i = 0; i < places.length; i += HOURS_LIMIT) parts.push(places.slice(i, i + HOURS_LIMIT));
  const answers = await Promise.all(
    parts.map(async (part) => {
      const response = await fetch(`${apiBase}/api/kride/visit-hours`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ places: part.map((p) => ({ id: p.id, name: p.title, lat: p.lat, lon: p.lng })) }),
      });
      if (!response.ok) throw new HttpError(response.status);
      return (await response.json())?.hours ?? {};
    }),
  );
  return Object.assign({}, ...answers);
};

/** The server keeps up to this many stops in one trip. */
export const TRIP_STOP_LIMIT = 40;

/** The server's shape for a retry-safe key: sending the same key twice keeps one trip. */
export const newTripKey = () => `trip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9) || '0'}`;

/** 여행 시작하기: writes the course to the account as a trip, as the web's createTrip does. Closed places stay out. */
export const startSavedTrip = async (apiBase: string, date: string, stops: SavedStop[], key: string): Promise<void> => {
  const response = await authFetch(`${apiBase}/api/v1/travel/me/trips`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...accountHeader(), 'X-Kride-Travel-Trip-Key': key },
    body: JSON.stringify({
      title: `${date} 저장 장소 코스`,
      travelDate: date,
      source: 'saved',
      stops: stops
        .filter((stop) => stop.status !== 'closed-day')
        .map(({ place, arrive }) => ({
          id: place.id,
          title: place.title,
          addr: place.addr ?? undefined,
          lat: place.lat,
          lng: place.lng,
          areaCode: place.areaCode ?? undefined,
          status: 'PLANNED',
          plannedTime: formatClock(arrive),
        })),
    }),
  });
  if (!response.ok) throw new HttpError(response.status);
};
