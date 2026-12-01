import type { SavedPlace } from './savedPlaces';

/**
 * 여행 기록 (여행 운영 가이드 4·6단계).
 * 서버 표(trip, trip_stop)는 아직 없다. 그때까지 이 브라우저에 여행 한 번 = 기록 한 묶음으로 남긴다.
 * 표가 생기면 같은 모양(status PLANNED/VISITED/SKIPPED/REPLACED, replacedBy)을 그대로 올린다.
 */
export const TRIPS_KEY = 'kride:trips.v1';
export const ACTIVE_TRIP_KEY = 'kride:active-trip';
const MAX_TRIPS = 30;

export type TripStopStatus = 'PLANNED' | 'VISITED' | 'SKIPPED' | 'REPLACED';

export interface TripStop {
    id: string;
    title: string;
    addr?: string;
    lat: number;
    lng: number;
    areaCode?: string;
    status: TripStopStatus;
    memo?: string;
    /** 이 장소 대신 고른 장소 이름 (REPLACED 일 때). */
    replacedBy?: string;
    /** 왜 바꿨는지: 비·웨이팅·임시 휴무. */
    reason?: 'rain' | 'waiting' | 'closed' | 'other';
    plannedTime?: string;
}

export interface Trip {
    id: string;
    title: string;
    travelDate: string;
    createdAt: number;
    source: 'saved' | 'route';
    stops: TripStop[];
}

function read(): Trip[] {
    if (typeof window === 'undefined') return [];
    try {
        const raw = window.localStorage.getItem(TRIPS_KEY);
        const trips = raw ? JSON.parse(raw) : [];
        return Array.isArray(trips) ? trips.filter((t) => t && typeof t.id === 'string' && Array.isArray(t.stops)) : [];
    } catch {
        return [];
    }
}

function write(trips: Trip[]): void {
    try { window.localStorage.setItem(TRIPS_KEY, JSON.stringify(trips.slice(0, MAX_TRIPS))); } catch { /* noop */ }
}

export function listTrips(): Trip[] {
    return read().sort((a, b) => b.travelDate.localeCompare(a.travelDate) || b.createdAt - a.createdAt);
}

export function getTrip(id: string | null | undefined): Trip | undefined {
    return id ? read().find((t) => t.id === id) : undefined;
}

export function getActiveTrip(): Trip | undefined {
    try { return getTrip(window.localStorage.getItem(ACTIVE_TRIP_KEY)); } catch { return undefined; }
}

export function setActiveTrip(id: string | null): void {
    try {
        if (id) window.localStorage.setItem(ACTIVE_TRIP_KEY, id);
        else window.localStorage.removeItem(ACTIVE_TRIP_KEY);
    } catch { /* noop */ }
}

export function createTrip(input: { title: string; travelDate: string; source: Trip['source']; places: (SavedPlace & { plannedTime?: string })[] }): Trip {
    const trip: Trip = {
        id: `trip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        title: input.title,
        travelDate: input.travelDate,
        createdAt: Date.now(),
        source: input.source,
        stops: input.places.map((p) => ({
            id: p.id, title: p.title, addr: p.addr, lat: p.lat, lng: p.lng, areaCode: p.areaCode,
            status: 'PLANNED' as const, plannedTime: p.plannedTime,
        })),
    };
    write([trip, ...read()]);
    setActiveTrip(trip.id);
    return trip;
}

export function saveTrip(trip: Trip): void {
    const trips = read();
    const index = trips.findIndex((t) => t.id === trip.id);
    if (index >= 0) trips[index] = trip; else trips.unshift(trip);
    write(trips);
}

export function deleteTrip(id: string): void {
    write(read().filter((t) => t.id !== id));
    try { if (window.localStorage.getItem(ACTIVE_TRIP_KEY) === id) window.localStorage.removeItem(ACTIVE_TRIP_KEY); } catch { /* noop */ }
}

export function updateStop(trip: Trip, stopId: string, patch: Partial<TripStop>): Trip {
    const next = { ...trip, stops: trip.stops.map((s) => (s.id === stopId ? { ...s, ...patch } : s)) };
    saveTrip(next);
    return next;
}

/** 대체 장소로 바꾸기: 원래 장소는 REPLACED 로 남기고, 바로 뒤에 새 장소를 PLANNED 로 넣는다. */
export function replaceStop(trip: Trip, stopId: string, replacement: Omit<TripStop, 'status'>, reason: TripStop['reason']): Trip {
    const stops: TripStop[] = [];
    for (const stop of trip.stops) {
        if (stop.id !== stopId) { stops.push(stop); continue; }
        stops.push({ ...stop, status: 'REPLACED', replacedBy: replacement.title, reason });
        if (!trip.stops.some((s) => s.id === replacement.id)) stops.push({ ...replacement, status: 'PLANNED' });
    }
    const next = { ...trip, stops };
    saveTrip(next);
    return next;
}

export function nextStop(trip: Trip | undefined): TripStop | undefined {
    return trip?.stops.find((s) => s.status === 'PLANNED');
}

export function tripProgress(trip: Trip): { visited: number; total: number; state: '예정' | '진행 중' | '완료' } {
    const counted = trip.stops.filter((s) => s.status !== 'REPLACED');
    const visited = counted.filter((s) => s.status === 'VISITED').length;
    const done = counted.every((s) => s.status !== 'PLANNED');
    const touched = counted.some((s) => s.status !== 'PLANNED');
    return { visited, total: counted.length, state: done && counted.length > 0 ? '완료' : touched ? '진행 중' : '예정' };
}
