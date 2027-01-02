import { cache } from 'react';
import { groupShows, koreaToday, PAGE_ROWS, readAllRows, type Lang, type Show, type ShowRow } from '@/lib/kpop/concerts';
import { nameText, regionText, titleText, venueText } from '@/lib/kpop/showText';
import { collectSpots, type HolyRow, type Spot } from '@/lib/kpop/showCourse';
import { areaCodeOf, venueOf, venueOfShow } from '@/lib/kpop/venues';
import { resolveBackendBaseUrl } from './foodAreaSpots';
import { siteConfig } from './siteConfig';
import type { JsonLd } from './structuredData';

/**
 * 검색으로 들어오는 공연 화면(/concerts, /en/concerts)이 서버에서 읽는 자료 (2027-01-01 가이드 5단계).
 * 읽지 못한 것과 없는 것을 구분한다: 실패하면 던지거나 'error' 를 돌려주고, 빈 목록은 정말 공연이 없을 때뿐이다.
 */
const TIMEOUT_MS = 6000;
const REVALIDATE_SECONDS = 600;
/** 여러 날 하는 공연의 지난 회도 함께 읽어서, 첫날이 지나도 주소(첫 회의 번호)가 바뀌지 않게 한다. */
const PAST_DAYS = 45;

const shift = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

async function read<T>(path: string): Promise<T | null> {
    const response = await fetch(new URL(path, resolveBackendBaseUrl()).toString(), { signal: AbortSignal.timeout(TIMEOUT_MS), next: { revalidate: REVALIDATE_SECONDS } });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(String(response.status));
    return ((await response.json())?.data ?? null) as T | null;
}

export type Artist = { id: number; name: string };
type Loaded = { shows: Show[]; artists: Artist[]; today: string };

const loadAll = cache(async (): Promise<Loaded> => {
    const today = koreaToday();
    let artists: Artist[] = [];
    const rows = await readAllRows(async (page) => {
        const data = await read<{ items?: ShowRow[]; totalCount?: number; artists?: Artist[] }>(`/api/v1/kpop/event-feed?geography=domestic&from=${shift(today, -PAST_DAYS)}&to=${shift(today, 365)}&size=${PAGE_ROWS}&page=${page}`);
        if (!Array.isArray(data?.items) || !Number.isInteger(data.totalCount)) throw new Error('contract');
        if (page === 1) artists = data.artists ?? [];
        return { items: data.items, totalCount: data.totalCount as number };
    });
    return { shows: groupShows(rows), artists, today };
});
const upcoming = ({ shows, today }: Loaded) => shows.filter((show) => show.rounds[show.rounds.length - 1].date >= today);

/** 아직 안 끝난 공연. 읽지 못하면 null. */
export async function loadShows(): Promise<Loaded | null> {
    try { const all = await loadAll(); return { ...all, shows: upcoming(all) }; } catch { return null; }
}

export type ShowPage = { status: 'ready'; show: Show; today: string } | { status: 'missing' | 'error' };
/** 회의 번호로 공연 한 건을 찾는다. 첫 회가 아닌 번호로 와도 같은 공연을 돌려준다. */
export const loadShow = cache(async (ref: string): Promise<ShowPage> => {
    if (!/^[1-9]\d{0,17}$/.test(ref)) return { status: 'missing' };
    const id = Number(ref);
    try {
        const all = await loadAll();
        const found = all.shows.find((show) => show.rounds.some((round) => round.id === id));
        if (found) return { status: 'ready', show: found, today: all.today };
        // 아주 지난 공연이나 해외 공연일 수 있다. 한국 공연일 때만 이 주소에서 보여 준다.
        const row = await read<ShowRow>(`/api/v1/kpop/events/${id}`);
        const [own] = groupShows(row ? [row] : []);
        return own && (venueOf(own.venue) || areaCodeOf(own.region)) ? { status: 'ready', show: own, today: all.today } : { status: 'missing' };
    } catch { return { status: 'error' }; }
});

/** 공연장 둘레의 장소. 공연장을 모르거나 읽지 못하면 null. */
export async function loadSpots(show: Show): Promise<Spot[] | null> {
    const venue = venueOfShow(show);
    if (!venue) return null;
    const base = `/api/v1/tour/holy?areaCode=${venue.areaCode}`;
    const urls = [`${base}&artistId=${show.artistId}`, ...venue.districts.map((name) => `${base}&sigunguName=${encodeURIComponent(name)}`)];
    const answers = await Promise.allSettled(urls.map((url) => read<HolyRow[]>(url)));
    if (answers.every((answer) => answer.status === 'rejected')) return null;
    const rows = answers.map((answer) => (answer.status === 'fulfilled' && Array.isArray(answer.value) ? answer.value : []));
    return collectSpots(venue, rows[0], rows.slice(1).flat(), show.artist);
}

// ── 주소 ─────────────────────────────────────────────────────
const prefix = (lang: Lang) => (lang === 'en' ? '/en' : '');
export const concertsPath = (lang: Lang = 'ko') => `${prefix(lang)}/concerts`;
export const concertPath = (id: number, lang: Lang = 'ko') => `${prefix(lang)}/concerts/${id}`;
export const artistPath = (id: number, lang: Lang = 'ko') => `${prefix(lang)}/artists/${id}`;
/** 같은 화면의 한국어·영어 주소. 검색 사이트가 언어에 맞는 쪽을 보여 주게 한다. */
export const languagePaths = (path: (lang: Lang) => string) => ({ ko: path('ko'), en: path('en'), 'x-default': path('en') });

// ── 검색 결과에 공연으로 보이게 하는 표시 ─────────────────────
/** 회마다 하나. 모르는 값(끝나는 시간, 가격, 표 남음)은 적지 않는다. */
export function showJsonLd(show: Show, today: string, lang: Lang): JsonLd[] {
    const venue = venueOfShow(show);
    return show.rounds.filter((round) => round.date >= today).map((round) => ({
        '@context': 'https://schema.org',
        '@type': 'MusicEvent',
        name: titleText(show, lang),
        startDate: round.time ? `${round.date}T${round.time}:00+09:00` : round.date,
        eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
        url: new URL(concertPath(show.id, lang), siteConfig.url).toString(),
        performer: { '@type': 'PerformingGroup', name: nameText(show, lang) },
        location: {
            '@type': 'Place',
            name: venueText(show.venue, lang),
            address: { '@type': 'PostalAddress', streetAddress: venue?.address, addressRegion: regionText(show.region, lang), addressCountry: 'KR' },
        },
        ...(show.priceMin !== undefined && show.ticketUrl ? {
            offers: { '@type': 'AggregateOffer', lowPrice: show.priceMin, highPrice: show.priceMax ?? show.priceMin, priceCurrency: 'KRW', url: (lang === 'en' && show.globalUrl) || show.ticketUrl },
        } : {}),
    }));
}
