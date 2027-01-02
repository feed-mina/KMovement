/**
 * 외부 예약 연결 (여행 운영 가이드 3단계).
 * 숙소와 관광상품은 제휴 링크(lib/kpop/partners.ts)가 있으면 그것을 '광고' 표시와 함께 쓰고, 없으면 일반 지도 검색 링크로 보낸다.
 * 누를 때마다 예약 이동 기록을 분석 도구(booking_out)와
 * 서버 표 booking_click(V131, POST /api/v1/travel/booking-clicks)에 함께 남긴다. 관리자·파트너 화면이 이 표를 센다.
 */
import { trackEvent } from '@/lib/analytics/dataLayer';
import { PARTNER_TEXT, partnerRows, type Partner } from '@/lib/kpop/partners';
import { areaCodeOf } from '@/lib/kpop/venues';

export type BookingCategory = 'STAY' | 'TOUR' | 'TRANSPORT';

export interface BookingLink {
    category: BookingCategory;
    label: string;
    note: string;
    url: string;
    /** 수수료를 받는 링크에 적는 '광고'. */
    ad?: string;
}

export const BOOKING_LABEL: Record<BookingCategory, string> = { STAY: '숙박', TOUR: '관광상품', TRANSPORT: '교통' };

function coord(n: number): string {
    return (Math.round(n * 1e6) / 1e6).toString();
}

export function bookingLinks(place: { title: string; lat: number; lng: number; addr?: string | null }): BookingLink[] {
    const at = `@${coord(place.lat)},${coord(place.lng)},15z`;
    const partners = partnerRows('ko', areaCodeOf(place.addr));
    const partnerOr = (kind: Partner['kind'], map: BookingLink): BookingLink => {
        const found = partners.find((row) => row.kind === kind);
        return found ? { category: map.category, label: found.name, note: found.seller, url: found.url, ad: PARTNER_TEXT.ko.ad } : map;
    };
    return [
        partnerOr('stay', { category: 'STAY', label: '근처 숙소 예약', note: '지도에서 숙소 찾기', url: `https://www.google.com/maps/search/${encodeURIComponent('숙소')}/${at}` }),
        partnerOr('play', { category: 'TOUR', label: '관광상품 찾기', note: `${place.title} 주변 투어`, url: `https://www.google.com/maps/search/${encodeURIComponent('투어')}/${at}` }),
        { category: 'TRANSPORT', label: '가는 길·교통', note: '카카오맵 길찾기', url: `https://map.kakao.com/link/to/${encodeURIComponent(place.title)},${coord(place.lat)},${coord(place.lng)}` },
    ];
}

/** 주변 편의시설: 화장실·흡연구역·금연구역 자료가 아직 없어 지도 검색으로 연결한다. */
export function nearbySearchUrl(keyword: string, place: { lat: number; lng: number }): string {
    return `https://www.google.com/maps/search/${encodeURIComponent(keyword)}/@${coord(place.lat)},${coord(place.lng)},17z`;
}

export function kakaoDirectionsUrl(place: { title: string; lat: number; lng: number }): string {
    return `https://map.kakao.com/link/to/${encodeURIComponent(place.title)},${coord(place.lat)},${coord(place.lng)}`;
}

/** 예약 링크를 누른 기록. 이동을 막지 않도록 기다리지 않고 보낸다(keepalive). */
export function recordBookingClick(category: BookingCategory, placeKey: string, source: string, slotId?: number): void {
    trackEvent('booking_out', { category, item_id: placeKey, source });
    let sessionKey: string | undefined;
    try { sessionKey = window.sessionStorage.getItem('kride:ad-session') ?? undefined; } catch { sessionKey = undefined; }
    void Promise.resolve().then(() => fetch('/api/v1/travel/booking-clicks', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ placeKey, category, source, slotId, sessionKey }),
        keepalive: true,
    })).catch(() => undefined);
}
