import { countdown, findShowDay, nowOf } from '@/lib/kpop/showDay';
import { comingSales, saleCalendar, saleReminders } from '@/lib/kpop/saleAlert';
import { actText, ageText, checkedText, saleText, venueText } from '@/lib/kpop/showText';

const at = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const museum = { id: 'museum', title: '부산시립미술관', lat: 35.1667, lng: 129.137, status: 'PLANNED', plannedTime: '14:00' };
const show = { id: 'show-3', title: '정한 × 조슈아 공연 · 벡스코', lat: 35.1691, lng: 129.1363, status: 'PLANNED', plannedTime: '18:00' };
const trip = (stops = [museum, show], travelDate = '2027-01-30') => ({ travelDate, createdAt: 1, stops });

describe('공연 날 화면', () => {
    const day = findShowDay([trip()], '2027-01-30')!;
    test('오늘 공연이 든 여행만 찾는다', () => {
        expect(day).toMatchObject({ eventId: 3, name: '정한 × 조슈아', venue: '벡스코', showAt: at('18:00') });
        expect(day.known?.station).toBe('벡스코역');
        expect(findShowDay([trip()], '2027-01-29')).toBeUndefined();
        expect(findShowDay([trip([museum])], '2027-01-30')).toBeUndefined();
    });
    test('들를 곳 → 공연장 → 공연 순서로 할 일이 하나씩 바뀐다', () => {
        expect(nowOf(day, at('13:00'))).toMatchObject({ kind: 'stop', stop: { id: 'museum' } });
        expect(nowOf(day, at('15:00'))).toMatchObject({ kind: 'go', from: '부산시립미술관', leg: { by: 'walk', minutes: 5 } });
        expect(nowOf(day, at('18:00'))).toEqual({ kind: 'show' });
    });
    test('다녀온 곳은 건너뛰고, 떠날 시간이 지나면 들를 곳이 남아도 공연장으로 보낸다', () => {
        const visited = findShowDay([trip([{ ...museum, status: 'VISITED' }, show])], '2027-01-30')!;
        expect(nowOf(visited, at('13:00')).kind).toBe('go');
        const late = findShowDay([trip([{ ...museum, plannedTime: '16:20' }, show])], '2027-01-30')!;
        expect(nowOf(late, at('16:26')).kind).toBe('go');
    });
    test('시작 시간을 모르면 지어내지 않는다', () => {
        const unknown = findShowDay([trip([{ ...show, plannedTime: undefined as unknown as string }])], '2027-01-30')!;
        expect(unknown.showAt).toBeUndefined();
        expect(nowOf(unknown, at('23:00')).kind).toBe('go');
    });
    test('남은 시간', () => expect([countdown(80), countdown(45), countdown(605)]).toEqual(['1:20', '0:45', '10:05']));
});

describe('예매 시작 알림', () => {
    const opens = [{ label: '선예매', date: '2027-01-05', time: '20:00' }, { label: '일반 예매', date: '2027-01-06', time: '20:00' }];
    test('하루 전과 10분 전, 지난 것은 뺀다', () => {
        const times = (now: string) => saleReminders(opens, Date.parse(now)).map((item) => new Date(item.at).toISOString().slice(5, 16));
        expect(times('2027-01-01T00:00:00Z')).toEqual(['01-04T11:00', '01-05T10:50', '01-05T11:00', '01-06T10:50']);
        expect(times('2027-01-05T10:55:00Z')).toEqual(['01-05T11:00', '01-06T10:50']);
        expect(comingSales(opens, Date.parse('2027-01-05T12:00:00Z'))).toHaveLength(1);
    });
    test('달력 파일은 서울 시각을 세계 시각으로 적고 줄이 75바이트를 넘지 않는다', () => {
        const file = saleCalendar({ id: 9, title: 'LEE YOUNGJI, 서울; 앙코르 콘서트 아주 긴 이름의 공연', url: 'https://nol.yanolja.com/ticket/products/26015783', opens, labels: ['선예매', '일반 예매'], now: 0 });
        expect(file).toContain('DTSTART:20270105T110000Z');
        expect(file.match(/TRIGGER:-PT10M/g)).toHaveLength(2);
        expect(file.replace(/\r\n /g, '')).toContain('SUMMARY:LEE YOUNGJI\\, 서울\\; 앙코르 콘서트 아주 긴 이름의 공연 선예매');
        for (const line of file.split('\r\n')) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    });
});

describe('영어로 적는 말', () => {
    test('아는 것만 옮기고 모르는 것은 그대로 둔다', () => {
        expect(ageText('7세 이상(2020년생까지)', 'en')).toBe('Ages 7+ (born in 2020 or earlier)');
        expect(ageText('만 9세 이상', 'en')).toBe('Ages 9+');
        expect(ageText('보호자 동반', 'en')).toBe('보호자 동반');
        expect(venueText('킨텍스 제1전시장 3, 4홀', 'en')).toBe('KINTEX Exhibition Center 1');
        expect(venueText('어느 공연장', 'en')).toBe('어느 공연장');
        expect(actText({ name: 'EXO-KASE', artist: '엑소', actNote: '엑소 유닛, 카이·세훈' }, 'en')).toBe('EXO unit');
        expect(saleText({ label: '일반 예매', date: '2027-01-06', time: '20:00' }, 'en')).toEqual({ label: 'General sale', when: 'Wed, Jan 6, 8:00 PM (Korea time)' });
        expect(checkedText({ source: 'seller', checkedOn: '2027-01-01' }, 'en')).toBe('Checked: Ticket seller, Jan 1, 2027');
    });
});
