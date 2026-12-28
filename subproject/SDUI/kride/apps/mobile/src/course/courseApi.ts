import { TRAVEL_AREAS } from '../travelAreas';
import type { SavedPlace, VisitHours } from './savedCourse';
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
