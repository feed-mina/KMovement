import {
    areaOf, coverOf, COVERS, dayRange, dday, detailLines, groupShows, isHttps, koreaToday, monthsOf, nextRound, parseShowFacts, posterLines, posterWidth,
    priceFrom, priceRange, readAllRows, roundTimes, shortName, showLine, sourceKind, weekdayRange, weekOf, type ShowRow,
} from '@/lib/kpop/concerts';

const DESCRIPTION = '무대 EXO-KASE (엑소 유닛, 카이·세훈) / 시작 19:00 / 가격 143,000~165,000원 / 나이 만 7세 이상 / 예매처 멜론티켓 https://ticket.melon.com/a / 해외 예매 https://tkglobal.melon.com/a / 예매 열림 선예매 2027-01-11 20:00 / 확인처 공식 공지 / 확인한 날 2027-01-01 / 구분: 콘서트';
const row = (id: number, date: string, extra: Partial<ShowRow> = {}): ShowRow => ({
    id, date, artistId: 1, artistNameKo: '태연(Taeyeon)', titleKo: 'TAEYEON CONCERT', region: '서울', venue: 'KSPO DOME', ...extra,
});

describe('확인한 곳의 종류', () => {
    test.each([
        ['https://weverse.io/a', 'official'],
        ['https://ticket.yes24.com/Perf/1', 'seller'],
        ['https://www.kopis.or.kr/a', 'public'],
        ['https://kpop.fandom.com/wiki/A', 'reference'],
        ['https://weverse.io.example.com/a', 'reference'],
        ['https://notjype.com/a', 'reference'],
    ])('%s 는 %s', (url, kind) => expect(sourceKind(url)).toBe(kind));
    test('사람이 적은 확인처를 먼저 믿고, 주소가 없거나 http 면 링크가 아니다', () => {
        expect(sourceKind('https://blog.example.com/a', '확인처 공식 공지')).toBe('official');
        expect(sourceKind(null)).toBeUndefined();
        expect(isHttps('http://weverse.io/a')).toBe(false);
        expect(isHttps('javascript:alert(1)')).toBe(false);
    });
});

describe('설명에 적힌 값', () => {
    test('시간·가격·무대·예매를 읽는다', () => {
        expect(parseShowFacts(DESCRIPTION)).toEqual({
            time: '19:00', priceMin: 143000, priceMax: 165000, age: '만 7세 이상', act: 'EXO-KASE', actNote: '엑소 유닛, 카이·세훈',
            seller: '멜론티켓', ticketUrl: 'https://ticket.melon.com/a', globalUrl: 'https://tkglobal.melon.com/a', checkedOn: '2027-01-01',
            opens: [{ label: '선예매', date: '2027-01-11', time: '20:00' }],
        });
    });
    test('모르는 값은 지어내지 않는다', () => {
        expect(parseShowFacts('팬 투어 소개 글')).toMatchObject({ time: undefined, priceMin: undefined, opens: [] });
        expect(parseShowFacts('시작 25:00').time).toBeUndefined();
        expect(priceFrom({})).toBe('가격 확인 중');
        expect(showLine(null)).toBe('');
    });
    test('목록과 상세에 적는 말', () => {
        expect(showLine(DESCRIPTION)).toBe('19:00 시작 · 143,000원부터 · 1월 1일 확인');
        expect(showLine(DESCRIPTION, 'en')).toBe('Starts 7:00 PM · from KRW 143,000 · Checked Jan 1');
        expect(priceRange({ priceMin: 143000, priceMax: 165000 })).toBe('143,000~165,000원');
        expect(priceFrom({ priceMin: 77000, priceMax: 77000 })).toBe('77,000원');
        expect(detailLines(DESCRIPTION)).toContain('예매처 멜론티켓');
        expect(detailLines(DESCRIPTION).join()).not.toContain('https://');
        expect(detailLines('팬 투어 소개 글')).toEqual(['팬 투어 소개 글']);
    });
});

