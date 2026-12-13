// 도착 카드가 쓰는 계약과 불러오기. 서버 창구: /api/transit/nearby, /api/transit/arrivals
// (SDUI-server TransitController). 좌표는 요청에만 싣고 저장하지 않는다.

export type ArrivalRow = {
  kind: 'T' | 'B';
  name: string;
  line: string;
  toward: string;
  /** "4분" · "곧" · "출발" · "2역" */
  eta: string;
  /** 남은 초. 모르거나 떠난 차는 -1 */
  etaSec: number;
  /** 선로 위 차 위치 0~100 (100 = 내 정류장) */
  pos: number;
  status: string;
  extra: string;
  msg: string;
  gone: boolean;
};

export type ArrivalStop = {
  kind: 'subway' | 'bus';
  /** 화면에 보일 이름 */
  name: string;
  lines: string[];
  walk: number;
};

export type ArrivalResult = {
  stop: ArrivalStop;
  rows: ArrivalRow[];
  /** 역 찾기나 도착 정보 중 하나라도 가상 정보면 true */
  mock: boolean;
  /** 받은 시각(ms) */
  at: number;
};

function toNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

/** 장소에서 좌표를 읽는다. 한국 밖이거나 없으면 null — 카드를 붙이지 않는다. */
export function readTransitCoords(place: Record<string, any> | null | undefined): { lat: number; lng: number } | null {
  if (!place) return null;
  const lat = toNumber(place.lat ?? place.latitude ?? place.mapY ?? place.y);
  const lng = toNumber(place.lng ?? place.lon ?? place.longitude ?? place.mapX ?? place.x);
  if (lat === undefined || lng === undefined) return null;
  if (lat < 33 || lat > 39 || lng < 124 || lng > 132) return null;
  return { lat, lng };
}

async function getJson(url: string, signal?: AbortSignal) {
  const res = await fetch(url, { headers: { Accept: 'application/json' }, signal, cache: 'no-store' });
  if (!res.ok) throw new Error(`transit_${res.status}`);
  return res.json();
}

/** 좌표 → 가장 가까운 역(없으면 버스 정류소) → 지금 오는 차 3대. 탈 곳이 없으면 null. */
export async function fetchArrival(lat: number, lng: number, signal?: AbortSignal): Promise<ArrivalResult | null> {
  const near = await getJson(`/api/transit/nearby?${new URLSearchParams({ lat: String(lat), lng: String(lng) })}`, signal);
  const subway = Array.isArray(near?.subway) ? near.subway[0] : undefined;
  const bus = Array.isArray(near?.bus) ? near.bus[0] : undefined;
  let stop: ArrivalStop;
  let query: URLSearchParams;
  let placeMock: boolean;
  if (subway?.station) {
    stop = { kind: 'subway', name: String(subway.station).includes('역') ? String(subway.station) : `${subway.station}역`, lines: Array.isArray(subway.lines) ? subway.lines : [], walk: Number(subway.walk) || 0 };
    query = new URLSearchParams({ type: 'subway', station: String(subway.station), walk: String(stop.walk) });
    placeMock = near?.mode?.subway === 'mock';
  } else if (bus?.id) {
    stop = { kind: 'bus', name: String(bus.name), lines: [], walk: Number(bus.walk) || 0 };
    query = new URLSearchParams({ type: 'gbus', stop: String(bus.id), walk: String(stop.walk) });
    placeMock = near?.mode?.bus === 'mock';
  } else {
    return null;
  }
  const arrivals = await getJson(`/api/transit/arrivals?${query}`, signal);
  const rows: ArrivalRow[] = Array.isArray(arrivals?.rows) ? arrivals.rows : [];
  return { stop, rows, mock: placeMock || arrivals?.mode === 'mock', at: Date.now() };
}

/** 받은 뒤 흐른 초만큼 줄인 남은 시간 글. 서버 규칙(TransitRules.present)과 같은 경계값. */
export function liveEta(row: ArrivalRow, elapsedSec: number): { eta: string; minutes: number | null } {
  if (row.gone || row.etaSec < 0) return { eta: row.eta, minutes: null };
  const left = Math.max(0, row.etaSec - elapsedSec);
  if (left <= 30) return { eta: '곧', minutes: 0 };
  const minutes = Math.ceil(left / 60);
  return { eta: `${minutes}분`, minutes };
}

/** 걸어가고 남는 분 → 한마디. */
export function spareMessage(minutes: number | null, walk: number, fallback: string): string {
  if (minutes === null) return fallback;
  if (minutes === 0) return walk > 1 ? '다음 차 타요' : '지금 타요';
  const spare = minutes - walk;
  return spare < 0 ? '다음 차 타요' : spare <= 1 ? '지금 나가요' : spare <= 4 ? '슬슬 준비해요' : '여유 있어요';
}
