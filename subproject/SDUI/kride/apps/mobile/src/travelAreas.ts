/**
 * Provinces and how the web's home search uses them
 * (metadata-project: lib/seo/travelContent.ts, HomeSearch.resolveHomeSearch,
 * TourExploreScreen.resolveAreaParam). The codes are TourAPI's.
 */
export type TravelArea = { code: string; name: string; fullNames?: string[] };

export const TRAVEL_AREAS: TravelArea[] = [
  { code: '1', name: '서울' },
  { code: '6', name: '부산' },
  { code: '39', name: '제주' },
  { code: '32', name: '강원' },
  { code: '31', name: '경기' },
  { code: '2', name: '인천' },
  { code: '3', name: '대전' },
  { code: '4', name: '대구' },
  { code: '5', name: '광주' },
  { code: '7', name: '울산' },
  { code: '8', name: '세종' },
  { code: '33', name: '충북', fullNames: ['충청북도'] },
  { code: '34', name: '충남', fullNames: ['충청남도'] },
  { code: '35', name: '경북', fullNames: ['경상북도'] },
  { code: '36', name: '경남', fullNames: ['경상남도'] },
  { code: '37', name: '전북', fullNames: ['전라북도', '전북특별자치도'] },
  { code: '38', name: '전남', fullNames: ['전라남도'] },
];

export const DEFAULT_AREA = '1';

export const FEATURED_AREAS: Array<{ code: string; name: string; tagline: string }> = [
  { code: '1', name: '서울', tagline: '시장과 골목을 한 코스로' },
  { code: '6', name: '부산', tagline: '항구 시장에서 시작하는 하루' },
  { code: '39', name: '제주', tagline: '동서로 갈리는 하루 코스' },
  { code: '32', name: '강원', tagline: '동해안 시장과 산자락 향토음식' },
];

const AREA_SUFFIX = /(특별자치도|특별자치시|특별시|광역시|자치도|도|시)$/;

/** Unknown or empty codes fall back to Seoul, so a bad link never shows an empty list. */
export const resolveArea = (value?: string | null) => {
  const code = String(value ?? '').trim();
  return TRAVEL_AREAS.some((area) => area.code === code) ? code : DEFAULT_AREA;
};

export const findArea = (raw: string) => {
  const query = raw.trim();
  const stripped = query.replace(AREA_SUFFIX, '');
  return TRAVEL_AREAS.find(
    (area) => area.name === query || area.name === stripped || (area.fullNames ?? []).includes(query),
  );
};

/** What a home search opens: a province goes to 탐색, anything else to the artist search. */
export const resolveHomeSearch = (raw: string) => {
  const query = raw.trim().replace(/\s+/g, ' ');
  if (!query) return '/TOUR_EXPLORE';
  const area = findArea(query);
  return area ? `/TOUR_EXPLORE?area=${area.code}` : `/KPOP_EXPLORE?q=${encodeURIComponent(query)}`;
};
