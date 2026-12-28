import { createTrip, getActiveTrip, listTrips, nextStop, replaceStop, saveTrip, setTripRemote, tripProgress, updateStop } from '@/lib/travel/trips';
import { AD_CREATIVES, adLabel, fromServerAd, isAdLive, pickAd, type AdCreative } from '@/lib/ads/placements';
import { backfillSavedPlaces, readSavedIds, readSavedPlaces, rememberSavedPlace, writeSavedIds, consumeCourseDraft, rememberCourseDraft } from '@/lib/travel/savedPlaces';
import { remainingLabel, type Promotion } from '@/lib/ads/promotions';
import { ACCOUNT_KEY, isAccountSyncOn, pushSavedPlace, resetAccountSyncForTest, syncAccount, stopAccountSync } from '@/lib/travel/accountSync';

const mockedFetch = jest.fn();
global.fetch = mockedFetch as unknown as typeof fetch;
const ok = (data: unknown) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ data }) });
const syncStatus = () => ok({ protocol: 2 });
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); mockedFetch.mockReset(); resetAccountSyncForTest(); });

describe('저장 장소 (♥) 이름·좌표 보관', () => {
    it('좌표가 있는 하트만 코스로 보낼 수 있고, 예전 하트는 목록에 다시 보일 때 채운다', () => {
        writeSavedIds(['a', 'b', 'c']);
        rememberSavedPlace({ contentId: 'a', title: 'A', mapX: 126.98, mapY: 37.55 });
        rememberSavedPlace({ contentId: 'c', title: 'C' }); // 좌표 없음
        expect(readSavedPlaces().map((p) => p.id)).toEqual(['a']);
        backfillSavedPlaces([{ contentId: 'b', title: 'B', mapX: 127, mapY: 37.5 }], new Set(['a', 'b', 'c']));
        expect(readSavedPlaces().map((p) => p.id)).toEqual(['a', 'b']);
    });

    it('다시 쓰기 묶음은 한 번 읽으면 지워진다', () => {
        rememberCourseDraft([{ id: 'x', title: 'X', lat: 37.5, lng: 127, savedAt: 0 }]);
        expect(consumeCourseDraft()?.map((p) => p.id)).toEqual(['x']);
        expect(consumeCourseDraft()).toBeNull();
    });
});

describe('여행 기록', () => {
    const places = [
        { id: 'p1', title: '하나', lat: 37.5, lng: 127, savedAt: 0 },
        { id: 'p2', title: '둘', lat: 37.51, lng: 127.01, savedAt: 0 },
    ];

    it('여행을 시작하면 진행 중 여행이 되고, 장소 상태가 진행률에 반영된다', () => {
        const trip = createTrip({ title: 't', travelDate: '2026-12-01', source: 'saved', places });
        expect(getActiveTrip()?.id).toBe(trip.id);
        expect(tripProgress(trip).state).toBe('예정');
        const visited = updateStop(trip, 'p1', { status: 'VISITED' });
        expect(nextStop(visited)?.id).toBe('p2');
        expect(tripProgress(visited)).toMatchObject({ visited: 1, total: 2, state: '진행 중' });
        const done = updateStop(visited, 'p2', { status: 'SKIPPED' });
        expect(tripProgress(done).state).toBe('완료');
        expect(listTrips()).toHaveLength(1);
    });

    it('대체 장소로 바꾸면 원래 장소는 REPLACED 로 남고 새 장소가 바로 뒤에 들어간다', () => {
        const trip = createTrip({ title: 't', travelDate: '2026-12-01', source: 'saved', places });
        const next = replaceStop(trip, 'p1', { id: 'alt', title: '대체', lat: 37.5, lng: 127 }, 'waiting');
        expect(next.stops.map((s) => `${s.id}:${s.status}`)).toEqual(['p1:REPLACED', 'alt:PLANNED', 'p2:PLANNED']);
        expect(next.stops[0]).toMatchObject({ replacedBy: '대체', reason: 'waiting' });
        expect(tripProgress(next).total).toBe(2);
    });
});

