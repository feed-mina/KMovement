import { BLOCK_SETS, blockShape, findBlockPlace, findBlockSet, placeRegion } from '@/lib/blocks/blockCatalog';
import { PLACE_BLOCKS } from '@/lib/blocks/placeBlocks';
import { parseBlockModel } from '@/lib/blocks/blockModel';
import { collectBlock, listCollected, mergeCollected, replaceCollected, setBlockRemote, setProgress, slotInfo, visitedPlaceKeys, type CollectedBlock } from '@/lib/blocks/blockBook';
import { COLLECT_RADIUS_M, LOCATION_FRESH_MS, distanceMeters, formatDistance, readBlockLocation, type BlockLocation } from '@/lib/blocks/blockLocation';
import { createTrip, updateStop } from '@/lib/travel/trips';
import { resetAccountSyncForTest, syncAccount } from '@/lib/travel/accountSync';
import { selectTravelOwner } from '@/lib/travel/travelStorage';

const mockedFetch = jest.fn();
global.fetch = mockedFetch as unknown as typeof fetch;
const ok = (data: unknown) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ data }) });
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const SET = BLOCK_SETS[0];
const [FIRST, SECOND] = SET.places;
const NOW = 1_800_000_000_000;
/** 위치를 못 쓰는 기기: 방문 체크로 대신 받는다. */
const NO_GPS: BlockLocation = { status: 'denied' };
/** 장소에서 북쪽으로 meters 만큼 떨어진 곳에 서 있다. */
const standing = (place: { lat: number; lng: number }, meters: number, at = NOW): BlockLocation =>
    ({ status: 'ok', lat: place.lat + meters / 111_195, lng: place.lng, accuracy: 10, at });

function visit(...places: Array<{ placeKey: string; title: string; lat: number; lng: number }>) {
    const trip = createTrip({ title: '서울', travelDate: '2026-12-05', source: 'saved', places: places.map((p) => ({ id: p.placeKey, title: p.title, lat: p.lat, lng: p.lng, savedAt: 0 })) });
    return places.reduce((current, p) => updateStop(current, p.placeKey, { status: 'VISITED' }), trip);
}

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); mockedFetch.mockReset(); resetAccountSyncForTest(); });

describe('도감 자료', () => {
    it('모든 블록 모양이 규칙에 맞고 겹치는 칸이 없다', () => {
        for (const block of Object.values(PLACE_BLOCKS)) {
            const parsed = parseBlockModel(block);
            expect(parsed).not.toBeNull();
            expect(parsed?.voxels).toHaveLength(block.voxels.length);
        }
    });

    it('첫 묶음은 9곳이고, 장소마다 있는 블록 모양과 올바른 좌표를 가리킨다', () => {
        expect(SET.places).toHaveLength(9);
        expect(new Set(SET.places.map((p) => p.placeKey)).size).toBe(9);
        for (const place of SET.places) {
            expect(blockShape(place.blockId)?.id).toBe(place.blockId);
            expect(place.placeKey).toMatch(/^kride-media-\d+$/);
            expect(place.lat).toBeGreaterThan(37.4);
            expect(place.lat).toBeLessThan(37.7);
            expect(place.lng).toBeGreaterThan(126.7);
            expect(place.lng).toBeLessThan(127.2);
        }
        expect(findBlockPlace(FIRST.placeKey)?.title).toBe('북악팔각정');
        expect(findBlockPlace('nowhere')).toBeUndefined();
    });
});

