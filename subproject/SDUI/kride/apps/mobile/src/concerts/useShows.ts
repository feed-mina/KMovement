import { useEffect, useState } from 'react';
import { authFetch, useSessionStore } from '@kride/core';
import { groupShows, koreaToday, PAGE_ROWS, readAllRows, type Show, type ShowRow } from './concerts';

type Loaded = { shows: Show[]; artists: Array<{ id: number; name: string }>; today: string };
export type ShowsState = { status: 'loading' | 'ready' | 'error' | 'login'; retry: () => void } & Loaded;
const EMPTY: Loaded = { shows: [], artists: [], today: '' };

const nextYear = (today: string) => {
  const end = new Date(`${today}T00:00:00Z`);
  end.setUTCFullYear(end.getUTCFullYear() + 1);
  return end.toISOString().slice(0, 10);
};

/** 오늘부터 1년 안의 한국 일정을 끝까지 읽어 공연 단위로 묶는다 (웹 components/concerts/useShows.ts 와 같다). */
export const readShows = async (apiBase: string, { mine = false, artistId }: { mine?: boolean; artistId?: number } = {}): Promise<Loaded> => {
  const today = koreaToday();
  const query = `geography=domestic&from=${today}&to=${nextYear(today)}&size=${PAGE_ROWS}${artistId ? `&artistId=${artistId}` : ''}`;
  let artists: Loaded['artists'] = [];
  const rows = await readAllRows(async (page) => {
    const url = `${apiBase}/api/v1/kpop/${mine ? 'me/' : ''}event-feed?${query}&page=${page}`;
    const response = mine ? await authFetch(url) : await fetch(url);
    if (!response.ok) throw new Error(String(response.status));
    const data = (await response.json())?.data;
    if (!Array.isArray(data?.items) || !Number.isInteger(data.totalCount)) throw new Error('contract');
    if (page === 1 && Array.isArray(data.artists)) artists = data.artists;
    return { items: data.items as ShowRow[], totalCount: data.totalCount };
  });
  return { shows: groupShows(rows), artists, today };
};

export function useShows(apiBase: string, { mine = false, artistId, skip = false }: { mine?: boolean; artistId?: number; skip?: boolean } = {}): ShowsState {
  const isLoggedIn = useSessionStore((state) => state.isLoggedIn);
  const [retry, setRetry] = useState(0);
  const key = [mine ? isLoggedIn : 'all', artistId ?? '', retry].join(':');
  const [result, setResult] = useState<{ key: string; status: ShowsState['status'] } & Loaded>({ key: '', status: 'loading', ...EMPTY });
  useEffect(() => {
    if (skip) return undefined;
    if (mine && !isLoggedIn) {
      setResult({ key, status: 'login', ...EMPTY });
      return undefined;
    }
    let active = true;
    readShows(apiBase, { mine, artistId })
      .then((loaded) => { if (active) setResult({ key, status: 'ready', ...loaded }); })
      .catch((error: Error) => { if (active) setResult({ key, status: mine && /^40[13]$/.test(error.message) ? 'login' : 'error', ...EMPTY }); });
    return () => { active = false; };
  }, [apiBase, key, mine, artistId, isLoggedIn, skip]);
  const current = result.key === key ? result : { status: 'loading' as const, ...EMPTY };
  return { ...current, retry: () => setRetry((value) => value + 1) };
}
