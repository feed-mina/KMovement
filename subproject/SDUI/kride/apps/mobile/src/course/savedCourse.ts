/**
 * 웹 metadata-project/lib/travel/savedCourse.ts 를 그대로 옮긴 계산이다(순서와 도착 시각이 웹과 같아야 한다).
 * 여기를 고치면 웹도 함께 고친다. 시험: __tests__/savedCourse.test.ts (웹의 시험과 같은 값).
 */
export interface SavedPlace {
    id: string;
    title: string;
    addr?: string;
    lat: number;
    lng: number;
    areaCode?: string;
    contentTypeId?: string;
}

/** 두 좌표 사이 거리(km). 웹 components/fields/kride/maps/routeSummary.ts 와 같다. */
export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
    const R = 6371;
    const dLat = ((b.lat - a.lat) * Math.PI) / 180;
    const dLng = ((b.lng - a.lng) * Math.PI) / 180;
    const lat1 = (a.lat * Math.PI) / 180;
    const lat2 = (b.lat * Math.PI) / 180;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * 저장한 장소로 하루 코스 (여행 운영 가이드 1단계).
 * 가까운 곳부터 잇되, 운영시간 표(poi_visit_policy)를 읽어 문 닫힌 시간에 도착하면 경고한다.
 * 운영시간 형식: weekly {"0".."6": [[분,분],...]} 0=월요일, [] = 휴무. dateOverrides {"YYYY-MM-DD": [...]}.
 */

export type Intervals = number[][];

export interface VisitHours {
    /** verified = 검수 완료, unverified = 공공데이터(확인 필요). */
    status: 'verified' | 'unverified';
    weekly: Record<string, Intervals>;
    dateOverrides?: Record<string, Intervals>;
    note?: string | null;
    sourceUrl?: string | null;
}

export type StopStatus =
    | 'open'          // 도착 시각에 영업 중
    | 'wait'          // 도착했는데 아직 안 열어서 여는 시간까지 기다림
    | 'closed-day'    // 그날 휴무
    | 'closed-time'   // 도착 시각에 이미 닫음
    | 'unknown';      // 운영시간 자료 없음

export interface CourseStop {
    place: SavedPlace;
    /** 그날 0시부터 분. */
    arrive: number;
    leave: number;
    status: StopStatus;
    hours?: VisitHours;
    todayIntervals?: Intervals;
    /** 다음 장소까지 거리·어림 시간. 마지막 장소는 없음. */
    legKm?: number;
    legMinutes?: number;
}

/** 같은 기준(1km당 15분)을 코스 화면 전체가 쓴다. routeSummary.estimateMinutes 와 맞춘다. */
export const MINUTES_PER_KM = 15;
export const DEFAULT_STAY_MINUTES = 60;
export const DEFAULT_START_MINUTES = 10 * 60;

export function legMinutes(km: number): number {
    return Math.max(5, Math.round(km * MINUTES_PER_KM));
}

function validIntervals(value: unknown): value is Intervals {
    return Array.isArray(value) && value.every((i) => Array.isArray(i) && i.length === 2
        && i.every((v) => Number.isInteger(v)) && 0 <= i[0] && i[0] < i[1] && i[1] <= 1440);
}

/** 월요일=0 기준 요일 번호 (서버 recommendation_policy 와 같다). */
export function weekdayIndex(isoDate: string): number {
    const [y, m, d] = isoDate.split('-').map(Number);
    const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=일요일
    return (day + 6) % 7;
}

