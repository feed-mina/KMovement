import { collectSpots, distanceKm, eventIdOfStop, legBetween, minutesOf, planShowDay, showStopId, timeOf, type HolyRow } from '@/lib/kpop/showCourse';
import { areaCodeOf, directionsUrl, venueOf, venueOfShow } from '@/lib/kpop/venues';

const bexco = venueOf('벡스코 제1전시장')!;
const row = (contentId: string, title: string, lat: number, lng: number, extra: Partial<HolyRow> = {}): HolyRow => ({ contentId, title, mapY: lat, mapX: lng, ...extra });
const NEAR = [
    row('museum', '부산시립미술관', 35.1667, 129.1370, { artist: '방탄소년단', verified: true }),
    row('cinema', '영화의전당', 35.1710, 129.1271),
    row('gukbap', '수영 돼지국밥', 35.1650, 129.1150, { contentTypeId: 'HOLY_FOOD', verificationStatus: 'PENDING' }),
    row('far', '해동용궁사', 35.1883, 129.2233),
    row('bad', '좌표 없는 곳', 0, 0),
];

test('V140 의 공연장을 모두 안다', () => {
    for (const name of ['KSPO DOME', '올림픽홀', '티켓링크 라이브 아레나', 'YES24 LIVE HALL', '고척스카이돔', '무신사 개러지', '연세대학교 대강당', '고려대학교 화정체육관', '벡스코 제1전시장 1홀', '킨텍스 제1전시장 3, 4홀', '인스파이어 아레나']) expect(venueOf(name)).toBeDefined();
    expect(venueOf('처음 듣는 곳')).toBeUndefined();
    expect(directionsUrl({ title: '킨텍스 3, 4홀', lat: 37.6, lng: 126.7 })).toBe(`https://map.kakao.com/link/to/${encodeURIComponent('킨텍스 3  4홀')},37.6,126.7`);
});

describe('KOPIS 에서 온 공연장', () => {
    test('KOPIS 가 적는 이름도 표의 공연장을 찾는다', () => {
        const names = ['올림픽공원 (KSPO DOME (체조경기장))', '예스24 라이브홀', '고척 스카이돔', '연세대학교 신촌캠퍼스 대강당', '벡스코(BEXCO) 제1전시장', '킨텍스 (KINTEX) 1전시장', '인스파이어 엔터테인먼트 리조트 (인스파이어 아레나)'];
        expect(names.map((name) => venueOf(name)?.name)).toEqual(['KSPO DOME', 'YES24 LIVE HALL', '고척스카이돔', '연세대학교 대강당', '벡스코', '킨텍스 제1전시장', '인스파이어 아레나']);
        expect(venueOf('킨텍스 제2전시장')).toBeUndefined();
    });
    test('표에 없는 곳은 저장된 주소와 좌표로 안내하고, 역은 모른다고 한다', () => {
        expect(venueOfShow({ venue: '대구 엑스코', region: '대구', address: '대구광역시 북구 엑스코로 10', lat: 35.907, lng: 128.613 }))
            .toMatchObject({ name: '대구 엑스코', areaCode: '4', districts: ['북구'], lat: 35.907, stationUnknown: true });
        expect(venueOfShow({ venue: '처음 듣는 곳', region: '서울' })).toBeUndefined();
        expect(venueOfShow()).toBeUndefined();
    });
    test('이름이 비슷해도 시·도가 다르거나 멀면 표의 공연장이 아니다', () => {
        expect(venueOfShow({ venue: '벡스코 제1전시장', region: '부산' })).toMatchObject({ station: '벡스코역' });
        expect(venueOfShow({ venue: '올림픽홀', region: '광주', address: '광주광역시 서구 금화로 278', lat: 35.133, lng: 126.875 })).toMatchObject({ areaCode: '5', stationUnknown: true });
        expect(venueOfShow({ venue: '올림픽홀', region: '광주' })).toBeUndefined();
        expect([areaCodeOf('충청북도 청주시'), areaCodeOf('충북'), areaCodeOf('일본 도쿄')]).toEqual(['33', '33', undefined]);
    });
});

