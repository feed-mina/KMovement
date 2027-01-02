import type { SpotStatus } from '@/lib/kpop/showCourse';

export type HolyPlace = {
    contentId?: string; title: string; addr?: string; mapX?: number; mapY?: number; areaCode?: string; artist?: string;
    firstImage?: string; recommendReason?: string; sourceUrl?: string; verificationStatus?: string | null; verified?: boolean | null; contentTypeId?: string;
};
/** 아티스트로 고른 장소(?artistId=)만 쓴다. 그 목록은 근거가 있는 곳만 오므로 표시가 없으면 확인된 장소다. */
export const artistPlaceStatus = (place: HolyPlace): SpotStatus =>
    place.verificationStatus === 'UNOFFICIAL' ? 'unofficial' : place.verificationStatus === 'PENDING' ? 'pending' : 'verified';

const SIDO = ['서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주'];
const LONG: Record<string, string> = { 충청북: '충북', 충청남: '충남', 전라북: '전북', 전라남: '전남', 경상북: '경북', 경상남: '경남' };
/** 주소의 첫 낱말 → "서울". 모르면 빈 글자. */
export const sidoOf = (addr?: string): string => {
    const first = String(addr ?? '').trim().split(/\s+/)[0];
    const long = Object.keys(LONG).find((name) => first.startsWith(name));
    return long ? LONG[long] : SIDO.find((name) => first.startsWith(name)) ?? '';
};
/** "서울특별시 성동구 …" → "서울 성동구". */
export const shortAddress = (addr?: string): string => {
    const words = String(addr ?? '').trim().split(/\s+/);
    return [sidoOf(addr) || words[0], words[1]].filter(Boolean).join(' ');
};
