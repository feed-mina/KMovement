import { BLOCK_SETS, blockShape, findBlockPlace } from '@/lib/blocks/blockCatalog';
import { PLACE_BLOCKS } from '@/lib/blocks/placeBlocks';
import { parseBlockModel } from '@/lib/blocks/blockModel';
import { collectBlock, listCollected, mergeCollected, replaceCollected, setBlockRemote, setProgress, slotState, visitedPlaceKeys, type CollectedBlock } from '@/lib/blocks/blockBook';
import { createTrip, updateStop } from '@/lib/travel/trips';
import { resetAccountSyncForTest, syncAccount } from '@/lib/travel/accountSync';
import { selectTravelOwner } from '@/lib/travel/travelStorage';

const mockedFetch = jest.fn();
global.fetch = mockedFetch as unknown as typeof fetch;
const ok = (data: unknown) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ data }) });
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const SET = BLOCK_SETS[0];
const [FIRST, SECOND] = SET.places;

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

describe('블록 받기', () => {
    it('방문 표시가 없으면 받을 수 없다', () => {
        expect(slotState(FIRST, listCollected(), visitedPlaceKeys())).toBe('locked');
        expect(collectBlock(FIRST.placeKey)).toBeNull();
        expect(listCollected()).toEqual([]);
    });

    it('도감에 없는 장소는 방문했어도 받을 수 없다', () => {
        visit({ placeKey: 'kride-media-1', title: '다른 곳', lat: 37.5, lng: 127 });
        expect(collectBlock('kride-media-1')).toBeNull();
    });

    it('방문 표시한 성지의 블록을 받으면 도감에 남는다', () => {
        visit(FIRST);
        expect(slotState(FIRST, listCollected(), visitedPlaceKeys())).toBe('available');
        const got = collectBlock(FIRST.placeKey, 1_800_000_000_000);
        expect(got).toEqual({ placeKey: FIRST.placeKey, blockId: 'pavilion', title: '북악팔각정', collectedAt: 1_800_000_000_000 });
        expect(slotState(FIRST, listCollected(), visitedPlaceKeys())).toBe('collected');
        expect(setProgress(SET, listCollected())).toEqual({ got: 1, total: 9, percent: 11 });
    });

    it('두 번 받아도 처음 받은 기록이 그대로다', () => {
        visit(FIRST);
        collectBlock(FIRST.placeKey, 1_800_000_000_000);
        expect(collectBlock(FIRST.placeKey, 1_900_000_000_000)?.collectedAt).toBe(1_800_000_000_000);
        expect(listCollected()).toHaveLength(1);
    });

    it('합칠 때 같은 장소는 먼저 받은 것을 남기고 받은 순서로 늘어놓는다', () => {
        const a: CollectedBlock = { placeKey: 'p1', blockId: 'gate', title: '가', collectedAt: 200 };
        const b: CollectedBlock = { placeKey: 'p1', blockId: 'gate', title: '가', collectedAt: 100 };
        const c: CollectedBlock = { placeKey: 'p0', blockId: 'tree', title: '나', collectedAt: 150 };
        expect(mergeCollected([a], [b, c])).toEqual([b, c]);
    });

    it('망가진 저장 값은 건너뛴다', () => {
        localStorage.setItem('kride:block-book.v1', JSON.stringify([{ placeKey: 'p1' }, 'x', { placeKey: 'p2', blockId: 'gate', title: '가', collectedAt: 5 }]));
        expect(listCollected().map((b) => b.placeKey)).toEqual(['p2']);
        localStorage.setItem('kride:block-book.v1', '{broken');
        expect(listCollected()).toEqual([]);
    });

    it('받은 블록은 계정마다 따로 보관한다', () => {
        selectTravelOwner('1');
        replaceCollected([{ placeKey: FIRST.placeKey, blockId: 'pavilion', title: '북악팔각정', collectedAt: 10 }]);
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
        visit(FIRST);
        collectBlock(FIRST.placeKey, 1_800_000_000_000);
        const uploads: unknown[] = [];
        mockedFetch.mockImplementation(answer((init) => {
            uploads.push(JSON.parse(String(init?.body)));
            return ok([
                { placeKey: FIRST.placeKey, blockId: 'pavilion', title: '북악팔각정', collectedAtMs: 1_800_000_000_000 },
                { placeKey: SECOND.placeKey, blockId: 'gate', title: '조계사', collectedAtMs: 1_700_000_000_000 },
            ]);
        }));

        await syncAccount('42');
        await flush();

        expect(uploads).toEqual([{ souvenirs: [{ placeKey: FIRST.placeKey, blockId: 'pavilion', title: '북악팔각정', collectedAtMs: 1_800_000_000_000 }] }]);
        expect(listCollected().map((b) => b.placeKey)).toEqual([SECOND.placeKey, FIRST.placeKey]);
    });

    it('서버가 블록 주소를 아직 모르거나 실패해도 여행 맞추기는 끝나고 이 기기의 블록은 남는다', async () => {
        selectTravelOwner('42');
        visit(FIRST);
        collectBlock(FIRST.placeKey, 1_800_000_000_000);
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
        collectBlock(SECOND.placeKey, 1_800_000_000_000);
        await flush();

        expect(uploads).toEqual([{ souvenirs: [{ placeKey: SECOND.placeKey, blockId: 'gate', title: '조계사', collectedAtMs: 1_800_000_000_000 }] }]);
    });

    it('맞추기 전(손님)에는 서버에 올리지 않는다', () => {
        setBlockRemote(null);
        visit(FIRST);
        collectBlock(FIRST.placeKey);
        expect(mockedFetch).not.toHaveBeenCalled();
    });
});
