'use client';
import { useContext, useEffect, useState } from 'react';
import { AuthContext } from '@/context/AuthContext';
import { groupShows, koreaToday, PAGE_ROWS, readAllRows, type Show, type ShowRow } from '@/lib/kpop/concerts';

export type FeedArtist = { id: number; name: string };
type Loaded = { shows: Show[]; artists: FeedArtist[]; today: string };
export type ShowsState = { status: 'loading' | 'ready' | 'error' | 'login'; retry: () => void } & Loaded;

const nextYear = (today: string) => {
    const end = new Date(`${today}T00:00:00Z`);
    end.setUTCFullYear(end.getUTCFullYear() + 1);
    return end.toISOString().slice(0, 10);
};

/** 오늘부터 1년 안의 한국 일정을 끝까지 읽어 공연 단위로 묶는다. mine 이면 내가 저장한 아티스트의 것만. */
export async function readShows({ mine = false, artistId, signal }: { mine?: boolean; artistId?: number; signal?: AbortSignal }): Promise<Loaded> {
    const today = koreaToday();
    const params = new URLSearchParams({ geography: 'domestic', from: today, to: nextYear(today), size: String(PAGE_ROWS) });
    if (artistId) params.set('artistId', String(artistId));
    let artists: FeedArtist[] = [];
    const rows = await readAllRows(async (page) => {
        params.set('page', String(page));
        const response = await fetch(`/api/v1/kpop/${mine ? 'me/' : ''}event-feed?${params}`, { signal, credentials: mine ? 'include' : 'omit', cache: 'no-store' });
        if (!response.ok) throw new Error(String(response.status));
        const { data } = await response.json();
        if (response.headers.get('X-Event-Feed-Policy') !== 'fan-events-v1' || !Array.isArray(data?.items) || !Number.isInteger(data.totalCount)) throw new Error('contract');
        if (page === 1 && Array.isArray(data.artists)) artists = data.artists;
        return { items: data.items as ShowRow[], totalCount: data.totalCount };
    });
    return { shows: groupShows(rows), artists, today };
}

const EMPTY: Loaded = { shows: [], artists: [], today: '' };

export function useShows({ mine = false, artistId, skip = false }: { mine?: boolean; artistId?: number; skip?: boolean } = {}): ShowsState {
    const auth = useContext(AuthContext);
    const identity = auth?.isLoggedIn ? String(auth.user?.userSqno ?? auth.user?.userId ?? '') : '';
    const waiting = mine && auth?.isLoading === true;
    const [retry, setRetry] = useState(0);
    const key = [mine ? identity : 'all', mine, artistId ?? '', retry].join(':');
    const [result, setResult] = useState<{ key: string; status: ShowsState['status'] } & Loaded>({ key: '', status: 'loading', ...EMPTY });
    useEffect(() => {
        if (skip || waiting) return;
        if (mine && !identity) { setResult({ key, status: 'login', ...EMPTY }); return; }
        let active = true;
        const abort = new AbortController();
        const timer = setTimeout(() => abort.abort(), 15000);
        readShows({ mine, artistId, signal: abort.signal })
            .then((loaded) => { if (active) setResult({ key, status: 'ready', ...loaded }); })
            .catch((error: Error) => { if (active) setResult({ key, status: mine && /^40[13]$/.test(error.message) ? 'login' : 'error', ...EMPTY }); })
            .finally(() => clearTimeout(timer));
        return () => { active = false; abort.abort(); clearTimeout(timer); };
    }, [key, mine, artistId, identity, skip, waiting]);
    const current = result.key === key ? result : { status: 'loading' as const, ...EMPTY };
    return { ...current, retry: () => setRetry((value) => value + 1) };
}
