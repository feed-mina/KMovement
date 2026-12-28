// 웹 metadata-project/tests/lib/travel/savedCourse.test.ts 와 같은 값. 앱의 순서와 도착 시각이 웹과 같은지 지킨다.
import { buildCourse, checkArrival, countConflicts, formatIntervals, intervalsOn, orderPlaces, weekdayIndex, type SavedPlace, type VisitHours } from '../course/savedCourse';

const place = (id: string, lat: number, lng: number): SavedPlace => ({ id, title: id, lat, lng });
const allWeek = (iv: number[][]): Record<string, number[][]> => Object.fromEntries(Array.from({ length: 7 }, (_, d) => [String(d), iv]));
const hours = (weekly: Record<string, number[][]>, extra: Partial<VisitHours> = {}): VisitHours => ({ status: 'unverified', weekly, ...extra });

describe('저장 장소 코스 (여행 운영 1단계)', () => {
    it('요일 번호는 월요일=0 (서버 recommendation_policy 와 같다)', () => {
        expect(weekdayIndex('2026-11-30')).toBe(0); // 월
        expect(weekdayIndex('2026-12-06')).toBe(6); // 일
    });

    it('특정일 예외가 요일 시간보다 먼저고, 형식이 틀리면 모름', () => {
        const h = hours(allWeek([[600, 1200]]), { dateOverrides: { '2026-12-01': [] } });
        expect(intervalsOn(h, '2026-12-01')).toEqual([]);
        expect(intervalsOn(h, '2026-12-02')).toEqual([[600, 1200]]);
        expect(intervalsOn(hours({ '0': [[900, 100]] }), '2026-11-30')).toBeUndefined();
        expect(intervalsOn(undefined, '2026-11-30')).toBeUndefined();
    });

    it('도착 시각 판정: 영업 중 / 2시간 안에 열면 기다림 / 닫음 / 휴무 / 모름', () => {
        expect(checkArrival([[600, 1200]], 660, 60)).toEqual({ status: 'open', start: 660 });
        expect(checkArrival([[600, 1200]], 540, 60)).toEqual({ status: 'wait', start: 600 });
        expect(checkArrival([[600, 1200]], 1230, 60).status).toBe('closed-time');
        expect(checkArrival([], 600, 60).status).toBe('closed-day');
        expect(checkArrival(undefined, 600, 60).status).toBe('unknown');
    });

    it('가장 일찍 여는 곳부터 시작해 가까운 순서로 잇고, 휴무인 곳은 맨 뒤로 보낸다', () => {
        const a = place('A', 37.55, 126.98);
        const b = place('B', 37.551, 126.981);
        const c = place('C', 37.6, 127.05);
        const d = place('D', 37.552, 126.982);
        const byId = {
            A: hours(allWeek([[660, 1200]])),
            B: hours(allWeek([[540, 1200]])),
            C: hours(allWeek([[600, 1300]])),
            D: hours(allWeek([])),
        };
        expect(orderPlaces([a, b, c, d], byId, '2026-12-01').map((p) => p.id)).toEqual(['B', 'A', 'C', 'D']);
    });

    it('코스 시간표를 만들고 부딪힌 장소 수를 센다', () => {
        const a = place('A', 37.55, 126.98);
        const b = place('B', 37.56, 126.99);
        const stops = buildCourse([a, b], { A: hours(allWeek([[600, 1320]])), B: hours(allWeek([[600, 690]])) }, '2026-12-01', 600);
        expect(stops[0]).toMatchObject({ arrive: 600, status: 'open' });
        expect(stops[0].legMinutes).toBeGreaterThanOrEqual(5);
        expect(stops[1].status).toBe('closed-time'); // 11:00 넘어 도착하면 11:30 마감 전에 30분을 못 머문다
        expect(countConflicts(stops)).toBe(1);
        expect(formatIntervals([[0, 1440]])).toBe('24시간');
        expect(formatIntervals([])).toBe('휴무');
        expect(formatIntervals([[600, 1320]])).toBe('10:00~22:00');
    });
});