describe('아티스트별 묶음', () => {
    const ARTISTS = BLOCK_SETS.slice(1);
    const ALL = BLOCK_SETS.flatMap((set) => set.places);

    it('기본 묶음은 맨 앞에 그대로 있고 아티스트별 묶음이 뒤에 이어진다', () => {
        expect(SET.id).toBe('bts-seoul-outdoor');
        expect(SET.artist).toBeUndefined();
        // 이미 받은 기록이 이 번호와 모양으로 저장돼 있다. 바뀌면 받은 블록이 도감에서 사라진다.
        expect(SET.places.map((p) => [p.placeKey, p.blockId])).toEqual([
            ['kride-media-3747', 'pavilion'], ['kride-media-3750', 'gate'], ['kride-media-3742', 'tree'],
            ['kride-media-3736', 'bridge'], ['kride-media-3746', 'mountain'], ['kride-media-3727', 'train'],
            ['kride-media-3728', 'museum'], ['kride-media-3731', 'park'], ['kride-media-3749', 'house'],
        ]);
        expect(ARTISTS.map((set) => [set.artist, set.places.length])).toEqual([
            ['방탄소년단', 42], ['블랙핑크', 12], ['레드벨벳', 5], ['엑소', 3], ['세븐틴', 3], ['에이티즈', 1],
            ['(여자)아이들', 1], ['데이식스', 1], ['있지', 1], ['NCT', 1], ['지드래곤', 1],
        ]);
    });

    it('한 장소는 도감 전체에서 한 번만 나오고, 있는 모양과 우리나라 안의 좌표를 가리킨다', () => {
        expect(new Set(ALL.map((p) => p.placeKey)).size).toBe(ALL.length);
        expect(new Set(BLOCK_SETS.map((set) => set.id)).size).toBe(BLOCK_SETS.length);
        for (const place of ALL) {
            expect(place.placeKey).toMatch(/^kride-media-\d+$/);
            expect(blockShape(place.blockId)?.id).toBe(place.blockId);
            expect(place.title.trim()).not.toBe('');
            expect(place.lat).toBeGreaterThan(33);
            expect(place.lat).toBeLessThan(38.7);
            expect(place.lng).toBeGreaterThan(125.9);
            expect(place.lng).toBeLessThan(129.7);
        }
    });

    it('아티스트별 묶음의 장소도 같은 규칙으로 받고, 기본 묶음의 채움률은 바뀌지 않는다', () => {
        const place = ARTISTS[1].places[0];
        expect(findBlockSet(place.placeKey)?.artist).toBe('블랙핑크');
        collectBlock(FIRST.placeKey, standing(FIRST, 20), NOW);
        expect(collectBlock(place.placeKey, standing(place, 160), NOW)).toBeNull();
        expect(collectBlock(place.placeKey, standing(place, 140), NOW)?.proof).toBe('location');
        expect(setProgress(SET, listCollected())).toEqual({ got: 1, total: 9, percent: 11 });
        expect(setProgress(ARTISTS[1], listCollected())).toEqual({ got: 1, total: 12, percent: 8 });
    });

    it('주소에서 지역만 짧게 뽑는다', () => {
        expect(placeRegion('강원도 강릉시 주문진읍 동해대로')).toBe('강원 강릉');
        expect(placeRegion('서울특별시 중구 퇴계로 166')).toBe('서울 중구');
        expect(placeRegion('전라북도 완주군 소양면')).toBe('전북 완주');
        expect(placeRegion('제주특별자치도 서귀포시 예래로')).toBe('제주 서귀포');
    });
});

