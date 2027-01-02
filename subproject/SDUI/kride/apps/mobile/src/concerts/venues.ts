/**
 * 공연장 위치와 가까운 역. 웹과 앱이 같은 파일을 쓴다(tests/lib/concertsSync.test.ts).
 * 좌표는 2027-01-01에 지도 자료로 확인했다. 표에 없는 공연장은 공연에 저장된 주소와 좌표(KOPIS)로 안내하고,
 * 그것도 없으면 코스를 만들지 않고 "위치 확인 중"이라고 말한다.
 */
import { distanceKm } from './showCourse';
import type { Names } from './showLang';

export type Venue = {
  name: string;
  /** 한국어가 아닌 이름. 주소와 좌표만 아는 공연장은 비어 있고 한국어 이름 그대로 보인다. */
  names: Names;
  lat: number;
  lng: number;
  /** 장소를 찾을 시·도 번호(TourAPI)와 둘레의 시·군·구 이름. */
  areaCode: string;
  districts: string[];
  address: string;
  /** 가까운 역. 없으면 그 공연장은 역에서 걸어갈 수 없는 곳이다(stationUnknown 이면 아직 모르는 것이다). */
  station?: string;
  /** 주소와 좌표만 아는 공연장이라 가까운 역을 아직 확인하지 못했다. */
  stationUnknown?: boolean;
  /** 공연장이 스스로 안내한 걷는 길(나갈 출구와 걸리는 분). 안내가 없으면 비운다. */
  walk?: { exit: number; minutes: number };
};

/** 한국어가 아닌 역 이름. 서울교통공사의 외국어 역 이름표, 한국관광공사와 현지 여행 안내에 적힌 표기다(2027-01-02 확인). */
export const STATIONS: Record<string, Names> = {
  올림픽공원역: { en: 'Olympic Park Station', ja: 'オリンピック公園駅', 'zh-Hant': '奧林匹克公園站' },
  광나루역: { en: 'Gwangnaru Station', ja: 'クァンナル駅', 'zh-Hant': '廣渡口站' },
  구일역: { en: 'Guil Station', ja: '九一（クイル）駅', 'zh-Hant': '九一站' },
  합정역: { en: 'Hapjeong Station', ja: '合井（ハプチョン）駅', 'zh-Hant': '合井站' },
  신촌역: { en: 'Sinchon Station', ja: '新村（シンチョン）駅', 'zh-Hant': '新村站' },
  안암역: { en: 'Anam Station', ja: '安岩（アナム）駅', 'zh-Hant': '安岩站' },
  벡스코역: { en: 'BEXCO Station', ja: 'ベクスコ駅', 'zh-Hant': 'BEXCO站' },
  킨텍스역: { en: 'KINTEX Station', ja: 'キンテックス駅', 'zh-Hant': 'KINTEX站' },
};