describe('광고 자리', () => {
    const partner: AdCreative = { id: 'p', kind: 'PARTNER', adType: 'BANNER', placement: 'MAIN_TOP_BANNER', title: 'P', body: '', href: 'https://example.org', cta: '보기', enabled: true, priority: 1, startsAt: '2026-12-01', endsAt: '2026-12-31', slotId: 7 };

    it('기간 밖·꺼진 광고는 안 나오고, 제휴 광고가 안내보다 먼저 나온다', () => {
        expect(isAdLive(partner, '2026-11-30')).toBe(false);
        expect(isAdLive({ ...partner, enabled: false }, '2026-12-10')).toBe(false);
        expect(pickAd('MAIN_TOP_BANNER', '2026-12-10', [...AD_CREATIVES, partner])?.id).toBe('p');
        expect(pickAd('MAIN_TOP_BANNER', '2027-01-10', [...AD_CREATIVES, partner])?.kind).toBe('HOUSE');
    });

    it('모든 칸에 광고/안내 글자가 붙는다', () => {
        expect(adLabel(partner)).toBe('광고');
        expect(AD_CREATIVES.every((ad) => adLabel(ad) === 'KRIDE 추천')).toBe(true);
    });
});

describe('서버 광고·혜택 모양', () => {
    it('광고주가 KRIDE 면 자체 안내, 아니면 광고 글자이고 노출 기록용 칸 번호를 가진다', () => {
        const base = { slotId: 4, placement: 'MAIN_POPUP' as const, adType: null, title: 't', href: '/x', priority: 0 };
        expect(adLabel(fromServerAd({ ...base, advertiser: 'kride' }))).toBe('KRIDE 추천');
        const partnerAd = fromServerAd({ ...base, advertiser: '호텔' });
        expect(partnerAd).toMatchObject({ kind: 'PARTNER', adType: 'POPUP', slotId: 4, cta: '자세히 보기' });
    });

    it('남은 수량이 0이면 마감', () => {
        const p = { remainingQty: 0 } as Promotion;
        expect(remainingLabel(p)).toBe('마감');
        expect(remainingLabel({ ...p, remainingQty: 1200 })).toBe('남은 1,200개');
    });
});