describe('위치로 받기 (3단계)', () => {
    it('반경은 150m다', () => { expect(COLLECT_RADIUS_M).toBe(150); });

    it('거리를 미터로 재고 읽기 좋게 적는다', () => {
        expect(distanceMeters(FIRST, FIRST)).toBe(0);
        expect(Math.round(distanceMeters(FIRST, { lat: FIRST.lat + 100 / 111_195, lng: FIRST.lng }))).toBe(100);
        expect(formatDistance(4)).toBe('약 10m');
        expect(formatDistance(148)).toBe('약 150m');
        expect(formatDistance(3240)).toBe('약 3.2km');
        expect(formatDistance(24_600)).toBe('약 25km');
    });

    it('성지 150m 안이면 방문 체크가 없어도 받을 수 있고 위치 확인으로 남는다', () => {
        const here = standing(FIRST, 140);
        expect(slotInfo(FIRST, [], new Set(), here, NOW)).toEqual({ state: 'available', proof: 'location' });
        expect(collectBlock(FIRST.placeKey, here, NOW)).toEqual({ placeKey: FIRST.placeKey, blockId: 'pavilion', title: '북악팔각정', collectedAt: NOW, proof: 'location' });
        expect(slotInfo(FIRST, listCollected(), new Set(), here, NOW)).toEqual({ state: 'collected' });
        expect(setProgress(SET, listCollected())).toEqual({ got: 1, total: 9, percent: 11 });
    });

    it('150m 밖이면 방문 체크가 있어도 잠기고 거리를 알려 준다', () => {
        visit(FIRST);
        const away = standing(FIRST, 160);
        const slot = slotInfo(FIRST, [], visitedPlaceKeys(), away, NOW);
        expect(slot.state).toBe('locked');
        expect(Math.round((slot as { distanceM: number }).distanceM)).toBe(160);
        expect(collectBlock(FIRST.placeKey, away, NOW)).toBeNull();
        expect(listCollected()).toEqual([]);
    });

    it('위치를 아직 확인하지 않았으면 방문 체크가 있어도 잠긴다', () => {
        visit(FIRST);
        expect(slotInfo(FIRST, [], visitedPlaceKeys(), { status: 'idle' }, NOW)).toEqual({ state: 'locked' });
        expect(slotInfo(FIRST, [], visitedPlaceKeys(), { status: 'asking' }, NOW)).toEqual({ state: 'locked' });
        expect(collectBlock(FIRST.placeKey, { status: 'idle' }, NOW)).toBeNull();
    });

    it('확인한 지 5분이 넘은 위치로는 받을 수 없다', () => {
        const old = standing(FIRST, 0, NOW - LOCATION_FRESH_MS - 1);
        expect(slotInfo(FIRST, [], new Set(), old, NOW)).toEqual({ state: 'locked' });
        expect(collectBlock(FIRST.placeKey, old, NOW)).toBeNull();
        expect(collectBlock(FIRST.placeKey, standing(FIRST, 0, NOW - LOCATION_FRESH_MS), NOW)?.proof).toBe('location');
    });

    it.each<BlockLocation>([{ status: 'denied' }, { status: 'unavailable' }, { status: 'imprecise', accuracy: 900 }])(
        '위치를 못 쓰면(%o) 방문 체크로 대신 받고 위치 확인 안 됨으로 남는다', (location) => {
            expect(slotInfo(FIRST, [], visitedPlaceKeys(), location, NOW)).toEqual({ state: 'locked' });
            expect(collectBlock(FIRST.placeKey, location, NOW)).toBeNull();
            visit(FIRST);
            expect(slotInfo(FIRST, [], visitedPlaceKeys(), location, NOW)).toEqual({ state: 'available', proof: 'visit' });
            expect(collectBlock(FIRST.placeKey, location, NOW)?.proof).toBe('visit');
        });
});

describe('기기에 위치 묻기', () => {
    const original = Object.getOwnPropertyDescriptor(navigator, 'geolocation');
    const install = (getCurrentPosition: unknown) => Object.defineProperty(navigator, 'geolocation', { configurable: true, value: getCurrentPosition ? { getCurrentPosition } : undefined });
    afterEach(() => { if (original) Object.defineProperty(navigator, 'geolocation', original); else delete (navigator as unknown as Record<string, unknown>).geolocation; });

    it('정확한 위치는 그대로 돌려준다', async () => {
        install((done: (p: unknown) => void) => done({ coords: { latitude: 37.5, longitude: 127, accuracy: 12.4 } }));
        expect(await readBlockLocation(() => NOW)).toEqual({ status: 'ok', lat: 37.5, lng: 127, accuracy: 12, at: NOW });
    });

    it('오차가 150m보다 크면 믿지 않는다', async () => {
        install((done: (p: unknown) => void) => done({ coords: { latitude: 37.5, longitude: 127, accuracy: 2400 } }));
        expect(await readBlockLocation()).toEqual({ status: 'imprecise', accuracy: 2400 });
    });

    it('거절 · 실패 · 위치 기능이 없는 기기를 구분한다', async () => {
        install((_: unknown, fail: (e: unknown) => void) => fail({ code: 1 }));
        expect(await readBlockLocation()).toEqual({ status: 'denied' });
        install((_: unknown, fail: (e: unknown) => void) => fail({ code: 3 }));
        expect(await readBlockLocation()).toEqual({ status: 'unavailable' });
        install(null);
        expect(await readBlockLocation()).toEqual({ status: 'unavailable' });
    });
});

