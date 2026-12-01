import { NextRequest, NextResponse } from 'next/server';
import { type CatalogEntry, matchEntry, toEntry } from '@/lib/travel/visitHoursMatch';

/**
 * 저장한 장소의 운영시간 찾기 (여행 운영 가이드 1단계).
 * 업무 서버의 방문 정책 목록(검수 완료 + 확인 필요, 약 8천 곳)을 이 서버에서 30분 동안 들고 있다가,
 * 화면이 보낸 장소(이름·좌표)와 맞는 행의 운영시간만 돌려준다. 브라우저가 수 MB 목록을 받지 않게 하려는 것이다.
 */

const TTL_MS = 30 * 60 * 1000;
const MAX_PLACES = 30;
let cache: { at: number; entries: CatalogEntry[] } | null = null;
let pending: Promise<CatalogEntry[]> | null = null;

function backendBase(): string | undefined {
    return process.env.BACKEND_URL ?? process.env.NEXT_PUBLIC_BACKEND_URL
        ?? (process.env.NODE_ENV === 'production' ? 'https://yerin.duckdns.org' : 'http://localhost:8080');
}

async function fetchList(base: string, path: string): Promise<unknown[]> {
    const response = await fetch(`${base}${path}`, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error(`catalog ${response.status}`);
    const body = await response.json();
    const list = body && typeof body === 'object' && 'data' in body ? body.data : body;
    return Array.isArray(list) ? list : [];
}

async function loadCatalog(): Promise<CatalogEntry[]> {
    if (cache && Date.now() - cache.at < TTL_MS) return cache.entries;
    if (pending) return pending;
    const base = backendBase();
    if (!base) throw new Error('backend not configured');
    pending = (async () => {
        const [verified, unverified] = await Promise.all([
            fetchList(base, '/api/v1/tour/recommendation-catalog').catch(() => []),
            fetchList(base, '/api/v1/tour/recommendation-catalog/pending'),
        ]);
        const entries = [
            ...verified.map((raw) => toEntry(raw, 'verified')),
            ...unverified.map((raw) => toEntry(raw, 'unverified')),
        ].filter((entry): entry is CatalogEntry => entry !== null);
        cache = { at: Date.now(), entries };
        return entries;
    })();
    try {
        return await pending;
    } finally {
        pending = null;
    }
}

export async function POST(request: NextRequest) {
    const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
    let places: { id: string; name: string; lat: number; lon: number }[];
    try {
        const body = await request.json();
        places = Array.isArray(body?.places) ? body.places : [];
    } catch {
        return reply({ detail: '입력을 확인해 주세요.' }, 400);
    }
    places = places.filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string'
        && Number.isFinite(p.lat) && Number.isFinite(p.lon)).slice(0, MAX_PLACES);
    if (places.length === 0) return reply({ hours: {} });
    let entries: CatalogEntry[];
    try {
        entries = await loadCatalog();
    } catch {
        return reply({ detail: '운영시간 자료를 불러오지 못했어요.' }, 502);
    }
    const hours: Record<string, CatalogEntry['hours']> = {};
    for (const place of places) {
        const entry = matchEntry(entries, place);
        if (entry) hours[place.id] = entry.hours;
    }
    return reply({ hours, catalogSize: entries.length });
}
