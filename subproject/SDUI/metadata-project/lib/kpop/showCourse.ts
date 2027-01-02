/**
 * 공연에서 거꾸로 짠 하루 (2027-01-01 가이드 3단계). 웹과 앱이 같은 파일을 쓴다(tests/lib/concertsSync.test.ts).
 * 공연 시작 시간을 못처럼 박아 두고, 도착 → 둘러볼 곳 → 점심 순서로 시간을 거슬러 채운다.
 */
import type { Lang } from './showLang';

export type SpotStatus = 'verified' | 'unofficial' | 'pending';
export type Spot = {
  id: string;
  title: string;
  addr?: string;
  lat: number;
  lng: number;
  areaCode?: string;
  /** 어느 아티스트와 이어진 곳인지. */
  artist?: string;
  status?: SpotStatus;
  /** 이 공연의 아티스트와 이어진 곳. */
  mine: boolean;
  food: boolean;
  /** 공연장까지 곧은 거리(km). */
  km: number;
};
type Point = { lat: number; lng: number };

/** /api/v1/tour/holy 한 줄. verified 는 서버를 새로 올린 뒤에만 온다. */
export type HolyRow = {
  contentId?: string | number; title?: string; addr?: string; mapX?: number | string; mapY?: number | string; areaCode?: string;
  artist?: string; contentTypeId?: string; verificationStatus?: string | null; verified?: boolean | null;
};

export const distanceKm = (a: Point, b: Point): number => {
  const rad = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
};

const MAX_KM = 8;
/**
 * 공연장 둘레 장소를 모은다. mine = 공연 아티스트로 찾은 목록(근거가 있는 곳만 온다), near = 둘레 전체.
 * near 에서 표시가 비어 있으면 확인됐다는 뜻이 아니므로 아무 상태도 붙이지 않는다.
 */
export const collectSpots = (venue: Point, mine: HolyRow[], near: HolyRow[], artist?: string): Spot[] => {
  const found = new Map<string, Spot>();
  const add = (row: HolyRow, own: boolean) => {
    const lat = Number(row.mapY);
    const lng = Number(row.mapX);
    const id = String(row.contentId ?? '');
    const title = String(row.title ?? '').trim();
    if (!id || !title || !Number.isFinite(lat) || !Number.isFinite(lng) || !lat || !lng || found.has(id)) return;
    const km = distanceKm(venue, { lat, lng });
    if (km > MAX_KM) return;
    const written = row.verificationStatus === 'UNOFFICIAL' ? 'unofficial' : row.verificationStatus === 'PENDING' ? 'pending' : undefined;
    const status: SpotStatus | undefined = written ?? (own || row.verified === true ? 'verified' : undefined);
    found.set(id, { id, title, addr: row.addr || undefined, lat, lng, areaCode: row.areaCode || undefined, artist: (own && artist) || row.artist || undefined, status, mine: own, food: row.contentTypeId === 'HOLY_FOOD', km });
  };
  mine.forEach((row) => add(row, true));
  near.forEach((row) => add(row, false));
  return [...found.values()].sort((a, b) => a.km - b.km);
};

// ── 이동 시간 ────────────────────────────────────────────────
export type Leg = { km: number; minutes: number; by: 'walk' | 'transit' };
const five = (value: number) => Math.ceil(value / 5) * 5;
/** 곧은 거리로 어림한 시간. 1.5km 까지는 걷기(1km 15분), 더 멀면 지하철·버스(기다림 15분 + 1km 3분). */
export const legBetween = (a: Point, b: Point): Leg => {
  const km = distanceKm(a, b);
  return km <= 1.5 ? { km, minutes: Math.max(5, five(km * 15)), by: 'walk' } : { km, minutes: five(15 + km * 3), by: 'transit' };
};

// ── 거꾸로 짜기 ──────────────────────────────────────────────
/** 그날의 여는 시간([분, 분] 목록). [] = 쉬는 날, undefined = 모름. */
export type OpenHours = (spot: Spot) => number[][] | undefined;
export type PlanStop = { spot: Spot; start: number; end: number; lunch: boolean; /** 다음 곳까지. */ leg: Leg; openUntil?: number };
export type ShowPlan = { stops: PlanStop[]; arriveAt: number; showAt: number };

export const ARRIVE_BEFORE = 90;
const STAY = 60;
const DAY_START = 10 * 60;
const LUNCH_FROM = 11 * 60;
const LUNCH_UNTIL = 13 * 60;

const openFor = (hours: number[][] | undefined, start: number, end: number) => hours === undefined || hours.some(([from, until]) => from <= start && end <= until);