const VENUES: Array<Venue & { match: RegExp }> = [
  { match: /KSPO|체조경기장/i, name: 'KSPO DOME', names: { en: 'KSPO DOME' }, lat: 37.51916, lng: 127.127514, areaCode: '1', districts: ['송파구', '강동구'], address: '서울 송파구 올림픽로 424', station: '올림픽공원역' },
  { match: /올림픽홀/, name: '올림픽홀', names: { en: 'Olympic Hall', ja: 'オリンピックホール' }, lat: 37.514704, lng: 127.127511, areaCode: '1', districts: ['송파구', '강동구'], address: '서울 송파구 올림픽로 424', station: '올림픽공원역' },
  { match: /티켓링크 라이브 아레나|핸드볼경기장/, name: '티켓링크 라이브 아레나', names: { en: 'Ticketlink Live Arena', ja: 'チケットリンク・ライブアリーナ' }, lat: 37.517345, lng: 127.126313, areaCode: '1', districts: ['송파구', '강동구'], address: '서울 송파구 올림픽로 424', station: '올림픽공원역' },
  { match: /YES24\s*LIVE\s*HALL|예스24\s*라이브홀/i, name: 'YES24 LIVE HALL', names: { en: 'YES24 LIVE HALL' }, lat: 37.54579, lng: 127.107996, areaCode: '1', districts: ['광진구', '강동구'], address: '서울 광진구 구천면로 20', station: '광나루역', walk: { exit: 2, minutes: 5 } },
  { match: /고척\s*(스카이)?\s*돔/, name: '고척스카이돔', names: { en: 'Gocheok Sky Dome', ja: '高尺スカイドーム', 'zh-Hant': '高尺天空巨蛋' }, lat: 37.498333, lng: 126.866667, areaCode: '1', districts: ['구로구', '양천구'], address: '서울 구로구 경인로 430', station: '구일역' },
  { match: /무신사\s*개러지|MUSINSA/i, name: '무신사 개러지', names: { en: 'MUSINSA GARAGE' }, lat: 37.5516, lng: 126.9198, areaCode: '1', districts: ['마포구', '서대문구'], address: '서울 마포구', station: '합정역', walk: { exit: 3, minutes: 6 } },
  { match: /연세대학교\s*(신촌캠퍼스\s*)?대강당/, name: '연세대학교 대강당', names: { en: 'Yonsei University Auditorium', ja: '延世大学校 大講堂', 'zh-Hant': '延世大學大講堂' }, lat: 37.5637563, lng: 126.937546, areaCode: '1', districts: ['서대문구', '마포구'], address: '서울 서대문구 연세로 50', station: '신촌역' },
  { match: /화정체육관/, name: '고려대학교 화정체육관', names: { en: 'Korea University Hwajeong Gymnasium', ja: '高麗大学校 化汀体育館', 'zh-Hant': '高麗大學化汀體育館' }, lat: 37.5927, lng: 127.0247, areaCode: '1', districts: ['성북구', '동대문구', '종로구'], address: '서울 성북구 안암로 145', station: '안암역' },
  { match: /벡스코|BEXCO/i, name: '벡스코', names: { en: 'BEXCO' }, lat: 35.1691, lng: 129.1363, areaCode: '6', districts: ['해운대구', '수영구'], address: '부산 해운대구 APEC로 55', station: '벡스코역' },
  { match: /^(?!.*2\s*전시장).*(킨텍스|KINTEX)/i, name: '킨텍스 제1전시장', names: { en: 'KINTEX Exhibition Center 1', ja: 'KINTEX 第1展示場', 'zh-Hant': 'KINTEX 第1展館' }, lat: 37.669337, lng: 126.746033, areaCode: '31', districts: ['고양시'], address: '경기 고양시 일산서구 킨텍스로 217-60', station: '킨텍스역' },
  { match: /인스파이어|INSPIRE|NAVER\s*ARENA|네이버\s*아레나/i, name: '인스파이어 아레나', names: { en: 'INSPIRE Arena' }, lat: 37.466757, lng: 126.390594, areaCode: '2', districts: ['중구'], address: '인천 중구 공항문화로 127' },
];

/** 이름만으로 표에서 찾는다. */
export const venueOf = (venue?: string | null): Venue | undefined => VENUES.find((item) => item.match.test(String(venue ?? '')));

/** 시·도 이름과 장소를 찾을 때 쓰는 번호(TourAPI). */
const AREA_CODES: Record<string, string> = {
  서울: '1', 인천: '2', 대전: '3', 대구: '4', 광주: '5', 부산: '6', 울산: '7', 세종: '8', 경기: '31', 강원: '32',
  충북: '33', 충청북: '33', 충남: '34', 충청남: '34', 경북: '35', 경상북: '35', 경남: '36', 경상남: '36', 전북: '37', 전라북: '37', 전남: '38', 전라남: '38', 제주: '39',
};
/** "서울", "충청북도", "서울특별시 송파구 …" → 번호. 한국의 시·도로 시작하지 않으면 undefined. */
export const areaCodeOf = (text?: string | null): string | undefined => {
  const words = String(text ?? '').trim();
  const name = Object.keys(AREA_CODES).find((item) => words.startsWith(item));
  return name && AREA_CODES[name];
};

const SAME_PLACE_KM = 3;
/**
 * 공연 한 건의 공연장. 표에 있는 곳이면 역과 걷는 길까지 아는 그 값을, 아니면 공연에 저장된 주소와 좌표를 쓴다.
 * 이름이 비슷해도 시·도가 다르거나 좌표가 멀면 다른 곳이므로 표의 값을 쓰지 않는다.
 */
export const venueOfShow = (show?: { venue?: string; region?: string; address?: string; lat?: number; lng?: number }): Venue | undefined => {
  if (!show?.venue) return undefined;
  const point = show.lat === undefined || show.lng === undefined ? undefined : { lat: show.lat, lng: show.lng };
  const areaCode = areaCodeOf(show.address) ?? areaCodeOf(show.region);
  const known = venueOf(show.venue);
  if (known && (!areaCode || areaCode === known.areaCode) && (!point || distanceKm(known, point) <= SAME_PLACE_KM)) return known;
  if (!point || !areaCode || !show.address) return undefined;
  const district = show.address.trim().split(/\s+/)[1] ?? '';
  return {
    name: show.venue, names: {}, ...point, areaCode, address: show.address, stationUnknown: true,
    // 시·군·구를 모르면 빈 글자로 물어서 시·도 전체에서 찾는다.
    districts: [/[시군구]$/.test(district) ? district : ''],
  };
};

/** 카카오맵 길찾기. 도착지만 채워서 연다. */
export const directionsUrl = (place: { title: string; lat: number; lng: number }): string =>
  `https://map.kakao.com/link/to/${encodeURIComponent(place.title.replace(/,/g, ' '))},${place.lat},${place.lng}`;