describe('블록 받기', () => {
    it('도감에 없는 장소는 그곳에 있어도 받을 수 없다', () => {
        visit({ placeKey: 'kride-media-1', title: '다른 곳', lat: 37.5, lng: 127 });
        expect(collectBlock('kride-media-1', NO_GPS)).toBeNull();
        expect(collectBlock('kride-media-1', standing({ lat: 37.5, lng: 127 }, 0), NOW)).toBeNull();
    });

    it('두 번 받아도 처음 받은 기록이 그대로다', () => {
        visit(FIRST);
        collectBlock(FIRST.placeKey, NO_GPS, 1_800_000_000_000);
        expect(collectBlock(FIRST.placeKey, NO_GPS, 1_900_000_000_000)?.collectedAt).toBe(1_800_000_000_000);
        expect(listCollected()).toHaveLength(1);
    });

    it('합칠 때 같은 장소는 먼저 받은 것을 남기고 받은 순서로 늘어놓는다', () => {
        const a: CollectedBlock = { placeKey: 'p1', blockId: 'gate', title: '가', collectedAt: 200, proof: 'visit' };
        const b: CollectedBlock = { placeKey: 'p1', blockId: 'gate', title: '가', collectedAt: 100, proof: 'visit' };
        const c: CollectedBlock = { placeKey: 'p0', blockId: 'tree', title: '나', collectedAt: 150, proof: 'location' };
        expect(mergeCollected([a], [b, c])).toEqual([b, c]);
    });

    it('합칠 때 한쪽이라도 위치로 확인했으면 그 표시가 남는다', () => {
        const mine: CollectedBlock = { placeKey: 'p1', blockId: 'gate', title: '가', collectedAt: 100, proof: 'location' };
        const fromOldServer: CollectedBlock = { placeKey: 'p1', blockId: 'gate', title: '가', collectedAt: 100, proof: 'visit' };
        expect(mergeCollected([fromOldServer], [mine])).toEqual([mine]);
        expect(mergeCollected([mine], [fromOldServer])).toEqual([mine]);
    });

    it('3단계 전에 받아 확인 표시가 없는 블록은 방문 체크로 본다', () => {
        localStorage.setItem('kride:block-book.v1', JSON.stringify([{ placeKey: 'p2', blockId: 'gate', title: '가', collectedAt: 5 }]));
        expect(listCollected()).toEqual([{ placeKey: 'p2', blockId: 'gate', title: '가', collectedAt: 5, proof: 'visit' }]);
    });

    it('망가진 저장 값은 건너뛴다', () => {
        localStorage.setItem('kride:block-book.v1', JSON.stringify([{ placeKey: 'p1' }, 'x', { placeKey: 'p2', blockId: 'gate', title: '가', collectedAt: 5 }]));
        expect(listCollected().map((b) => b.placeKey)).toEqual(['p2']);
        localStorage.setItem('kride:block-book.v1', '{broken');
        expect(listCollected()).toEqual([]);
    });

    it('받은 블록은 계정마다 따로 보관한다', () => {
        selectTravelOwner('1');
        replaceCollected([{ placeKey: FIRST.placeKey, blockId: 'pavilion', title: '북악팔각정', collectedAt: 10, proof: 'location' }]);
        expect(listCollected()).toHaveLength(1);
        selectTravelOwner('2');
        expect(listCollected()).toEqual([]);
    });
});

