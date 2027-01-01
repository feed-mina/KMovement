import { courseDays, summarize, tourStops } from '../course/courseStops';

// 강남 근처 10곳 + 멀리 흩어진 3곳.
const near = Array.from({ length: 10 }, (_, i) => ({ contentId: `n${i}`, title: `가까운 ${i}`, mapX: 127.02 + i * 0.003, mapY: 37.5 + (i % 3) * 0.002 }));
const far = [
  { contentId: 'f1', title: '인천', mapX: 126.6, mapY: 37.45 },
  { contentId: 'f2', title: '수원', mapX: 127.0, mapY: 37.26 },
  { contentId: 'f3', title: '의정부', mapX: 127.03, mapY: 37.74 },
];
const rows = [far[0], ...near.slice(0, 5), far[1], ...near.slice(5), far[2]];

describe('기본 코스 기간', () => {
  it('당일치기는 가까이 모인 5곳, 1박2일은 10곳을 5곳씩 이틀로', () => {
    expect(courseDays('당일치기')).toBe(1);
    expect(courseDays('1박2일')).toBe(2);
    const day = tourStops(rows, 1);
    expect(day).toHaveLength(5);
    expect(day.every((s) => s.day === 1 && s.id.startsWith('n'))).toBe(true);
    const two = tourStops(rows, 2);
    expect(two.filter((s) => s.day === 1)).toHaveLength(5);
    expect(two.filter((s) => s.day === 2)).toHaveLength(5);
    expect(two.some((s) => s.id.startsWith('f'))).toBe(false);
  });

  it('날과 날 사이는 이동 거리에 넣지 않는다', () => {
    const stops = [
      { id: 'a', name: 'a', lat: 37.5, lng: 127.0, day: 1 },
      { id: 'b', name: 'b', lat: 37.5, lng: 127.01, day: 1 },
      { id: 'c', name: 'c', lat: 35.1, lng: 129.0, day: 2 },
    ];
    expect(summarize(stops).km).toBeLessThan(2);
  });
});
