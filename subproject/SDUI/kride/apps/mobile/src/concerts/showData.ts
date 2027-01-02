import { useEffect, useMemo, useState } from 'react';
import { intervalsOn, type VisitHours } from '../course/savedCourse';
import { fetchVisitHours } from '../course/courseApi';
import { groupShows, type Show, type ShowRow } from './concerts';
import { sidoOf } from './places';
import { collectSpots, type HolyRow, type OpenHours, type Spot } from './showCourse';
import { readShows } from './useShows';
import { venueOf, venueOfShow, type Venue } from './venues';

/** 웹 components/concerts/showData.ts 와 같은 규칙으로 공연과 둘레 장소를 읽는다. */
export type ShowState = { status: 'loading' | 'ready' | 'missing' | 'error' | 'abroad'; show?: Show; today?: string; retry: () => void };

export function useShow(apiBase: string, eventId?: number): ShowState {
  const [retry, setRetry] = useState(0);
  const key = `${eventId}:${retry}`;
  const [result, setResult] = useState<{ key: string } & Omit<ShowState, 'retry'>>({ key: '', status: 'loading' });
  useEffect(() => {
    if (!eventId) return undefined;
    let active = true;
    const done = (next: Omit<ShowState, 'retry'>) => { if (active) setResult({ key, ...next }); };
    (async () => {
      try {
        const response = await fetch(`${apiBase}/api/v1/kpop/events/${eventId}`);
        if (response.status === 404) { done({ status: 'missing' }); return; }
        if (!response.ok) throw new Error(String(response.status));
        const row = (await response.json())?.data as ShowRow | null;
        const today = response.headers.get('X-Kpop-Today') ?? undefined;
        const [own] = groupShows(row ? [row] : []);
        if (!own) throw new Error('contract');
        if (!venueOf(own.venue) && !sidoOf(own.region)) { done({ status: 'abroad' }); return; }
        done({ status: 'ready', show: own, today });
        const all = await readShows(apiBase, { artistId: own.artistId }).catch(() => undefined);
        const whole = all?.shows.find((show) => show.rounds.some((round) => round.id === eventId));
        if (whole) done({ status: 'ready', show: { ...whole, source: own.source, sourceUrl: own.sourceUrl }, today: today ?? all?.today });
      } catch {
        done({ status: 'error' });
      }
    })();
    return () => { active = false; };
  }, [apiBase, eventId, key]);
  const current = !eventId ? { status: 'missing' as const } : result.key === key ? result : { status: 'loading' as const };
  return { ...current, retry: () => setRetry((value) => value + 1) };
}

const readRows = async (url: string): Promise<HolyRow[]> => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(String(response.status));
  const data = (await response.json())?.data;
  return Array.isArray(data) ? data : [];
};

export const readSpots = async (apiBase: string, venue: Venue, artistId: number, artist: string): Promise<Spot[]> => {
  const base = `${apiBase}/api/v1/tour/holy?areaCode=${venue.areaCode}`;
  const near = venue.districts.flatMap((name) => ['', '&kind=FOOD'].map((kind) => readRows(`${base}&sigunguName=${encodeURIComponent(name)}${kind}`)));
  const answers = await Promise.allSettled([readRows(`${base}&artistId=${artistId}`), ...near]);
  if (answers.every((answer) => answer.status === 'rejected')) throw new Error('places');
  const rows = answers.map((answer) => (answer.status === 'fulfilled' ? answer.value : []));
  return collectSpots(venue, rows[0], rows.slice(1).flat(), artist);
};

export function useSpots(apiBase: string, show?: Show) {
  const { venue: name, region, address, lat, lng } = show ?? {};
  const venue = useMemo(() => venueOfShow({ venue: name, region, address, lat, lng }), [name, region, address, lat, lng]);
  const [retry, setRetry] = useState(0);
  const artist = show?.artist ?? '';
  const artistId = show?.artistId ?? 0;
  const key = venue ? `${venue.name}:${artistId}:${retry}` : '';
  const [result, setResult] = useState<{ key: string; status: 'loading' | 'ready' | 'error'; spots: Spot[] }>({ key: '', status: 'loading', spots: [] });
  useEffect(() => {
    if (!venue) return undefined;
    let active = true;
    readSpots(apiBase, venue, artistId, artist)
      .then((spots) => { if (active) setResult({ key, status: 'ready', spots }); })
      .catch(() => { if (active) setResult({ key, status: 'error', spots: [] }); });
    return () => { active = false; };
  }, [apiBase, key, venue, artistId, artist]);
  const current = result.key === key ? result : { status: 'loading' as const, spots: [] as Spot[] };
  return { venue, ...current, retry: () => setRetry((value) => value + 1) };
}

/** 가까운 곳부터 30곳의 여는 시간. 못 읽으면 모두 "모름" 이고 코스는 그대로 만든다. */
export const readHours = (apiBase: string, spots: Spot[]): Promise<Record<string, VisitHours>> =>
  spots.length === 0
    ? Promise.resolve({})
    : fetchVisitHours(apiBase, spots.slice(0, 30).map((spot) => ({ id: spot.id, title: spot.title, lat: spot.lat, lng: spot.lng, savedAt: 0 }))).catch(() => ({}));
export const openHoursOn = (hours: Record<string, VisitHours>, date: string): OpenHours => (spot) => intervalsOn(hours[spot.id], date);
