import { readSavedPlaces, readSavedIds, writeSavedIds, writeSavedDetails, isValidPlace, type SavedPlace } from './savedPlaces';
import { listTrips, replaceAllTrips, setTripRemote, type Trip } from './trips';
import { json, travelRequest } from './travelApi';

/**
 * 로그인했을 때 저장 장소·여행 기록을 계정(V131 표)과 맞춘다.
 * - 로그인 전에 이 브라우저에 모아 둔 것은 처음 로그인한 계정으로 올린다.
 * - 다른 계정이 로그인하면 앞 사람 것은 올리지 않고, 그 계정의 서버 목록으로 바꿔 보여 준다.
 * - 맞춘 뒤에는 하트·여행 상태를 바꿀 때마다 서버에도 바로 쓴다(실패해도 화면은 브라우저 값으로 계속).
 */
export const ACCOUNT_KEY = 'kride:travel-account';

interface ServerPlace { id: string; title: string; addr?: string | null; lat: number; lng: number; areaCode?: string | null; contentTypeId?: string | null; savedAt?: string | null }
interface ServerTrip { id: number; title: string; travelDate: string; source: 'saved' | 'route'; createdAt?: string | null; stops: Trip['stops'] }

let syncedFor: string | null = null;
let running: Promise<void> | null = null;

export function isAccountSyncOn(): boolean { return syncedFor !== null; }

function lastAccount(): string | null {
    try { return window.localStorage.getItem(ACCOUNT_KEY); } catch { return null; }
}

function clean<T extends object>(value: T): T {
    return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== null && v !== undefined)) as T;
}

export function fromServerPlace(p: ServerPlace): SavedPlace {
    return clean({ id: p.id, title: p.title, addr: p.addr ?? undefined, lat: p.lat, lng: p.lng, areaCode: p.areaCode ?? undefined,
        contentTypeId: p.contentTypeId ?? undefined, savedAt: p.savedAt ? Date.parse(p.savedAt) || Date.now() : Date.now() });
}

export function fromServerTrip(t: ServerTrip, localId?: string): Trip {
    return {
        id: localId ?? `srv-${t.id}`,
        serverId: t.id,
        title: t.title,
        travelDate: t.travelDate,
        source: t.source,
        createdAt: t.createdAt ? Date.parse(t.createdAt) || Date.now() : Date.now(),
        stops: t.stops.map((s) => clean({ ...s })),
    };
}

function toServerTrip(t: Trip) {
    return { title: t.title, travelDate: t.travelDate, source: t.source, stops: t.stops };
}

/** 서버 목록으로 하트 목록·상세를 바꾼다. 좌표 없는 예전 하트(상세 없음)는 이 브라우저에 남긴다. */
function applyPlaces(server: ServerPlace[]): void {
    const places = server.map(fromServerPlace).filter(isValidPlace);
    const keepOld = readSavedIds().filter((id) => !readSavedPlaces().some((p) => p.id === id) && !places.some((p) => p.id === id));
    writeSavedIds([...places.map((p) => p.id), ...keepOld]);
    writeSavedDetails(Object.fromEntries(places.map((p) => [p.id, p])));
}

async function pushTrip(trip: Trip): Promise<Trip | null> {
    const saved = trip.serverId
        ? await travelRequest<ServerTrip>(`/api/v1/travel/me/trips/${trip.serverId}`, { method: 'PUT', body: json(toServerTrip(trip)) })
        : await travelRequest<ServerTrip>('/api/v1/travel/me/trips', { method: 'POST', body: json(toServerTrip(trip)) });
    return saved ? fromServerTrip(saved, trip.id) : null;
}

async function syncTrips(sameAccount: boolean): Promise<void> {
    const server = await travelRequest<ServerTrip[]>('/api/v1/travel/me/trips');
    const byId = new Map(server.map((t) => [t.id, t]));
    const result: Trip[] = [];
    const local = sameAccount ? listTrips() : [];
    for (const trip of local) {
        if (!trip.serverId) {
            try { const pushed = await pushTrip(trip); if (pushed) result.push(pushed); } catch { result.push(trip); }
        } else if (byId.has(trip.serverId)) {
            result.push(fromServerTrip(byId.get(trip.serverId)!, trip.id));
            byId.delete(trip.serverId);
        }
        // serverId 가 있는데 서버에 없으면 다른 기기에서 지운 기록이다 → 여기서도 뺀다.
    }
    for (const t of byId.values()) result.push(fromServerTrip(t));
    replaceAllTrips(result);
}

/** 로그인한 계정 하나에 대해 한 번 맞춘다. 같은 계정으로 다시 부르면 바로 끝난다. */
export function syncAccount(account: string): Promise<void> {
    if (syncedFor === account) return Promise.resolve();
    if (running) return running;
    running = (async () => {
        const previous = lastAccount();
        const sameAccount = previous === null || previous === account;
        const places = await travelRequest<ServerPlace[]>('/api/v1/travel/me/saved-places/import', {
            method: 'POST',
            body: json({ places: sameAccount ? readSavedPlaces() : [] }),
        });
        applyPlaces(places ?? []);
        await syncTrips(sameAccount);
        try { window.localStorage.setItem(ACCOUNT_KEY, account); } catch { /* noop */ }
        syncedFor = account;
        setTripRemote({
            save: (trip) => pushTrip(trip).then((pushed) => pushed?.serverId).catch(() => undefined),
            remove: (trip) => { if (trip.serverId) void travelRequest(`/api/v1/travel/me/trips/${trip.serverId}`, { method: 'DELETE' }).catch(() => undefined); },
        });
    })().finally(() => { running = null; });
    return running;
}

export function stopAccountSync(): void {
    syncedFor = null;
    setTripRemote(null);
}

/** 하트 저장·해제를 계정에도 쓴다. 로그인해서 맞춘 뒤에만. */
export function pushSavedPlace(place: SavedPlace | null): void {
    if (!syncedFor || !place) return;
    void travelRequest('/api/v1/travel/me/saved-places', { method: 'PUT', body: json(place) }).catch(() => undefined);
}

export function pullSavedPlace(id: string): void {
    if (!syncedFor) return;
    void travelRequest(`/api/v1/travel/me/saved-places?placeKey=${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => undefined);
}

/** 테스트용: 모듈 상태 초기화. */
export function resetAccountSyncForTest(): void { syncedFor = null; running = null; setTripRemote(null); }