describe('둘레 장소 모으기', () => {
    test('8km 밖과 좌표 없는 곳은 빼고, 비어 있는 표시를 확인된 장소라고 하지 않는다', () => {
        const spots = collectSpots(bexco, [], NEAR);
        expect(spots.map((spot) => spot.id)).toEqual(['museum', 'cinema', 'gukbap']);
        expect(spots.map((spot) => spot.status)).toEqual(['verified', undefined, 'pending']);
    });
    test('공연 아티스트로 찾은 목록이 먼저고, 거기서 표시가 없으면 확인된 장소다', () => {
        const [first] = collectSpots(bexco, [row('museum', '부산시립미술관', 35.1667, 129.1370)], NEAR, '세븐틴');
        expect(first).toMatchObject({ id: 'museum', mine: true, status: 'verified', artist: '세븐틴' });
    });
});

test('가까우면 걷고 멀면 지하철·버스로 어림한다', () => {
    expect(legBetween(bexco, { lat: 35.1667, lng: 129.1370 })).toMatchObject({ by: 'walk', minutes: 5 });
    expect(legBetween(bexco, { lat: 35.1650, lng: 129.1150 })).toMatchObject({ by: 'transit', minutes: 25 });
    expect(distanceKm(bexco, bexco)).toBe(0);
});

describe('공연에서 거꾸로 짜기', () => {
    const spots = collectSpots(bexco, [], NEAR);
    const plan = (showAt: number, extra = {}) => planShowDay({ venue: bexco, showAt, spots, ...extra });
    const titles = (showAt: number, extra = {}) => plan(showAt, extra).stops.map((stop) => `${timeOf(stop.start)} ${stop.spot.title}`);

    test('90분 전에 도착하도록 점심과 두 곳을 채운다', () => {
        const day = plan(18 * 60);
        expect(timeOf(day.arriveAt)).toBe('16:30');
        expect(day.stops.map((stop) => stop.spot.id)).toEqual(['gukbap', 'cinema', 'museum']);
        // 앞 장소를 나와 옮겨 가도 다음 장소의 시작보다 늦지 않다
        day.stops.forEach((stop, index) => expect(stop.end + stop.leg.minutes).toBeLessThanOrEqual(day.stops[index + 1]?.start ?? day.arriveAt));
        expect(day.stops[0].lunch).toBe(true);
        expect(day.stops[0].start).toBeGreaterThanOrEqual(11 * 60);
        expect(day.stops[0].start).toBeLessThanOrEqual(13 * 60);
    });
    test('확인된 장소가 있으면 꼭 하나 들어간다', () => {
        for (const showAt of [14 * 60, 16 * 60, 18 * 60, 20 * 60]) expect(plan(showAt).stops.some((stop) => stop.spot.status === 'verified')).toBe(true);
    });
    test('바꾸기로 뺀 곳은 다시 나오지 않고, 쉬는 날인 곳은 넣지 않는다', () => {
        expect(titles(18 * 60, { skip: new Set(['museum']) }).join()).not.toContain('미술관');
        expect(titles(18 * 60, { hours: (spot: { id: string }) => (spot.id === 'museum' ? [] : undefined) }).join()).not.toContain('미술관');
        expect(plan(18 * 60, { hours: () => [[600, 1080]] }).stops[2].openUntil).toBe(1080);
    });
    test('이른 공연이면 시간 안에 되는 만큼만, 둘 곳이 없으면 빈 하루를 준다', () => {
        plan(13 * 60).stops.forEach((stop) => expect(stop.start).toBeGreaterThanOrEqual(10 * 60));
        expect(plan(18 * 60, { spots: [] }).stops).toEqual([]);
    });
});

test('공연 번호는 여행에 넣었다가 그대로 꺼낸다', () => {
    expect(eventIdOfStop(showStopId(9001))).toBe(9001);
    expect(eventIdOfStop('126508')).toBeUndefined();
    expect(minutesOf('18:30')).toBe(1110);
    expect(minutesOf(undefined)).toBeUndefined();
});
