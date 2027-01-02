import { fillsOnlyBlanks, firstChoices, fromDraft, mergeForm, moneyText, placeText, roundsText, runText, seoulTime, sourceMoves, toDraft } from '@/lib/admin/showReview';
import type { Diff, ShowForm, ShowItem } from '@/services/adminShowService';

const now: ShowForm = {
    artistId: 7, title: '2027 NCT WISH 콘서트', titleEn: '2027 NCT WISH CONCERT', kind: '콘서트', actKo: null, actEn: null, actNote: null,
    region: '서울', venue: 'KSPO DOME', venueAddress: null, venueLat: null, venueLng: null,
    priceMin: 154000, priceMax: 198000, priceText: null, ageLimit: '만 7세 이상', ticketSeller: '멜론티켓', ticketUrl: 'https://ticket.melon.com/1', ticketUrlGlobal: 'https://tkglobal.melon.com/1',
    saleOpens: [{ label: '일반 예매', date: '2026-12-01', time: '20:00' }], sourceKind: 'OFFICIAL', officialUrl: 'https://weverse.io/notice/1', checkedOn: '2027-01-01',
    rounds: [{ eventId: 11, date: '2027-01-15', time: '19:00' }, { eventId: 12, date: '2027-01-16', time: '14:00' }, { eventId: 13, date: '2027-01-16', time: '19:00' }, { eventId: 14, date: '2027-01-17', time: null }],
};
const kopis: ShowForm = {
    ...now, title: 'NCT WISH 콘서트 [서울]', titleEn: null, venue: '올림픽공원 올림픽체조경기장', region: '서울', venueAddress: '서울특별시 송파구 올림픽로 424', venueLat: 37.5191, venueLng: 127.1271,
    priceMin: 150000, priceMax: 198000, priceText: 'VIP석 198,000원, 일반석 150,000원', ageLimit: '만 6세 이상', ticketSeller: '인터파크', ticketUrl: 'https://tickets.interpark.com/2', ticketUrlGlobal: null, saleOpens: [],
    sourceKind: 'PUBLIC', officialUrl: 'https://www.kopis.or.kr/2', checkedOn: '2027-01-02',
    rounds: [{ eventId: null, date: '2027-01-16', time: '13:00' }, { eventId: null, date: '2027-01-16', time: '19:00' }, { eventId: null, date: '2027-01-17', time: '17:00' }, { eventId: null, date: '2027-01-18', time: '18:00' }],
};
const diff = (key: string, blank = false, takeable = true): Diff => ({ key, label: key, now: '', kopis: '', note: null, blank, takeable });

describe('공연 확인: 고르기', () => {
    it('공개된 값은 그대로 두고 비어 있던 칸만 KOPIS 값으로 시작한다', () => {
        expect(firstChoices([diff('price'), diff('address', true), diff('round:2027-01-15', false, false)])).toEqual({ price: 'now', address: 'kopis' });
    });

    it('아무것도 바꾸지 않으면 공개된 값 그대로다', () => {
        const diffs = [diff('price'), diff('round:2027-01-16')];
        expect(mergeForm(now, kopis, diffs, firstChoices(diffs))).toEqual(now);
    });

    it('빈칸을 채워도 전에 확인한 곳은 그대로다', () => {
        const diffs = [diff('address', true), diff('round:2027-01-17', true), diff('priceText', true)];
        const merged = mergeForm(now, kopis, diffs, firstChoices(diffs));
        expect(merged).toMatchObject({ venue: 'KSPO DOME', venueAddress: '서울특별시 송파구 올림픽로 424', venueLat: 37.5191, venueLng: 127.1271, priceText: 'VIP석 198,000원, 일반석 150,000원', priceMin: 154000, sourceKind: 'OFFICIAL', checkedOn: '2027-01-01' });
        expect(merged.rounds.at(-1)).toEqual({ eventId: 14, date: '2027-01-17', time: '17:00' });
    });

    it('그날 회차를 바꾸면 시간이 같은 줄부터 잇고, 남은 줄은 시간만 고친다', () => {
        const diffs = [diff('round:2027-01-16'), diff('round:2027-01-18')];
        const choices = { 'round:2027-01-16': 'kopis', 'round:2027-01-18': 'kopis' } as const;
        const merged = mergeForm(now, kopis, diffs, choices);
        expect(merged.rounds).toEqual([
            { eventId: 11, date: '2027-01-15', time: '19:00' }, { eventId: 12, date: '2027-01-16', time: '13:00' }, { eventId: 13, date: '2027-01-16', time: '19:00' },
            { eventId: 14, date: '2027-01-17', time: null }, { eventId: null, date: '2027-01-18', time: '18:00' },
        ]);
        // 공식 공지에 적힌 날짜와 달라졌으므로 확인한 곳도 KOPIS 로 바뀐다.
        expect(sourceMoves(diffs, choices)).toBe(true);
        expect(merged).toMatchObject({ sourceKind: 'PUBLIC', officialUrl: 'https://www.kopis.or.kr/2', checkedOn: '2027-01-02' });
    });

    it('공연장을 바꾸면 주소와 좌표도 함께, 예매처를 바꾸면 예매 주소도 함께 바뀐다', () => {
        const diffs = [diff('venue'), diff('seller'), diff('title'), diff('age')];
        const merged = mergeForm(now, kopis, diffs, { venue: 'kopis', seller: 'kopis', title: 'kopis', age: 'kopis' });
        expect(merged).toMatchObject({
            title: 'NCT WISH 콘서트 [서울]', titleEn: '2027 NCT WISH CONCERT', venue: '올림픽공원 올림픽체조경기장', venueAddress: '서울특별시 송파구 올림픽로 424', venueLat: 37.5191,
            ticketSeller: '인터파크', ticketUrl: 'https://tickets.interpark.com/2', ticketUrlGlobal: 'https://tkglobal.melon.com/1', ageLimit: '만 6세 이상', saleOpens: now.saleOpens,
        });
    });

    it('빈칸만 채우면 되는 확실한 공연만 한꺼번에 이을 수 있다', () => {
        const item = { linked: false, now, match: 'SURE', twins: [], diffs: [diff('address', true), diff('round:2027-01-15', false, false)] } as unknown as ShowItem;
        expect(fillsOnlyBlanks(item)).toBe(true);
        expect(fillsOnlyBlanks({ ...item, diffs: [diff('price')] })).toBe(false);
        expect(fillsOnlyBlanks({ ...item, match: 'UNSURE' })).toBe(false);
        expect(fillsOnlyBlanks({ ...item, now: null })).toBe(false);
        expect(fillsOnlyBlanks({ ...item, linked: true })).toBe(false);
    });
});

