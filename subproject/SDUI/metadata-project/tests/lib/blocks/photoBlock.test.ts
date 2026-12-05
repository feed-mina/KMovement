import { SAMPLE_GATE } from '@/lib/blocks/sampleBlocks';
import {
    MAX_KEPT, MAX_PHOTO_FILE_BYTES, PhotoBlockError, checkPhotoFile, fetchPhotoQuota, keepPhotoBlock, listPhotoBlocks,
    photoBlockHttpError, removePhotoBlock, requestPhotoBlock,
} from '@/lib/blocks/photoBlock';
import { selectTravelOwner } from '@/lib/travel/travelStorage';
import { resetAccountSyncForTest } from '@/lib/travel/accountSync';

const mockedFetch = jest.fn();
global.fetch = mockedFetch as unknown as typeof fetch;
const answer = (status: number, body: unknown) => Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) });
const BLOCK = { id: 'photo', name: '작은 집', size: [2, 2, 1], palette: ['#aa3322'], voxels: [[0, 0, 0, 0], [1, 0, 0, 0], [0, 1, 0, 0]] };

beforeEach(() => { localStorage.clear(); mockedFetch.mockReset(); resetAccountSyncForTest(); });

describe('사진 파일 검사', () => {
    it('JPEG · PNG · WEBP 만 받고 너무 큰 파일은 막는다', () => {
        expect(() => checkPhotoFile({ type: 'image/jpeg', size: 1000 })).not.toThrow();
        expect(() => checkPhotoFile({ type: 'image/webp', size: MAX_PHOTO_FILE_BYTES })).not.toThrow();
        expect(() => checkPhotoFile({ type: 'image/gif', size: 1000 })).toThrow(PhotoBlockError);
        expect(() => checkPhotoFile({ type: 'image/png', size: MAX_PHOTO_FILE_BYTES + 1 })).toThrow(PhotoBlockError);
        expect(() => checkPhotoFile({ type: 'image/png', size: 0 })).toThrow(PhotoBlockError);
    });
});

describe('서버 답을 오류로 바꾸기', () => {
    it.each([
        [401, { error: 'x' }, 'login'],
        [403, { detail: '현재 테스트 계정에만 공개된 기능입니다.' }, 'forbidden'],
        [429, { detail: { code: 'daily_limit', message: '오늘 만들 수 있는 횟수(3번)를 모두 썼어요.' } }, 'daily-limit'],
        [429, { detail: { code: 'budget', message: '오늘 AI 사용 한도에 도달했어요.' } }, 'daily-limit'],
        [429, { detail: 'AI 요청이 많습니다.' }, 'busy'],
        [422, { detail: { code: 'refused_person', message: '사람이 주인공인 사진은 블록으로 만들지 않아요.' } }, 'refused'],
        [422, { detail: { code: 'bad_image', message: 'JPEG · PNG · WEBP 사진만 쓸 수 있어요.' } }, 'file'],
        [413, { error: '사진이 너무 큽니다.' }, 'file'],
        [503, { detail: { code: 'not_ready', message: '사진 블록 기능을 준비 중이에요.' } }, 'not-ready'],
        [504, null, 'timeout'],
        [502, { detail: { code: 'bad_model_answer', message: '블록을 만들지 못했어요. 다시 시도해 주세요. (횟수는 줄지 않았어요)' } }, 'failed'],
        [500, 'oops', 'failed'],
    ])('%i → %s', (status, payload, kind) => {
        const error = photoBlockHttpError(status, payload);
        expect(error.kind).toBe(kind);
        expect(error.message.length).toBeGreaterThan(5);
    });

    it('서버가 준 문장이 있으면 그 문장을 보여 준다', () => {
        expect(photoBlockHttpError(422, { detail: { code: 'refused_person', message: '사람 사진은 안 돼요.' } }).message).toBe('사람 사진은 안 돼요.');
        expect(photoBlockHttpError(429, { detail: { code: 'daily_limit' } }).message).toMatch(/내일 다시/);
    });
});