/** 그날 영업 구간. 자료가 없거나 형식이 틀리면 undefined(모름), 휴무면 []. */
export function intervalsOn(hours: VisitHours | undefined, isoDate: string): Intervals | undefined {
    if (!hours || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return undefined;
    const override = hours.dateOverrides?.[isoDate];
    const value = override !== undefined ? override : hours.weekly?.[String(weekdayIndex(isoDate))];
    return validIntervals(value) ? value : undefined;
}

export function formatClock(minutes: number): string {
    const m = Math.max(0, Math.round(minutes));
    const h = Math.floor(m / 60) % 24;
    return `${String(h).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

export function formatIntervals(intervals: Intervals | undefined): string {
    if (!intervals) return '운영시간 자료 없음';
    if (intervals.length === 0) return '휴무';
    if (intervals.length === 1 && intervals[0][0] === 0 && intervals[0][1] === 1440) return '24시간';
    return intervals.map(([a, b]) => `${formatClock(a)}~${b === 1440 ? '24:00' : formatClock(b)}`).join(', ');
}

/** 도착 시각 기준 상태와, 기다려야 하면 실제 시작 시각. */
export function checkArrival(intervals: Intervals | undefined, arrive: number, stay: number): { status: StopStatus; start: number } {
    if (!intervals) return { status: 'unknown', start: arrive };
    if (intervals.length === 0) return { status: 'closed-day', start: arrive };
    const open = intervals.find(([a, b]) => a <= arrive && arrive + Math.min(stay, 30) <= b);
    if (open) return { status: 'open', start: arrive };
    const later = intervals.filter(([a]) => a > arrive).sort((x, y) => x[0] - y[0])[0];
    // 2시간 안에 열면 기다렸다 들어간다. 더 늦게 열면 순서를 바꾸는 편이 낫다.
    if (later && later[0] - arrive <= 120) return { status: 'wait', start: later[0] };
    return { status: 'closed-time', start: arrive };
}

function openingMinute(hours: VisitHours | undefined, isoDate: string): number {
    const intervals = intervalsOn(hours, isoDate);
    return intervals && intervals.length > 0 ? Math.min(...intervals.map(([a]) => a)) : Number.POSITIVE_INFINITY;
}

/**
 * 가까운 곳부터 잇기. 첫 장소는 그날 가장 일찍 여는 곳(운영시간 자료가 없으면 저장한 첫 장소).
 * 휴무인 장소는 맨 뒤로 보낸다.
 */
export function orderPlaces(places: SavedPlace[], hoursById: Record<string, VisitHours>, isoDate: string): SavedPlace[] {
    if (places.length <= 1) return [...places];
    const closed = places.filter((p) => intervalsOn(hoursById[p.id], isoDate)?.length === 0);
    const rest = places.filter((p) => !closed.includes(p));
    if (rest.length === 0) return closed;
    const first = [...rest].sort((a, b) => openingMinute(hoursById[a.id], isoDate) - openingMinute(hoursById[b.id], isoDate))[0];
    const ordered = [first];
    const remaining = rest.filter((p) => p !== first);
    while (remaining.length > 0) {
        const last = ordered[ordered.length - 1];
        let best = 0;
        let bestKm = Number.POSITIVE_INFINITY;
        remaining.forEach((p, i) => {
            const km = haversineKm(last, p);
            if (km < bestKm) { bestKm = km; best = i; }
        });
        ordered.push(remaining.splice(best, 1)[0]);
    }
    return [...ordered, ...closed];
}

export function buildCourse(
    places: SavedPlace[],
    hoursById: Record<string, VisitHours>,
    isoDate: string,
    startMinutes = DEFAULT_START_MINUTES,
    stayMinutes = DEFAULT_STAY_MINUTES,
): CourseStop[] {
    const ordered = orderPlaces(places, hoursById, isoDate);
    const stops: CourseStop[] = [];
    let clock = startMinutes;
    ordered.forEach((place, index) => {
        const hours = hoursById[place.id];
        const todayIntervals = intervalsOn(hours, isoDate);
        const { status, start } = checkArrival(todayIntervals, clock, stayMinutes);
        const leave = status === 'closed-day' || status === 'closed-time' ? start : start + stayMinutes;
        const next = ordered[index + 1];
        const legKm = next ? Math.round(haversineKm(place, next) * 10) / 10 : undefined;
        const minutes = legKm !== undefined ? legMinutes(legKm) : undefined;
        stops.push({ place, arrive: start, leave, status, hours, todayIntervals, legKm, legMinutes: minutes });
        clock = leave + (minutes ?? 0);
    });
    return stops;
}

export function countConflicts(stops: CourseStop[]): number {
    return stops.filter((s) => s.status === 'closed-day' || s.status === 'closed-time').length;
}

export const STOP_STATUS_LABEL: Record<StopStatus, string> = {
    open: '영업 중 도착',
    wait: '여는 시간까지 기다림',
    'closed-day': '이날 휴무',
    'closed-time': '도착 시각엔 문 닫음',
    unknown: '시간 확인 필요',
};

/** 서울 기준 오늘 날짜 (YYYY-MM-DD). */
export function seoulToday(now = new Date()): string {
    const parts = new Intl.DateTimeFormat('en', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
    return ['year', 'month', 'day'].map((type) => parts.find((part) => part.type === type)!.value).join('-');
}
