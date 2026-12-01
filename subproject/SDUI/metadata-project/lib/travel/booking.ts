/**
 * 외부 예약 연결 (여행 운영 가이드 3단계).
 * 제휴 전이라 일반 지도 검색 링크로 보낸다. 누를 때마다 예약 이동 기록(booking_out)을 분석 도구로 보낸다.
 * 서버 표(booking_link·booking_click)가 생기면 파트너 대시보드 "예약 이동" 줄이 이 기록을 센다.
 */
export type BookingCategory = 'STAY' | 'TOUR' | 'TRANSPORT';

export interface BookingLink {
    category: BookingCategory;
    label: string;
    note: string;
    url: string;
}

export const BOOKING_LABEL: Record<BookingCategory, string> = { STAY: '숙박', TOUR: '관광상품', TRANSPORT: '교통' };

function coord(n: number): string {
    return (Math.round(n * 1e6) / 1e6).toString();
}

export function bookingLinks(place: { title: string; lat: number; lng: number }): BookingLink[] {
    const at = `@${coord(place.lat)},${coord(place.lng)},15z`;
    return [
        { category: 'STAY', label: '근처 숙소 예약', note: '지도에서 숙소 찾기', url: `https://www.google.com/maps/search/${encodeURIComponent('숙소')}/${at}` },
        { category: 'TOUR', label: '관광상품 찾기', note: `${place.title} 주변 투어`, url: `https://www.google.com/maps/search/${encodeURIComponent('투어')}/${at}` },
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
