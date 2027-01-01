/**
 * 공연장 위치와 가까운 역. 웹과 앱이 같은 파일을 쓴다(tests/lib/concertsSync.test.ts).
 * 좌표는 2027-01-01에 지도 자료로 확인했다. 표에 없는 공연장은 코스를 만들지 않고 "위치 확인 중"이라고 말한다.
 */
export type Venue = {
  name: string;
  nameEn: string;
  lat: number;
  lng: number;
  /** 장소를 찾을 시·도 번호(TourAPI)와 둘레의 시·군·구 이름. */
  areaCode: string;
  districts: string[];
  address: string;
  /** 가까운 역. 없으면 그 공연장은 역에서 걸어갈 수 없는 곳이다. */
  station?: string;
  stationEn?: string;
  /** 공연장이 스스로 안내한 걷는 길. 안내가 없으면 비운다. */
  walk?: string;
  walkEn?: string;
};

const VENUES: Array<Venue & { match: RegExp }> = [
  { match: /KSPO|체조경기장/i, name: 'KSPO DOME', nameEn: 'KSPO DOME', lat: 37.51916, lng: 127.127514, areaCode: '1', districts: ['송파구', '강동구'], address: '서울 송파구 올림픽로 424', station: '올림픽공원역', stationEn: 'Olympic Park Station' },
  { match: /올림픽홀/, name: '올림픽홀', nameEn: 'Olympic Hall', lat: 37.514704, lng: 127.127511, areaCode: '1', districts: ['송파구', '강동구'], address: '서울 송파구 올림픽로 424', station: '올림픽공원역', stationEn: 'Olympic Park Station' },
  { match: /티켓링크 라이브 아레나|핸드볼경기장/, name: '티켓링크 라이브 아레나', nameEn: 'Ticketlink Live Arena', lat: 37.517345, lng: 127.126313, areaCode: '1', districts: ['송파구', '강동구'], address: '서울 송파구 올림픽로 424', station: '올림픽공원역', stationEn: 'Olympic Park Station' },
  { match: /YES24\s*LIVE\s*HALL|예스24\s*라이브홀/i, name: 'YES24 LIVE HALL', nameEn: 'YES24 LIVE HALL', lat: 37.54579, lng: 127.107996, areaCode: '1', districts: ['광진구', '강동구'], address: '서울 광진구 구천면로 20', station: '광나루역', stationEn: 'Gwangnaru Station', walk: '2번 출구에서 걸어서 5분', walkEn: '5 min walk from Exit 2' },
  { match: /고척/, name: '고척스카이돔', nameEn: 'Gocheok Sky Dome', lat: 37.498333, lng: 126.866667, areaCode: '1', districts: ['구로구', '양천구'], address: '서울 구로구 경인로 430', station: '구일역', stationEn: 'Guil Station' },
  { match: /무신사\s*개러지|MUSINSA/i, name: '무신사 개러지', nameEn: 'MUSINSA GARAGE', lat: 37.5516, lng: 126.9198, areaCode: '1', districts: ['마포구', '서대문구'], address: '서울 마포구', station: '합정역', stationEn: 'Hapjeong Station', walk: '3번 출구에서 걸어서 6분', walkEn: '6 min walk from Exit 3' },
  { match: /연세/, name: '연세대학교 대강당', nameEn: 'Yonsei University Auditorium', lat: 37.5637563, lng: 126.937546, areaCode: '1', districts: ['서대문구', '마포구'], address: '서울 서대문구 연세로 50', station: '신촌역', stationEn: 'Sinchon Station' },
  { match: /화정체육관/, name: '고려대학교 화정체육관', nameEn: 'Korea University Hwajeong Gymnasium', lat: 37.5927, lng: 127.0247, areaCode: '1', districts: ['성북구', '동대문구', '종로구'], address: '서울 성북구 안암로 145', station: '안암역', stationEn: 'Anam Station' },
  { match: /벡스코|BEXCO/i, name: '벡스코', nameEn: 'BEXCO', lat: 35.1691, lng: 129.1363, areaCode: '6', districts: ['해운대구', '수영구'], address: '부산 해운대구 APEC로 55', station: '벡스코역', stationEn: 'BEXCO Station' },
  { match: /킨텍스|KINTEX/i, name: '킨텍스 제1전시장', nameEn: 'KINTEX Exhibition Center 1', lat: 37.669337, lng: 126.746033, areaCode: '31', districts: ['고양시'], address: '경기 고양시 일산서구 킨텍스로 217-60', station: '킨텍스역', stationEn: 'KINTEX Station' },
  { match: /인스파이어|INSPIRE|NAVER\s*ARENA/i, name: '인스파이어 아레나', nameEn: 'INSPIRE Arena', lat: 37.466757, lng: 126.390594, areaCode: '2', districts: ['중구'], address: '인천 중구 공항문화로 127' },
];

export const venueOf = (venue?: string | null): Venue | undefined => VENUES.find((item) => item.match.test(String(venue ?? '')));

/** 카카오맵 길찾기. 도착지만 채워서 연다. */
export const directionsUrl = (place: { title: string; lat: number; lng: number }): string =>
  `https://map.kakao.com/link/to/${encodeURIComponent(place.title.replace(/,/g, ' '))},${place.lat},${place.lng}`;