describe('블록 요청', () => {
    it('줄인 사진을 보내고, 받은 블록을 웹 규칙으로 검사해 돌려준다', async () => {
        mockedFetch.mockReturnValue(answer(200, { block: BLOCK, remainingToday: 2, dailyLimit: 3 }));
        const result = await requestPhotoBlock('abc');
        expect(result.model.name).toBe('작은 집');
        expect(result.quota).toEqual({ remainingToday: 2, dailyLimit: 3 });
        const [url, init] = mockedFetch.mock.calls[0];
        expect(url).toBe('/api/kride/block-from-photo');
        expect(init.method).toBe('POST');
        expect(JSON.parse(init.body)).toEqual({ image: 'abc' });
    });

    it('규칙에 맞지 않는 블록은 받지 않는다', async () => {
        mockedFetch.mockReturnValue(answer(200, { block: { ...BLOCK, voxels: [[9, 9, 9, 0]] }, remainingToday: 2, dailyLimit: 3 }));
        await expect(requestPhotoBlock('abc')).rejects.toMatchObject({ kind: 'failed' });
        mockedFetch.mockReturnValue(answer(200, {}));
        await expect(requestPhotoBlock('abc')).rejects.toMatchObject({ kind: 'failed' });
    });

    it('서버 오류와 연결 실패를 구분한다', async () => {
        mockedFetch.mockReturnValue(answer(429, { detail: { code: 'daily_limit', message: '다 썼어요.' } }));
        await expect(requestPhotoBlock('abc')).rejects.toMatchObject({ kind: 'daily-limit', message: '다 썼어요.' });
        mockedFetch.mockRejectedValue(new TypeError('Failed to fetch'));
        await expect(requestPhotoBlock('abc')).rejects.toMatchObject({ kind: 'network' });
    });

    it('남은 횟수를 묻는다', async () => {
        mockedFetch.mockReturnValue(answer(200, { remainingToday: 1, dailyLimit: 3 }));
        expect(await fetchPhotoQuota()).toEqual({ remainingToday: 1, dailyLimit: 3 });
        expect(mockedFetch.mock.calls[0][1].method).toBeUndefined();
        mockedFetch.mockReturnValue(answer(401, { error: '로그인이 필요합니다.' }));
        await expect(fetchPhotoQuota()).rejects.toMatchObject({ kind: 'login' });
        mockedFetch.mockReturnValue(answer(200, { nope: true }));
        await expect(fetchPhotoQuota()).rejects.toMatchObject({ kind: 'failed' });
    });
});

describe('만든 블록 보관', () => {
    it('새것이 앞에 오고 지울 수 있다', () => {
        const a = keepPhotoBlock(SAMPLE_GATE, 100);
        const b = keepPhotoBlock(SAMPLE_GATE, 200);
        expect(listPhotoBlocks().map((x) => x.id)).toEqual([b.id, a.id]);
        expect(listPhotoBlocks()[0].model.id).toBe('photo');
        removePhotoBlock(b.id);
        expect(listPhotoBlocks().map((x) => x.id)).toEqual([a.id]);
    });

    it('12개를 넘으면 가장 오래된 것부터 밀려난다', () => {
        for (let i = 0; i < MAX_KEPT + 3; i++) keepPhotoBlock(SAMPLE_GATE, 1000 + i);
        const kept = listPhotoBlocks();
        expect(kept).toHaveLength(MAX_KEPT);
        expect(kept[0].madeAt).toBe(1000 + MAX_KEPT + 2);
        expect(kept[MAX_KEPT - 1].madeAt).toBe(1003);
    });

    it('망가진 값은 건너뛴다', () => {
        localStorage.setItem('kride:photo-blocks.v1', JSON.stringify([{ id: 'x', madeAt: 1, model: { nope: 1 } }, 'y', { id: 'ok', madeAt: 2, model: SAMPLE_GATE }]));
        expect(listPhotoBlocks().map((x) => x.id)).toEqual(['ok']);
        localStorage.setItem('kride:photo-blocks.v1', '{broken');
        expect(listPhotoBlocks()).toEqual([]);
    });

    it('계정마다 따로 보관한다', () => {
        selectTravelOwner('1');
        keepPhotoBlock(SAMPLE_GATE, 5);
        expect(listPhotoBlocks()).toHaveLength(1);
        selectTravelOwner('2');
        expect(listPhotoBlocks()).toEqual([]);
    });
});
