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

export type HolyArtist = { artistId: number; name: string; poiCount: number; regionCount: number };
/** Why a 성지순례 course is not what was asked for: the artist has no place there, or the province has no 성지. */
export type HolyNotice = 'no-artist-place' | 'no-holy-place';
export type TourCourse = { rows: TourRow[]; fallback: boolean; notice?: HolyNotice };

/** Artists to choose from in a 성지순례 course: those with a 성지, in the order of the artist list. */
export const fetchHolyArtists = (apiBase: string): Promise<HolyArtist[]> =>
  fetch(`${apiBase}/api/v1/tour/holy/artists`).then(readData);

/** 기본 코스 candidates: the course keeps the 5 a day packed closest together (courseStops.tourStops). */
const CANDIDATES = 40;

/**
 * 기본 코스 places. 성지순례 shows the 성지 of the province (of the chosen artist first), like the web.
 * Any other purpose shows 맛집, and when TourAPI has none the 성지 맛집, then any 성지 of the province.
 */
export const fetchTourCourse = async (apiBase: string, region: string, holy?: { artist: number | null }): Promise<TourCourse> => {
  const area = TRAVEL_AREAS.find((item) => item.name === region)?.code ?? '1';
  const list = (path: string): Promise<TourRow[]> => fetch(`${apiBase}/api/v1/tour/${path}`).then(readData);
  let notice: HolyNotice | undefined;
  if (holy) {
    if (holy.artist !== null) {
      const mine = await list(`holy?areaCode=${area}&artistId=${holy.artist}`).catch(() => []);
      if (mine.length > 0) return { rows: mine.slice(0, CANDIDATES), fallback: false };
    }
    const places = await list(`holy?areaCode=${area}`).catch(() => []);
    if (places.length > 0) return { rows: places.slice(0, CANDIDATES), fallback: false, notice: holy.artist !== null ? 'no-artist-place' : undefined };
    notice = 'no-holy-place';
  }
  const food = await list(`restaurants?areaCode=${area}&numOfRows=${CANDIDATES}&pageNo=1`).catch(() => []);
  if (food.length > 0) return { rows: food, fallback: false, notice };
  if (holy) throw new Error('empty');
  const holyFood = await list(`holy?areaCode=${area}&kind=FOOD`).catch(() => []);
  const rows = holyFood.length > 0 ? holyFood : await list(`holy?areaCode=${area}`);
  if (rows.length === 0) throw new Error('empty');
  return { rows: rows.slice(0, CANDIDATES), fallback: true };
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
