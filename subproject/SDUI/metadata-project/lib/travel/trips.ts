import { travelOwner, travelStorageKey, notifyTravelState } from './travelStorage';
import type { SavedPlace } from './savedPlaces';

/**
 * 여행 기록 (여행 운영 가이드 4·6단계).
 * 이 브라우저에 여행 한 번 = 기록 한 묶음으로 남기고, 로그인해 있으면 계정 표(trip, trip_stop, V131)에도 같은 모양으로 쓴다
 * (lib/travel/accountSync.ts 가 setTripRemote 로 연결). 서버 쓰기가 실패해도 브라우저 기록은 남는다.
 */
export const TRIPS_KEY = 'kride:trips.v1';
export const ACTIVE_TRIP_KEY = 'kride:active-trip';
const DELETED_TRIPS_KEY = 'kride:travel-trip-deletes';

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
    /** 계정에 올라간 기록이면 서버 번호. */
    serverId?: number;
    /** Local changes not yet acknowledged by the account server. */
    pendingSync?: boolean;
    title: string;
    travelDate: string;
    createdAt: number;
    source: 'saved' | 'route';
    stops: TripStop[];
}

export interface TripRemote {
    /** 새 기록이면 서버 번호를 돌려준다. */
    save: (trip: Trip) => Promise<number | undefined>;
    remove: (trip: Trip) => void;
}
let remote: TripRemote | null = null;

export function setTripRemote(next: TripRemote | null): void { if (remote !== next) inFlight.clear(); remote = next; }

/** 같은 기록의 쓰기는 차례로 보낸다. 첫 저장(POST)이 끝나기 전에 또 바꿔도 기록이 두 개 생기지 않게. */
const inFlight = new Map<string, Promise<number | undefined>>();

function sendToAccount(trip: Trip): void {
    const target = remote;
    if (!target) return;
    const owner = travelOwner();
    const before = inFlight.get(trip.id) ?? Promise.resolve(trip.serverId);
    const after = before
        .then((knownId) => remote === target && owner === travelOwner() && read().some(t => t.id === trip.id) ? target.save(knownId ? { ...trip, serverId: knownId } : trip) : undefined)
        .then((serverId) => {
            if (remote === target && owner === travelOwner() && serverId) {
                const trips = read();
                const index = trips.findIndex((t) => t.id === trip.id);
                if (index >= 0) {
                    const current = trips[index];
                    const unchanged = JSON.stringify(current.stops) === JSON.stringify(trip.stops) && current.title === trip.title && current.travelDate === trip.travelDate && current.source === trip.source;
                    trips[index] = { ...current, serverId, pendingSync: unchanged ? false : current.pendingSync }; write(trips);
                }
            }
            return serverId;
        })
        .catch(() => undefined);
    inFlight.set(trip.id, after);
    void after.finally(() => { if (inFlight.get(trip.id) === after) inFlight.delete(trip.id); });
}

function read(): Trip[] {
    if (typeof window === 'undefined') return [];
    try {
        const raw = window.localStorage.getItem(travelStorageKey(TRIPS_KEY));
        const trips = raw ? JSON.parse(raw) : [];
        return Array.isArray(trips) ? trips.filter((t) => t && typeof t.id === 'string' && Array.isArray(t.stops)) : [];
    } catch {
        return [];
    }
}

function write(trips: Trip[]): void {
    try { window.localStorage.setItem(travelStorageKey(TRIPS_KEY), JSON.stringify(trips)); } catch { /* noop */ }
    notifyTravelState();
}

export function listTrips(): Trip[] {
    return read().sort((a, b) => b.travelDate.localeCompare(a.travelDate) || b.createdAt - a.createdAt);
}

export function getTrip(id: string | null | undefined): Trip | undefined {
    return id ? read().find((t) => t.id === id) : undefined;
}

export function getActiveTrip(): Trip | undefined {
    try { return getTrip(window.localStorage.getItem(travelStorageKey(ACTIVE_TRIP_KEY))); } catch { return undefined; }
}

export function setActiveTrip(id: string | null): void {
    try {
        if (id) window.localStorage.setItem(travelStorageKey(ACTIVE_TRIP_KEY), id);
        else window.localStorage.removeItem(travelStorageKey(ACTIVE_TRIP_KEY));
    } catch { /* noop */ }
}

export function createTrip(input: { title: string; travelDate: string; source: Trip['source']; places: (SavedPlace & { plannedTime?: string })[] }): Trip {
    const trip: Trip = {
        id: `trip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        title: input.title,
        travelDate: input.travelDate,
        createdAt: Date.now(),
        source: input.source,
        pendingSync: Boolean(travelOwner()),
        stops: input.places.map((p) => ({
            id: p.id, title: p.title, addr: p.addr, lat: p.lat, lng: p.lng, areaCode: p.areaCode,
            status: 'PLANNED' as const, plannedTime: p.plannedTime,
        })),
    };
    write([trip, ...read()]);
    setActiveTrip(trip.id);
    sendToAccount(trip);
    return trip;
}

export function saveTrip(trip: Trip): void {
    const trips = read();
    const index = trips.findIndex((t) => t.id === trip.id);
    // 서버 번호는 화면이 들고 있던 옛 복사본보다 저장된 값이 맞다.
    const merged = { ...trip, serverId: trip.serverId ?? trips[index]?.serverId, pendingSync: Boolean(travelOwner()) };
    if (index >= 0) trips[index] = merged; else trips.unshift(merged);
    write(trips);
    sendToAccount(merged);
}

/** 계정과 맞춘 결과로 통째로 바꾼다(서버로 다시 보내지 않음). */
export function replaceAllTrips(trips: Trip[]): void {
    write(trips);
}

export interface TripDeletion { id: string; serverId?: number }
export function pendingTripDeletes(): TripDeletion[] {
    try {
        const value = JSON.parse(window.localStorage.getItem(travelStorageKey(DELETED_TRIPS_KEY)) ?? '[]');
        return Array.isArray(value) ? value : [];
    } catch { return []; }
}
function writeTripDeletes(items: TripDeletion[]): void {
    try { window.localStorage.setItem(travelStorageKey(DELETED_TRIPS_KEY), JSON.stringify(items)); } catch { /* noop */ }
    notifyTravelState();
}
export function acknowledgeTripDeletion(id: string): void {
    writeTripDeletes(pendingTripDeletes().filter(t => t.id !== id));
}
export function deleteTrip(id: string): void {
    const target = read().find((t) => t.id === id);
    if (target && travelOwner()) writeTripDeletes([...pendingTripDeletes().filter(t => t.id !== id), { id, serverId: target.serverId }]);
    write(read().filter((t) => t.id !== id));
    if (target) remote?.remove(target);
    try { if (window.localStorage.getItem(travelStorageKey(ACTIVE_TRIP_KEY)) === id) window.localStorage.removeItem(travelStorageKey(ACTIVE_TRIP_KEY)); } catch { /* noop */ }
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
