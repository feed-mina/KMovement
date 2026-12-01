import { createTrip, getActiveTrip, listTrips, nextStop, replaceStop, tripProgress, updateStop } from '@/lib/travel/trips';
import { AD_CREATIVES, adLabel, isAdLive, pickAd, type AdCreative } from '@/lib/ads/placements';
import { backfillSavedPlaces, readSavedPlaces, rememberSavedPlace, writeSavedIds, consumeCourseDraft, rememberCourseDraft } from '@/lib/travel/savedPlaces';
import { claimPromotion, readClaims, markClaimUsed, type Promotion } from '@/lib/ads/promotions';

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });

describe('저장 장소 (♥) 이름·좌표 보관', () => {
    it('좌표가 있는 하트만 코스로 보낼 수 있고, 예전 하트는 목록에 다시 보일 때 채운다', () => {
        writeSavedIds(['a', 'b', 'c']);
        rememberSavedPlace({ contentId: 'a', title: 'A', mapX: 126.98, mapY: 37.55 });
        rememberSavedPlace({ contentId: 'c', title: 'C' }); // 좌표 없음
        expect(readSavedPlaces().map((p) => p.id)).toEqual(['a']);
        backfillSavedPlaces([{ contentId: 'b', title: 'B', mapX: 127, mapY: 37.5 }], new Set(['a', 'b', 'c']));
        expect(readSavedPlaces().map((p) => p.id)).toEqual(['a', 'b']);
    });

    it('다시 쓰기 묶음은 한 번 읽으면 지워진다', () => {
        rememberCourseDraft([{ id: 'x', title: 'X', lat: 37.5, lng: 127, savedAt: 0 }]);
        expect(consumeCourseDraft()?.map((p) => p.id)).toEqual(['x']);
        expect(consumeCourseDraft()).toBeNull();
    });
});

describe('여행 기록', () => {
    const places = [
        { id: 'p1', title: '하나', lat: 37.5, lng: 127, savedAt: 0 },
        { id: 'p2', title: '둘', lat: 37.51, lng: 127.01, savedAt: 0 },
    ];

    it('여행을 시작하면 진행 중 여행이 되고, 장소 상태가 진행률에 반영된다', () => {
        const trip = createTrip({ title: 't', travelDate: '2026-12-01', source: 'saved', places });
        expect(getActiveTrip()?.id).toBe(trip.id);
        expect(tripProgress(trip).state).toBe('예정');
        const visited = updateStop(trip, 'p1', { status: 'VISITED' });
        expect(nextStop(visited)?.id).toBe('p2');
        expect(tripProgress(visited)).toMatchObject({ visited: 1, total: 2, state: '진행 중' });
        const done = updateStop(visited, 'p2', { status: 'SKIPPED' });
        expect(tripProgress(done).state).toBe('완료');
        expect(listTrips()).toHaveLength(1);
    });

    it('대체 장소로 바꾸면 원래 장소는 REPLACED 로 남고 새 장소가 바로 뒤에 들어간다', () => {
        const trip = createTrip({ title: 't', travelDate: '2026-12-01', source: 'saved', places });
        const next = replaceStop(trip, 'p1', { id: 'alt', title: '대체', lat: 37.5, lng: 127 }, 'waiting');
        expect(next.stops.map((s) => `${s.id}:${s.status}`)).toEqual(['p1:REPLACED', 'alt:PLANNED', 'p2:PLANNED']);
        expect(next.stops[0]).toMatchObject({ replacedBy: '대체', reason: 'waiting' });
        expect(tripProgress(next).total).toBe(2);
    });
});

describe('광고 자리', () => {
    const partner: AdCreative = { id: 'p', kind: 'PARTNER', adType: 'BANNER', placement: 'MAIN_TOP_BANNER', title: 'P', body: '', href: 'https://example.org', cta: '보기', enabled: true, priority: 1, startsAt: '2026-12-01', endsAt: '2026-12-31', slotId: 7 };

    it('기간 밖·꺼진 광고는 안 나오고, 제휴 광고가 안내보다 먼저 나온다', () => {
        expect(isAdLive(partner, '2026-11-30')).toBe(false);
        expect(isAdLive({ ...partner, enabled: false }, '2026-12-10')).toBe(false);
        expect(pickAd('MAIN_TOP_BANNER', '2026-12-10', [...AD_CREATIVES, partner])?.id).toBe('p');
        expect(pickAd('MAIN_TOP_BANNER', '2027-01-10', [...AD_CREATIVES, partner])?.kind).toBe('HOUSE');
    });

    it('모든 칸에 광고/안내 글자가 붙는다', () => {
        expect(adLabel(partner)).toBe('광고');
        expect(AD_CREATIVES.every((ad) => adLabel(ad) === 'KRIDE 추천')).toBe(true);
    });
});

describe('혜택 받기', () => {
    const coupon: Promotion = { id: 'c1', kind: 'COUPON', title: '쿠폰', partnerName: '가게', benefit: '10%', startsAt: '2026-12-01', endsAt: '2026-12-31', totalQty: 10, howToUse: '보여 주기' };

    it('한 사람 한 프로모션 1번만 받고, 사용하면 사용 완료가 된다', () => {
        claimPromotion(coupon);
        claimPromotion(coupon);
        expect(readClaims()).toHaveLength(1);
        expect(markClaimUsed('c1')[0].status).toBe('USED');
    });
});
