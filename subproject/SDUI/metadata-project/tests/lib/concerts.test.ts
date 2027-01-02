import { LANGS } from '@/lib/kpop/showLang';
import { ageText, nameText, seatText, stationLine, TEXT, venueText } from '@/lib/kpop/showText';
import { venueOf } from '@/lib/kpop/venues';
import {
    areaOf, artistText, coverOf, COVERS, dayRange, dayTime, dday, detailLines, groupShows, isHttps, koreaToday, monthsOf, nextRound, parseShowFacts, posterLines, posterWidth,
    priceFrom, priceRange, readAllRows, roundTimes, rowFacts, shortName, showDays, showLine, sourceKind, weekdayRange, weekOf, yearDay, type ShowRow,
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

describe('표의 칸에 든 값 (2027-01-02 부터)', () => {
    const columns: Partial<ShowRow> = {
        startTime: '20:00', priceMin: 77000, priceMax: 99000, priceText: 'R석 99,000원, S석 77,000원', ageLimit: '만 7세 이상', actKo: '카이', actEn: 'KAI', actNote: '엑소 멤버',
        ticketSeller: '예스24', ticketUrl: 'https://ticket.yes24.com/a', ticketUrlGlobal: 'https://ticket.yes24.com/en/a', checkedOn: '2027-01-03', sourceKind: 'PUBLIC',
        venueAddress: '서울특별시 광진구 구천면로 20', venueLat: 37.5458, venueLng: 127.108, saleOpens: [{ label: '일반 예매', date: '2027-01-05', time: '20:00' }], kopisId: 'PF1',
    };
    test('칸을 먼저 쓰고, 빈 칸은 설명에서 읽는다', () => {
        expect(rowFacts(row(1, '2027-01-12', { description: DESCRIPTION, ...columns }))).toMatchObject({
            time: '20:00', priceMin: 77000, priceMax: 99000, seats: 'R석 99,000원, S석 77,000원', age: '만 7세 이상', act: '카이', actEn: 'KAI', actNote: '엑소 멤버',
            seller: '예스24', ticketUrl: 'https://ticket.yes24.com/a', globalUrl: 'https://ticket.yes24.com/en/a', checkedOn: '2027-01-03', lat: 37.5458, lng: 127.108,
            opens: [{ label: '일반 예매', date: '2027-01-05', time: '20:00' }],
        });
        const { seats, address, ...old } = rowFacts(row(1, '2027-01-12', { description: DESCRIPTION }));
        expect([seats, address]).toEqual([undefined, undefined]);
        expect(old).toEqual(parseShowFacts(DESCRIPTION));
    });
    test('모양이 틀린 값은 쓰지 않는다', () => {
        const odd = rowFacts(row(1, '2027-01-12', { startTime: '20시', priceMin: -1, ticketUrl: 'http://a', checkedOn: '어제', venueLat: 37.5, venueLng: null, actKo: '카이', actEn: '카이', saleOpens: [{ label: '일반', date: '1월', time: '20:00' }] }));
        expect(odd).toMatchObject({ time: undefined, priceMin: undefined, ticketUrl: undefined, checkedOn: undefined, actEn: undefined, opens: [] });
        expect(odd).not.toHaveProperty('lat');
    });
    test('KOPIS 번호가 같으면 한 건이고, 다르면 제목이 같아도 따로다', () => {
        const shows = groupShows([
            row(1, '2027-01-12', columns), row(2, '2027-01-13', { ...columns, titleKo: 'TAEYEON CONCERT (18:00)' }), row(3, '2027-06-12', { ...columns, kopisId: 'PF2' }), row(4, '2027-07-01', { officialUrl: 'https://weverse.io/a' }),
        ]);
        expect(shows.map((show) => show.rounds.map((round) => round.id))).toEqual([[1, 2], [3], [4]]);
        expect(shows[0]).toMatchObject({ kopis: true, name: '카이', nameEn: 'KAI', source: undefined });
        expect(shows[2]).toMatchObject({ kopis: false, source: 'official' });
        expect(groupShows([row(1, '2027-01-12', { ...columns, officialUrl: 'https://blog.example.com/a' })])[0].source).toBe('public');
    });
    test('무료, 좌석 가격, 나이', () => {
        expect(priceFrom({ priceMin: 0, priceMax: 0 })).toBe('무료');
        expect(priceFrom({ priceMin: 0, priceMax: 0 }, 'en')).toBe('Free');
        expect(seatText({ seats: '전석 77,000원', priceMin: 77000, priceMax: 77000 })).toBe('');
        expect(seatText({ seats: 'R석 99,000원, S석 77,000원', priceMin: 77000, priceMax: 99000 })).toBe('R석 99,000원, S석 77,000원');
        expect(seatText({ seats: 'R석 99,000원, S석 77,000원', priceMin: 77000, priceMax: 99000 }, 'en')).toBe('');
        expect([ageText('전체 관람가', 'en'), ageText('36개월 이상', 'en'), ageText('만 7세 이상', 'en')]).toEqual(['All ages', '36 months and up', 'Ages 7+']);
    });
    test('역이 없는 곳과 역을 아직 모르는 곳을 다르게 말한다', () => {
        const arena = venueOf('인스파이어 아레나')!;
        expect(stationLine(arena).head).toBe('가까운 역이 없어요');
        expect(stationLine({ ...arena, stationUnknown: true })).toEqual({ head: '가까운 역은 아직 확인하지 못했어요', note: '지도에서 가까운 역을 먼저 찾아봐 주세요.' });
        expect(stationLine(venueOf('YES24 LIVE HALL')!)).toEqual({ head: '가까운 역: 광나루역', note: '2번 출구에서 걸어서 5분' });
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
    test('언어마다 날짜와 요일을 그 나라에서 쓰는 모양으로 적는다', () => {
        const weekend = days('2027-01-16', '2027-01-17');
        const all = (make: (lang: (typeof LANGS)[number]) => string) => LANGS.map(make);
        expect(all((lang) => showDays(weekend, lang))).toEqual(['2027년 1월 16–17일', 'Jan 16–17, 2027', '2027年1月16–17日', '2027年1月16–17日']);
        expect(all((lang) => showDays(days('2027-01-31', '2027-02-01'), lang))).toEqual(['2027년 1월 31일–2월 1일', 'Jan 31–Feb 1, 2027', '2027年1月31日–2月1日', '2027年1月31日–2月1日']);
        expect(all((lang) => weekdayRange(weekend, lang))).toEqual(['토·일', 'Sat·Sun', '土・日', '週六、日']);
        expect(all((lang) => weekdayRange(days('2027-01-15', '2027-01-16', '2027-01-17'), lang))).toEqual(['금–일', 'Fri–Sun', '金–日', '週五–日']);
        expect(all((lang) => yearDay('2027-01-05', lang))).toEqual(['2027년 1월 5일', 'Jan 5, 2027', '2027年1月5日', '2027年1月5日']);
        expect(all((lang) => dayTime('2027-01-06', '20:00', lang))).toEqual(['1월 6일 수요일 20:00', 'Wed, Jan 6, 8:00 PM', '1月6日(水) 20:00', '1月6日（週三）20:00']);
        expect(all((lang) => dayTime('2027-01-06', undefined, lang))).toEqual(['1월 6일 수요일 시간 확인 중', 'Wed, Jan 6, time to be confirmed', '1月6日(水) 時間は確認中', '1月6日（週三）時間確認中']);
        expect(all((lang) => weekOf('2027-01-15', '2027-01-01', lang).label)).toEqual(['1월 11일부터 17일', 'Jan 11 – 17', '1月11日〜17日', '1月11日至17日']);
        expect(all((lang) => dday('2027-01-02', '2027-01-01', lang))).toEqual(['D-1', '1 day to go', 'あと1日', '還有1天']);
        expect(all((lang) => priceRange({ priceMin: 143000, priceMax: 165000 }, lang))).toEqual(['143,000~165,000원', 'KRW 143,000–165,000', '143,000〜165,000ウォン', '143,000–165,000韓元']);
    });
    test('다음 회와 달 세기', () => {
        const [show] = groupShows([row(1, '2027-01-31'), row(2, '2027-02-01')]);
        expect(nextRound(show, '2027-02-01').id).toBe(2);
        expect(nextRound(show, '2027-03-01').id).toBe(2);
        expect(monthsOf([show], '2027-01-01')).toEqual([{ key: '2027-01', count: 1 }]);
    });
});

describe('다른 언어의 이름', () => {
    test('확인한 이름, 영어 이름, 한국어 이름 순서로 쓰고 지어내지 않는다', () => {
        expect(LANGS.map((lang) => artistText('태연(Taeyeon)', lang))).toEqual(['태연', 'Taeyeon', 'TAEYEON', '泰妍']);
        expect(LANGS.map((lang) => artistText('카이', lang))).toEqual(['카이', 'KAI', 'KAI', 'KAI']);
        expect(LANGS.map((lang) => artistText('처음 보는 이름', lang))).toEqual(Array(4).fill('처음 보는 이름'));
        expect(LANGS.map((lang) => nameText({ name: '새 이름', nameEn: 'NEWNAME' }, lang))).toEqual(['새 이름', 'NEWNAME', 'NEWNAME', 'NEWNAME']);
        expect(LANGS.map((lang) => venueText('고척스카이돔', lang))).toEqual(['고척스카이돔', 'Gocheok Sky Dome', '高尺スカイドーム', '高尺天空巨蛋']);
        expect(LANGS.map((lang) => venueText('처음 보는 공연장', lang))).toEqual(Array(4).fill('처음 보는 공연장'));
        expect(LANGS.map((lang) => venueText('', lang))).toEqual(['확인 중', 'To be confirmed', '確認中', '確認中']);
    });
    test('어느 언어에도 빈 말이 없다 (한국어와 일부러 비운 칸은 빼고)', () => {
        for (const lang of LANGS.filter((item) => item !== 'ko')) {
            for (const [key, value] of Object.entries(TEXT[lang])) expect([key, typeof value === 'function' ? 'ok' : value]).not.toEqual([key, '']);
        }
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