describe('계정 저장 맞추기', () => {
    const local = { id: 'a', title: 'A', lat: 37.5, lng: 127, savedAt: 0 };

    it('처음 로그인하면 이 브라우저의 하트·여행을 계정으로 올리고 서버 목록으로 맞춘다', async () => {
        writeSavedIds(['a']);
        localStorage.setItem('kride:saved-poi-details', JSON.stringify({ a: local }));
        createTrip({ title: '로컬 여행', travelDate: '2026-12-01', source: 'saved', places: [local] });
        mockedFetch.mockImplementation((url: string, init?: RequestInit) => {
            if (url.endsWith('/sync-status')) return syncStatus();
            if (url.endsWith('/saved-places/import')) {
                expect(JSON.parse(String(init?.body)).places).toEqual([{ id: 'a', title: 'A', lat: 37.5, lng: 127 }]);
                return ok([{ id: 'a', title: 'A', lat: 37.5, lng: 127 }, { id: 'b', title: '다른 기기', lat: 35.1, lng: 129 }]);
            }
            if (url.endsWith('/saved-places')) return ok([{ id: 'a', title: 'A', lat: 37.5, lng: 127 }, { id: 'b', title: '다른 기기', lat: 35.1, lng: 129 }]);
            if (url === '/api/v1/travel/me/trips' && init?.method === 'POST') return ok({ id: 11, title: '로컬 여행', travelDate: '2026-12-01', source: 'saved', stops: [] });
            if (url === '/api/v1/travel/me/trips') return ok([{ id: 7, title: '다른 기기 여행', travelDate: '2026-11-20', source: 'route', stops: [] }]);
            return ok(null);
        });
        await syncAccount('42');
        expect(readSavedPlaces().map((p) => p.id)).toEqual(['a', 'b']);
        expect(listTrips().map((t) => [t.title, t.serverId])).toEqual([['로컬 여행', 11], ['다른 기기 여행', 7]]);
        expect(localStorage.getItem(ACCOUNT_KEY)).toBe('42');
        expect(isAccountSyncOn()).toBe(true);
    });

    it('다른 계정이 로그인하면 앞 사람 것은 올리지 않는다', async () => {
        localStorage.setItem(ACCOUNT_KEY, '1');
        localStorage.setItem('kride:saved-pois', JSON.stringify(['a', 'old-id-only']));
        localStorage.setItem('kride:saved-poi-details', JSON.stringify({ a: local }));
        mockedFetch.mockImplementation((url: string, init?: RequestInit) => {
            if (url.endsWith('/sync-status')) return syncStatus();
            if (url.endsWith('/saved-places/import')) {
                expect(JSON.parse(String(init?.body)).places).toEqual([]);
                return ok([]);
            }
            return ok([]);
        });
        await syncAccount('2');
        expect(readSavedIds()).toEqual([]);
        stopAccountSync();
        expect(readSavedIds()).toEqual([]);
    });

    it('재로그인 시 서버에서 삭제된 장소를 다시 import하지 않는다', async () => {
        writeSavedIds(['a']);
        localStorage.setItem('kride:saved-poi-details', JSON.stringify({ a: local }));
        mockedFetch.mockImplementation((url: string) => url.endsWith('/sync-status') ? syncStatus() : url.includes('/trips') ? ok([]) : ok([local]));
        await syncAccount('1');
        stopAccountSync();
        mockedFetch.mockImplementation((url: string, init?: RequestInit) => {
            if (url.endsWith('/sync-status')) return syncStatus();
            if (url.endsWith('/import')) expect(JSON.parse(String(init?.body)).places).toEqual([]);
            return ok([]);
        });
        await syncAccount('1');
        expect(readSavedIds()).toEqual([]);
    });

    it('맞춘 뒤 여행을 연달아 바꿔도 서버에는 기록이 하나만 생긴다', async () => {
        mockedFetch.mockImplementation((url: string, init?: RequestInit) => {
            if (url.endsWith('/sync-status')) return syncStatus();
            if (url.endsWith('/saved-places/import')) return ok([]);
            if (url === '/api/v1/travel/me/trips' && init?.method === 'POST') return ok({ id: 21, title: 't', travelDate: '2026-12-01', source: 'saved', stops: [] });
            if (url === '/api/v1/travel/me/trips/21') return ok({ id: 21, title: 't', travelDate: '2026-12-01', source: 'saved', stops: [] });
            return ok([]);
        });
        await syncAccount('5');
        mockedFetch.mockClear();
        const trip = createTrip({ title: 't', travelDate: '2026-12-01', source: 'saved', places: [local] });
        updateStop(trip, 'a', { status: 'VISITED' });
        await flush(); await flush(); await flush();
        const calls = mockedFetch.mock.calls.map(([url, init]) => `${init?.method ?? 'GET'} ${url}`);
        expect(calls).toEqual(['POST /api/v1/travel/me/trips', 'PUT /api/v1/travel/me/trips/21']);
        expect(listTrips()[0].serverId).toBe(21);
        saveTrip({ ...listTrips()[0], title: 'x' });
        pushSavedPlace(local);
        await flush();
        // 숫자 savedAt 이 섞이면 서버가 400 으로 거절한다.
        expect(mockedFetch).toHaveBeenCalledWith('/api/v1/travel/me/saved-places', expect.objectContaining({ method: 'PUT', body: JSON.stringify({ id: 'a', title: 'A', lat: 37.5, lng: 127 }) }));
        setTripRemote(null);
    });
    it('lost trip response recovers the same server record without a duplicate local row', async () => {
        const t = createTrip({ title: '여행', travelDate: '2026-12-01', source: 'saved', places: [local] });
        const serverTrip = { id: 88, title: t.title, travelDate: t.travelDate, source: t.source, stops: t.stops };
        mockedFetch.mockImplementation((url: string, init?: RequestInit) => {
            if (url.endsWith('/sync-status')) return syncStatus();
            if (url.endsWith('/me/trips') && init?.method === 'POST') {
                expect(init.headers).toMatchObject({ 'X-Kride-Travel-Trip-Key': t.id });
                return ok(serverTrip);
            }
            if (url.endsWith('/me/trips')) return ok([serverTrip]);
            return ok([]);
        });
        await syncAccount('3');
        expect(listTrips()).toHaveLength(1);
        expect(listTrips()[0].serverId).toBe(88);
    });

    it('old server without protocol 2 never receives private writes', async () => {
        mockedFetch.mockImplementation(() => ok(null));
        await expect(syncAccount('9')).rejects.toThrow('Travel server upgrade required');
        expect(mockedFetch.mock.calls.map(([url]) => url)).toEqual(['/api/v1/travel/me/sync-status']);
    });

});