export const planShowDay = ({ venue, showAt, spots, hours, skip }: { venue: Point; showAt: number; spots: Spot[]; hours?: OpenHours; skip?: ReadonlySet<string> }): ShowPlan => {
  const arriveAt = showAt - ARRIVE_BEFORE;
  const left = spots.filter((spot) => !skip?.has(spot.id));
  const stops: PlanStop[] = [];
  let here: Point = venue;
  let by = arriveAt;

  /** 가깝고, 이 아티스트와 이어졌고, 확인된 곳일수록 먼저. latest 는 늦어도 그때 끝나야 하는 시각이다. */
  const pick = (pool: Spot[], latestStart: number): PlanStop | undefined => {
    let best: { score: number; stop: PlanStop } | undefined;
    for (const spot of pool) {
      if (stops.some((stop) => stop.spot.id === spot.id)) continue;
      const leg = legBetween(spot, here);
      const start = Math.min(by - leg.minutes - STAY, latestStart);
      if (start < DAY_START) continue;
      const open = hours?.(spot);
      if (!openFor(open, start, start + STAY)) continue;
      const score = leg.km + (spot.mine ? -2 : 0) + (spot.status === 'verified' ? -2 : spot.status ? 0.5 : 0);
      if (!best || score < best.score) {
        best = { score, stop: { spot, start, end: start + STAY, lunch: spot.food, leg, openUntil: open?.find(([from, until]) => from <= start && start + STAY <= until)?.[1] } };
      }
    }
    return best?.stop;
  };
  const add = (stop: PlanStop | undefined) => {
    if (!stop) return false;
    stops.unshift(stop);
    here = stop.spot;
    by = stop.start;
    return true;
  };

  const places = left.filter((spot) => !spot.food);
  const lunches = left.filter((spot) => spot.food);
  const sure = places.filter((spot) => spot.status === 'verified');
  // 확인된 장소가 둘레에 있으면 한 곳은 꼭 넣는다(가이드 3단계 완료 기준).
  add(pick(sure, 24 * 60)) || add(pick(places, 24 * 60));
  const more = showAt >= 19 * 60 ? 2 : 1;
  for (let count = 0; count < more; count += 1) {
    // 점심(11시~13시 시작)을 먹을 시간은 남겨 둔다.
    const next = pick(places, 24 * 60);
    if (!next || (lunches.length > 0 && next.start - STAY - 30 < LUNCH_FROM)) break;
    add(next);
  }
  const lunch = pick(lunches, LUNCH_UNTIL);
  if (lunch && lunch.start >= LUNCH_FROM) add(lunch);
  return { stops, arriveAt, showAt };
};

export const minutesOf = (time?: string): number | undefined => (time ? Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) : undefined);
export const timeOf = (minutes: number): string => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** 공연을 여행에 넣을 때 쓰는 번호. 공연 당일 화면이 이 번호로 공연을 알아본다. */
export const showStopId = (eventId: number) => `show-${eventId}`;
export const eventIdOfStop = (stopId: string): number | undefined => {
  const found = /^show-(\d+)$/.exec(stopId);
  return found ? Number(found[1]) : undefined;
};

/** 공연 날 챙길 것. 공연마다 다른 규칙은 지어내지 않고 예매처 안내를 보라고 한다. */
export const PACK: Array<{ key: string; name: Record<Lang, string>; note: Record<Lang, string> }> = [
  {
    key: 'id',
    name: { ko: '신분증 (해외 팬은 여권)', en: 'Passport or photo ID', ja: 'パスポートか写真付き身分証', 'zh-Hant': '護照或附照片的證件' },
    note: { ko: '예매한 이름과 같아야 해요', en: 'The name must match your booking', ja: '予約した名前と同じものが必要です', 'zh-Hant': '姓名必須與購票資料相同' },
  },
  {
    key: 'ticket',
    name: { ko: '티켓', en: 'Your ticket', ja: 'チケット', 'zh-Hant': '門票' },
    note: { ko: '종이인지 모바일인지 예매처에서 확인하세요', en: 'Check the seller for paper or mobile', ja: '紙かモバイルか、予約サイトで確認してください', 'zh-Hant': '請向售票網站確認是紙本票還是手機票' },
  },
  {
    key: 'battery',
    name: { ko: '보조 배터리', en: 'Power bank', ja: 'モバイルバッテリー', 'zh-Hant': '行動電源' },
    note: { ko: '모바일 티켓과 길 찾기에 필요해요', en: 'For mobile tickets and maps', ja: 'モバイルチケットと地図に使います', 'zh-Hant': '手機票和查地圖都會用到' },
  },
  {
    key: 'light',
    name: { ko: '응원봉과 건전지', en: 'Light stick and batteries', ja: 'ペンライトと電池', 'zh-Hant': '應援手燈與電池' },
    note: { ko: '들고 갈 수 있는 물건은 주최 측 안내를 보세요', en: 'Check what the organizer allows', ja: '持ち込めるものは主催者の案内をご覧ください', 'zh-Hant': '可攜帶的物品請看主辦單位公告' },
  },
];