describe('회차 묶기', () => {
    test('같은 공연은 한 건, 같은 날 두 번이면 시간 순서', () => {
        const shows = groupShows([
            row(12, '2027-01-16', { titleKo: 'TAEYEON CONCERT (20:00)', description: '시작 20:00' }),
            row(11, '2027-01-16', { titleKo: 'TAEYEON CONCERT (16:00)', description: '시작 16:00' }),
            row(10, '2027-01-15', { description: '시작 19:00', followed: true }),
            row(20, '2027-01-10', { titleKo: '다른 공연' }),
            row(30, '날짜 없음'),
        ]);
        expect(shows.map((show) => show.id)).toEqual([20, 10]);
        expect(shows[1].rounds.map((round) => round.id)).toEqual([10, 11, 12]);
        expect(shows[1]).toMatchObject({ artist: '태연', nameEn: 'Taeyeon', followed: true });
        expect(roundTimes(shows[1].rounds)).toBe('금 19:00, 토 16:00, 토 20:00');
        expect(roundTimes(shows[0].rounds)).toBe('일 시간 확인 중');
    });
    test('멤버·유닛 무대는 그 이름을 쓴다', () => {
        expect(groupShows([row(1, '2027-01-15', { artistNameKo: '엑소(EXO)', description: DESCRIPTION })])[0]).toMatchObject({ artist: '엑소', name: 'EXO-KASE', nameEn: 'EXO-KASE' });
        expect(shortName('(여자)아이들')).toBe('(여자)아이들');
    });
});

describe('날짜', () => {
    const days = (...dates: string[]) => dates.map((date, id) => ({ id, date }));
    test('이어진 날과 떨어진 날', () => {
        expect(dayRange(days('2027-01-15', '2027-01-16', '2027-01-17'))).toBe('15–17');
        expect(dayRange(days('2027-01-30', '2027-01-31', '2027-02-01'))).toBe('30–1');
        expect(dayRange(days('2027-01-05', '2027-01-09'))).toBe('5, 9');
        expect(weekdayRange(days('2027-01-15', '2027-01-16', '2027-01-17'))).toBe('금–일');
        expect(weekdayRange(days('2027-01-16', '2027-01-17'))).toBe('토·일');
    });
    test('오늘은 서울 기준이고 주는 월요일에 시작한다', () => {
        expect(koreaToday(new Date('2026-12-31T15:00:00Z'))).toBe('2027-01-01');
        expect(dday('2027-01-15', '2027-01-01')).toBe('D-14');
        expect(dday('2027-01-01', '2027-01-01')).toBe('오늘');
        expect(weekOf('2027-01-03', '2027-01-01').label).toBe('이번 주');
        expect(weekOf('2027-01-15', '2027-01-01')).toEqual({ key: '2027-01-11', label: '1월 11일부터 17일' });
        expect(weekOf('2027-01-31', '2027-01-01').label).toBe('1월 25일부터 31일');
    });
    test('다음 회와 달 세기', () => {
        const [show] = groupShows([row(1, '2027-01-31'), row(2, '2027-02-01')]);
        expect(nextRound(show, '2027-02-01').id).toBe(2);
        expect(nextRound(show, '2027-03-01').id).toBe(2);
        expect(monthsOf([show], '2027-01-01')).toEqual([{ key: '2027-01', count: 1 }]);
    });
});

test('지역과 표지 색은 늘 같은 값을 준다', () => {
    expect([areaOf('서울'), areaOf('인천'), areaOf('경기'), areaOf('부산'), areaOf('')]).toEqual(['seoul', 'capital', 'capital', 'busan', 'other']);
    expect(coverOf('태연(Taeyeon)')).toBe('violet');
    expect(COVERS).toContain(coverOf('처음 보는 이름'));
    expect(coverOf('처음 보는 이름')).toBe(coverOf('처음 보는 이름'));
});

test('목록은 끝까지 읽고, 빈 목록이면 한 번만 읽는다', async () => {
    const read = jest.fn(async (page: number) => ({ items: [row(page, '2027-01-15')], totalCount: 3 }));
    expect((await readAllRows(read)).map((item) => item.id)).toEqual([1, 2, 3]);
    const empty = jest.fn(async () => ({ items: [], totalCount: 0 }));
    expect(await readAllRows(empty)).toEqual([]);
    expect(empty).toHaveBeenCalledTimes(1);
});

test('긴 이름은 두 줄로 나누고 짧은 이름은 한 줄로 둔다', () => {
    expect(posterLines({ name: '태연', nameEn: 'Taeyeon' })).toEqual(['Taeyeon']);
    expect(posterLines({ name: '정한 × 조슈아', nameEn: 'Jeonghan × Joshua' })).toEqual(['Jeonghan', '× Joshua']);
    expect(posterLines({ name: '볼빨간사춘기' })).toEqual(['볼빨간사춘기']);
    expect(posterWidth(['IVE'])).toBe(5);
    expect(posterWidth(['Jeonghan', '× Joshua'])).toBe(8);
});
