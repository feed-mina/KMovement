import { matchEntry, normalizeName, toEntry } from '@/lib/travel/visitHoursMatch';

const weekly = { '0': [[600, 1200]] };
const entry = (name: string, lat: number, lon: number, status: 'verified' | 'unverified' = 'unverified') =>
    toEntry({ name, lat, lon, openingHours: { weekly, dateOverrides: {}, note: null, sourceUrl: 'https://example.org' } }, status)!;

describe('운영시간 목록 매칭', () => {
    it('이름의 띄어쓰기·괄호는 무시한다', () => {
        expect(normalizeName('남산 서울타워 (N)')).toBe(normalizeName('남산서울타워N'));
    });

    it('이름이 같으면 300m 안, 이름이 달라도 30m 안이면 같은 장소', () => {
        const entries = [entry('하이브 사옥', 37.5245, 126.9640), entry('다른 가게', 37.6, 127.0)];
        expect(matchEntry(entries, { name: '하이브사옥', lat: 37.526, lon: 126.964 })?.name).toBe('하이브 사옥');
        expect(matchEntry(entries, { name: '전혀 다른 이름', lat: 37.5246, lon: 126.9640 })?.name).toBe('하이브 사옥');
        expect(matchEntry(entries, { name: '전혀 다른 이름', lat: 37.53, lon: 126.964 })).toBeUndefined();
    });

    it('같은 자리에 검수 완료 행이 있으면 그 행을 쓴다', () => {
        const entries = [entry('카페', 37.5, 127.0, 'unverified'), entry('카페', 37.5, 127.0, 'verified')];
        expect(matchEntry(entries, { name: '카페', lat: 37.5, lon: 127.0 })?.hours.status).toBe('verified');
    });

    it('운영시간이 없는 행은 버린다', () => {
        expect(toEntry({ name: 'x', lat: 1, lon: 1 }, 'verified')).toBeNull();
    });
});