describe('공연 확인: 고치는 칸', () => {
    it('칸에 옮겼다가 그대로 되돌리면 값이 같다', () => {
        expect(fromDraft(toDraft(now))).toEqual(now);
        expect(fromDraft(toDraft(kopis))).toEqual(kopis);
    });

    it('비운 칸은 모르는 값으로 보내고, 쉼표와 원은 떼고 읽는다', () => {
        const draft = { ...toDraft(kopis), priceMin: '154,000원', priceMax: ' ', ageLimit: '  ', spot: '37.5458,127.108' };
        expect(fromDraft(draft)).toMatchObject({ priceMin: 154000, priceMax: null, ageLimit: null, venueLat: 37.5458, venueLng: 127.108 });
    });

    it('숫자로 읽을 수 없는 가격과 좌표는 까닭을 알려 준다', () => {
        expect(() => fromDraft({ ...toDraft(now), priceMin: '십만원' })).toThrow('숫자로');
        expect(() => fromDraft({ ...toDraft(now), spot: '37.5' })).toThrow('37.5458, 127.1080');
    });
});

describe('공연 확인: 화면에 적는 말', () => {
    it('날짜, 공연장, 가격을 한 줄로 적고 모르는 값은 확인 중이라고 적는다', () => {
        expect(roundsText(now.rounds.slice(0, 1))).toBe('1월 15일 금요일 19:00');
        expect(roundsText([...now.rounds, { eventId: null, date: '2027-01-18', time: null }])).toBe('1월 15일 금요일 19:00, 1월 16일 토요일 14:00, 1월 16일 토요일 19:00, 1월 17일 일요일 시간 확인 중 외 1회');
        expect(placeText(now)).toBe('KSPO DOME (서울)');
        expect(moneyText(kopis)).toBe('VIP석 198,000원, 일반석 150,000원, 만 6세 이상, 예매처 인터파크');
        expect(moneyText({ ...now, priceMin: null, priceMax: null, ageLimit: null, ticketSeller: null })).toBe('가격 확인 중, 나이 제한 확인 중, 예매처 확인 중');
    });

    it('받은 때는 서울 시각으로 적는다', () => {
        expect(seoulTime('2027-01-02T21:10:05Z')).toBe('1월 3일 06:10');
        const run = { id: 1, status: 'DONE', startedAt: '2027-01-02T21:10:00Z', finishedAt: '2027-01-02T21:14:30Z', listed: 1200, detailed: 300, waiting: 0, message: null } as const;
        expect(runText(run)).toBe('마지막으로 받은 때 1월 3일 06:14, 성공');
        expect(runText(null)).toBe('아직 받은 적이 없어요');
    });
});