describe('계정과 맞추기', () => {
    const answer = (blockHandler: (init?: RequestInit) => Promise<unknown>) => (url: string, init?: RequestInit) => {
        if (url.endsWith('/sync-status')) return ok({ protocol: 2 });
        if (url.includes('/block-souvenirs')) return blockHandler(init);
        return ok([]);
    };

    it('이 기기에서 받은 블록을 올리고, 서버에 있던 블록과 합쳐 보여 준다', async () => {
        selectTravelOwner('42');
        collectBlock(FIRST.placeKey, standing(FIRST, 20), NOW);
        const uploads: unknown[] = [];
        mockedFetch.mockImplementation(answer((init) => {
            uploads.push(JSON.parse(String(init?.body)));
            return ok([
                { placeKey: FIRST.placeKey, blockId: 'pavilion', title: '북악팔각정', collectedAtMs: 1_800_000_000_000, verifiedBy: 'LOCATION' },
                { placeKey: SECOND.placeKey, blockId: 'gate', title: '조계사', collectedAtMs: 1_700_000_000_000, verifiedBy: 'VISIT_CHECK' },
            ]);
        }));

        await syncAccount('42');
        await flush();

        expect(uploads).toEqual([{ souvenirs: [{ placeKey: FIRST.placeKey, blockId: 'pavilion', title: '북악팔각정', collectedAtMs: 1_800_000_000_000, verifiedBy: 'LOCATION' }] }]);
        expect(listCollected().map((b) => [b.placeKey, b.proof])).toEqual([[SECOND.placeKey, 'visit'], [FIRST.placeKey, 'location']]);
    });

    it('확인 표시를 모르는 옛 서버와 맞춰도 위치 확인 표시가 지워지지 않는다', async () => {
        selectTravelOwner('42');
        collectBlock(FIRST.placeKey, standing(FIRST, 20), NOW);
        mockedFetch.mockImplementation(answer(() => ok([{ placeKey: FIRST.placeKey, blockId: 'pavilion', title: '북악팔각정', collectedAtMs: NOW }])));

        await syncAccount('42');
        await flush();

        expect(listCollected()).toEqual([{ placeKey: FIRST.placeKey, blockId: 'pavilion', title: '북악팔각정', collectedAt: NOW, proof: 'location' }]);
    });

    it('서버가 블록 주소를 아직 모르거나 실패해도 여행 맞추기는 끝나고 이 기기의 블록은 남는다', async () => {
        selectTravelOwner('42');
        visit(FIRST);
        collectBlock(FIRST.placeKey, NO_GPS, 1_800_000_000_000);
        mockedFetch.mockImplementation(answer(() => Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve({ message: 'Not Found' }) })));

        await expect(syncAccount('42')).resolves.toBeUndefined();
        await flush();

        expect(listCollected().map((b) => b.placeKey)).toEqual([FIRST.placeKey]);
    });

    it('맞춘 뒤에 받은 블록은 바로 서버에도 올린다', async () => {
        const uploads: Array<{ souvenirs: unknown[] }> = [];
        mockedFetch.mockImplementation(answer((init) => { uploads.push(JSON.parse(String(init?.body))); return ok([]); }));
        await syncAccount('42');
        await flush();
        uploads.length = 0;

        visit(SECOND);
        collectBlock(SECOND.placeKey, NO_GPS, 1_800_000_000_000);
        await flush();

        expect(uploads).toEqual([{ souvenirs: [{ placeKey: SECOND.placeKey, blockId: 'gate', title: '조계사', collectedAtMs: 1_800_000_000_000, verifiedBy: 'VISIT_CHECK' }] }]);
    });

    it('맞추기 전(손님)에는 서버에 올리지 않는다', () => {
        setBlockRemote(null);
        visit(FIRST);
        collectBlock(FIRST.placeKey, NO_GPS);
        expect(mockedFetch).not.toHaveBeenCalled();
    });
});
