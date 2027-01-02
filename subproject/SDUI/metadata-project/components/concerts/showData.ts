'use client';
import { useEffect, useMemo, useState } from 'react';
import { groupShows, type Show, type ShowRow } from '@/lib/kpop/concerts';
import { collectSpots, type HolyRow, type Spot } from '@/lib/kpop/showCourse';
import { venueOf, venueOfShow, type Venue } from '@/lib/kpop/venues';
import type { VisitHours } from '@/lib/travel/savedCourse';
import { sidoOf } from './artistPlaces';
import { readShows } from './useShows';

async function getData(url: string, signal?: AbortSignal) {
    const response = await fetch(url, { signal, credentials: 'omit', cache: 'no-store' });
    if (!response.ok) throw new Error(String(response.status));
    return (await response.json())?.data;
}

export type ShowState = { status: 'loading' | 'ready' | 'missing' | 'error' | 'abroad'; show?: Show; /** 주소로 연 회. */ eventId?: number; today?: string; retry: () => void };

/** 공연 한 건과 그 모든 회. 한국 공연이 아니면 abroad(원래 상세 화면이 맡는다). */
export function useShow(refId: unknown): ShowState {
    const id = /^\d+$/.test(String(refId ?? '')) ? Number(refId) : undefined;
    const [retry, setRetry] = useState(0);
    const key = `${id}:${retry}`;
    const [result, setResult] = useState<{ key: string } & Omit<ShowState, 'retry'>>({ key: '', status: 'loading' });
    useEffect(() => {
        if (!id) return;
        let active = true;
        const abort = new AbortController();
        const timer = setTimeout(() => abort.abort(), 15000);
        const done = (next: Omit<ShowState, 'retry'>) => { if (active) setResult({ key, ...next }); };
        (async () => {
            try {
                const response = await fetch(`/api/v1/kpop/events/${id}`, { signal: abort.signal, credentials: 'omit', cache: 'no-store' });
                if (response.status === 404) { done({ status: 'missing' }); return; }
                if (!response.ok) throw new Error(String(response.status));
                const row: ShowRow = (await response.json())?.data;
                const today = response.headers.get('X-Kpop-Today') ?? undefined;
                const [own] = groupShows(row ? [row] : []);
                if (!own) throw new Error('contract');
                if (!venueOf(own.venue) && !sidoOf(own.region)) { done({ status: 'abroad' }); return; }
                done({ status: 'ready', show: own, eventId: id, today });
                // 다른 회는 목록에서 찾는다. 못 찾아도 지금 회는 그대로 보인다.
                const all = await readShows({ artistId: own.artistId, signal: abort.signal }).catch(() => undefined);
                const whole = all?.shows.find((show) => show.rounds.some((round) => round.id === id));
                if (whole) done({ status: 'ready', show: { ...whole, source: own.source, sourceUrl: own.sourceUrl }, eventId: id, today: today ?? all?.today });
            } catch { done({ status: 'error' }); } finally { clearTimeout(timer); }
        })();
        return () => { active = false; abort.abort(); clearTimeout(timer); };
    }, [id, key]);
    const current = !id ? { status: 'missing' as const } : result.key === key ? result : { status: 'loading' as const };
    return { ...current, retry: () => setRetry((value) => value + 1) };
}

/** 공연장 둘레의 KRIDE 장소. */
export async function readSpots(venue: Venue, artistId: number, artist: string, signal?: AbortSignal): Promise<Spot[]> {
    const base = `/api/v1/tour/holy?areaCode=${venue.areaCode}`;
    const near = venue.districts.flatMap((name) => ['', '&kind=FOOD'].map((kind) => getData(`${base}&sigunguName=${encodeURIComponent(name)}${kind}`, signal)));
    const answers = await Promise.allSettled([getData(`${base}&artistId=${artistId}`, signal), ...near]);
    if (answers.every((answer) => answer.status === 'rejected')) throw new Error('places');
    const rows = answers.map((answer) => (answer.status === 'fulfilled' && Array.isArray(answer.value) ? (answer.value as HolyRow[]) : []));
    return collectSpots(venue, rows[0], rows.slice(1).flat(), artist);
}

export function useSpots(show?: Show) {
    const { venue: name, region, address, lat, lng } = show ?? {};
    const venue = useMemo(() => venueOfShow({ venue: name, region, address, lat, lng }), [name, region, address, lat, lng]);
    const [retry, setRetry] = useState(0);
    const key = venue && show ? `${venue.name}:${show.artistId}:${retry}` : '';
    const [result, setResult] = useState<{ key: string; status: 'loading' | 'ready' | 'error'; spots: Spot[] }>({ key: '', status: 'loading', spots: [] });
    const artist = show?.artist ?? '';
    const artistId = show?.artistId ?? 0;
    useEffect(() => {
        if (!venue) return;
        let active = true;
        const abort = new AbortController();
        const timer = setTimeout(() => abort.abort(), 15000);
        readSpots(venue, artistId, artist, abort.signal)
            .then((spots) => { if (active) setResult({ key, status: 'ready', spots }); })
            .catch(() => { if (active) setResult({ key, status: 'error', spots: [] }); })
            .finally(() => clearTimeout(timer));
        return () => { active = false; abort.abort(); clearTimeout(timer); };
    }, [key, venue, artistId, artist]);
    const current = result.key === key ? result : { status: 'loading' as const, spots: [] as Spot[] };
    return { venue, ...current, retry: () => setRetry((value) => value + 1) };
}

/** 가까운 곳부터 30곳의 여는 시간. 못 읽으면 모두 "모름" 이고 코스는 그대로 만든다. */
export async function readHours(spots: Spot[], signal?: AbortSignal): Promise<Record<string, VisitHours>> {
    try {
        const response = await fetch('/api/kride/visit-hours', {
            method: 'POST', signal, headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ places: spots.slice(0, 30).map((spot) => ({ id: spot.id, name: spot.title, lat: spot.lat, lon: spot.lng })) }),
        });
        return response.ok ? (await response.json())?.hours ?? {} : {};
    } catch { return {}; }
}
