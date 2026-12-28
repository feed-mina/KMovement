import { readSavedPlaces, readSavedIds, writeSavedIds, writeSavedDetails, isValidPlace, type SavedPlace } from './savedPlaces';
import { listTrips, replaceAllTrips, setTripRemote, pendingTripDeletes, acknowledgeTripDeletion, type Trip } from './trips';
import { json, travelRequest } from './travelApi';
import { listCollected, mergeCollected, replaceCollected, setBlockRemote, type CollectedBlock } from '@/lib/blocks/blockBook';
import { parseBlockModel } from '@/lib/blocks/blockModel';
import { acknowledgePhotoRemovals, applyServerPhotoBlocks, listPhotoBlocks, pendingPhotoRemovals, setPhotoRemote, type PhotoBlock } from '@/lib/blocks/photoBlock';

/**
 * 로그인했을 때 저장 장소·여행 기록을 계정(V131 표)과 맞춘다.
 * - 로그인 전에 이 브라우저에 모아 둔 것은 처음 로그인한 계정으로 올린다.
 * - 다른 계정이 로그인하면 앞 사람 것은 올리지 않고, 그 계정의 서버 목록으로 바꿔 보여 준다.
 * - 맞춘 뒤에는 하트·여행 상태를 바꿀 때마다 서버에도 바로 쓴다(실패해도 화면은 브라우저 값으로 계속).
 */
import { ACCOUNT_KEY, selectTravelOwner, travelOwner, travelStorageKey, needsLegacyImport, finishLegacyImport, resetTravelOwnerForTest, notifyTravelState } from './travelStorage';
export { ACCOUNT_KEY };

interface ServerPlace { id: string; title: string; addr?: string | null; lat: number; lng: number; areaCode?: string | null; contentTypeId?: string | null; savedAt?: string | null }
/** verifiedBy 는 V134 부터 있다. 그 전 서버는 보내지 않는다(방문 체크로 본다). */
interface ServerBlock { placeKey: string; blockId: string; title: string; collectedAtMs: number; verifiedBy?: string | null }
/** 사진 블록(V135). 모양은 웹의 블록 규칙(parseBlockModel)으로 다시 검사해서 받는다. */
interface ServerPhotoBlock { clientId: string; name: string; size: number[]; palette: string[]; voxels: number[][]; madeAtMs: number }
interface ServerTrip { id: number; title: string; travelDate: string; source: 'saved' | 'route'; createdAt?: string | null; stops: Trip['stops'] }

let syncedFor: string | null = null;
let running: Promise<void> | null = null;
let controller: AbortController | null = null;
let generation = 0;

function requestFor<T>(account: string, signal: AbortSignal, path: string, init: RequestInit = {}): Promise<T> {
    if (signal.aborted || travelOwner() !== account) return Promise.reject(new Error('Account changed'));
    return travelRequest<T>(path, { ...init, signal, headers: { ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers, 'X-Kride-Travel-Account': account } });
}


export function isAccountSyncOn(): boolean { return syncedFor !== null; }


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

/** 서버의 저장 시각은 날짜 글자라서 숫자 savedAt 을 함께 보내면 400 으로 거절한다. 저장 시각은 서버가 정하니 빼고 보낸다. */
function toServerPlace({ id, title, addr, lat, lng, areaCode, contentTypeId }: SavedPlace) {
    return { id, title, addr, lat, lng, areaCode, contentTypeId };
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

async function pushTrip(trip: Trip, account: string, signal: AbortSignal): Promise<Trip | null> {
    const saved = trip.serverId
        ? await requestFor<ServerTrip>(account, signal, `/api/v1/travel/me/trips/${trip.serverId}`, { method: 'PUT', body: json(toServerTrip(trip)) })
        : await requestFor<ServerTrip>(account, signal, '/api/v1/travel/me/trips', { method: 'POST', body: json(toServerTrip(trip)), headers: { 'X-Kride-Travel-Trip-Key': trip.id } });
    return saved ? fromServerTrip(saved, trip.id) : null;
}

async function syncTrips(account: string, signal: AbortSignal): Promise<void> {
    const server = await requestFor<ServerTrip[]>(account, signal, '/api/v1/travel/me/trips');
    if (signal.aborted || travelOwner() !== account || !Array.isArray(server)) throw new Error('Travel sync interrupted');
    const byId = new Map(server.map((t) => [t.id, t]));
    const result: Trip[] = [];
    const local = listTrips();
    for (const trip of local) {
        if (!trip.serverId || trip.pendingSync) {
            if (trip.serverId && !byId.has(trip.serverId)) { result.push(trip); continue; }
            try {
                const pushed = await pushTrip(trip, account, signal);
                if (pushed?.serverId) byId.delete(pushed.serverId);
                result.push(pushed ?? trip);
            } catch { result.push(trip); }
            if (trip.serverId) byId.delete(trip.serverId);
        } else if (byId.has(trip.serverId)) {
            result.push(fromServerTrip(byId.get(trip.serverId)!, trip.id));
            byId.delete(trip.serverId);
        }
        else if (server.length >= 50) result.push(trip); // truncated list cannot prove deletion
    }
    for (const t of byId.values()) result.push(fromServerTrip(t));
    if (signal.aborted || travelOwner() !== account) throw new Error('Account changed');
    replaceAllTrips(result);
}

const BLOCK_IMPORT_MAX = 200;
/** 받은 블록을 서버에 올리고 서버가 합쳐 준 목록을 받는다. 받은 기록은 쌓이기만 해서 여러 번 올려도 결과가 같다. */
async function pushBlocks(account: string, signal: AbortSignal, blocks: CollectedBlock[]): Promise<CollectedBlock[]> {
    const server = await requestFor<ServerBlock[]>(account, signal, '/api/v1/travel/me/block-souvenirs/import', {
        method: 'POST',
        body: json({ souvenirs: blocks.map((b) => ({ placeKey: b.placeKey, blockId: b.blockId, title: b.title, collectedAtMs: b.collectedAt, verifiedBy: b.proof === 'location' ? 'LOCATION' : 'VISIT_CHECK' })) }),
    });
    if (!Array.isArray(server)) throw new Error('Block sync interrupted');
    return server.map((b) => ({ placeKey: b.placeKey, blockId: b.blockId, title: b.title, collectedAt: b.collectedAtMs, proof: b.verifiedBy === 'LOCATION' ? 'location' : 'visit' }));
}

/**
 * 블록 기념품(V133 · V134)을 계정과 맞춘다. 이 기기에 모은 것을 올리고, 서버에 있던 것과 합쳐 보여 준다.
 * 저장 장소 · 여행 기록 맞추기와 따로 돈다: 서버가 아직 이 주소를 모르거나 실패해도 그쪽은 그대로 끝난다.
 */
async function syncBlocks(account: string, signal: AbortSignal): Promise<void> {
    const local = listCollected();
    let server: CollectedBlock[] = [];
    for (let i = 0; i === 0 || i < local.length; i += BLOCK_IMPORT_MAX) {
        server = await pushBlocks(account, signal, local.slice(i, i + BLOCK_IMPORT_MAX));
    }
    if (signal.aborted || travelOwner() !== account) return;
    // 올리는 사이에 새로 받은 블록이 있으면 함께 남긴다.
    replaceCollected(mergeCollected(listCollected(), server));
}

/** 한 번에 올리는 사진 블록 수. 블록 하나가 수십 KB 라 작게 나눈다(서버 한도 10). */
const PHOTO_SYNC_MAX = 5;
let photoWrites: Promise<void> = Promise.resolve();

async function pushPhotoBlocks(account: string, signal: AbortSignal, blocks: PhotoBlock[], removedIds: string[]): Promise<PhotoBlock[]> {
    const server = await requestFor<ServerPhotoBlock[]>(account, signal, '/api/v1/travel/me/photo-blocks/sync', {
        method: 'POST',
        body: json({
            blocks: blocks.map((b) => ({ clientId: b.id, name: b.model.name, size: b.model.size, palette: b.model.palette, voxels: b.model.voxels, madeAtMs: b.madeAt })),
            removedIds,
        }),
    });
    if (!Array.isArray(server)) throw new Error('Photo block sync interrupted');
    const result: PhotoBlock[] = [];
    for (const b of server) {
        const model = parseBlockModel({ id: 'photo', name: b?.name, size: b?.size, palette: b?.palette, voxels: b?.voxels });
        if (model && typeof b.clientId === 'string' && b.clientId && Number.isFinite(b.madeAtMs)) result.push({ id: b.clientId, model, madeAt: b.madeAtMs, synced: true });
    }
    return result;
}

/**
 * 사진 블록(V135)을 계정과 맞춘다. 이 기기에서 지운 것을 알리고, 아직 올리지 않은 것을 올리고, 서버 목록으로 바꿔 보여 준다.
 * 블록 기념품처럼 여행 맞추기와 따로 돈다: 서버가 아직 이 주소를 모르거나 실패하면 이 기기의 값이 그대로 남는다.
 */
function syncPhotoBlocks(account: string, signal: AbortSignal): Promise<void> {
    const run = async () => {
        const removed = pendingPhotoRemovals();
        const fresh = listPhotoBlocks().filter((b) => !b.synced && !removed.includes(b.id));
        let server: PhotoBlock[] = [];
        for (let i = 0; i === 0 || i < fresh.length; i += PHOTO_SYNC_MAX) {
            server = await pushPhotoBlocks(account, signal, fresh.slice(i, i + PHOTO_SYNC_MAX), i === 0 ? removed : []);
        }
        if (signal.aborted || travelOwner() !== account) return;
        acknowledgePhotoRemovals(removed);
        applyServerPhotoBlocks(server, fresh.map((b) => b.id));
    };
    // 만들기 · 지우기가 겹쳐도 하나씩 차례로 맞춘다.
    photoWrites = photoWrites.then(run, run).catch(() => undefined);
    return photoWrites;
}

/** Invalidate the old session before selecting a new local namespace. */
export function prepareTravelAccount(account: string | null): void {
    if (travelOwner() === account) return;
    generation++;
    controller?.abort();
    controller = null;
    running = null;
    syncedFor = null;
    setTripRemote(null);
    setBlockRemote(null);
    setPhotoRemote(null);
    selectTravelOwner(account);
}
type PlaceChange = { id: string; place: SavedPlace | null };
function pendingPlaces(): PlaceChange[] {
    try {
        const value = JSON.parse(window.localStorage.getItem(travelStorageKey('kride:travel-pending-places')) ?? '[]');
        return Array.isArray(value) ? value : [];
    } catch { return []; }
}
function storePending(changes: PlaceChange[]): void {
    window.localStorage.setItem(travelStorageKey('kride:travel-pending-places'), JSON.stringify(changes));
    notifyTravelState();
}
let placeWrites: Promise<void> = Promise.resolve();
function queuePlace(id: string, place: SavedPlace | null): void {
    try { storePending([...pendingPlaces().filter(c => c.id !== id), { id, place }]); } catch { /* storage blocked */ }
}
async function flushPlaces(account: string, signal: AbortSignal): Promise<void> {
    for (const change of pendingPlaces()) {
        if (signal.aborted || travelOwner() !== account) throw new Error('Account changed');
        if (change.place) await requestFor(account, signal, '/api/v1/travel/me/saved-places', { method: 'PUT', body: json(toServerPlace(change.place)) });
        else await requestFor(account, signal, '/api/v1/travel/me/saved-places?placeKey=' + encodeURIComponent(change.id), { method: 'DELETE' });
        if (signal.aborted || travelOwner() !== account) throw new Error('Account changed');
        storePending(pendingPlaces().filter(c => c.id !== change.id || JSON.stringify(c) !== JSON.stringify(change)));
    }
}
async function flushTripDeletes(account: string, signal: AbortSignal): Promise<void> {
    for (const item of pendingTripDeletes()) {
        if (signal.aborted || travelOwner() !== account) throw new Error('Account changed');
        const query = item.serverId ? 'tripId=' + item.serverId : 'clientKey=' + encodeURIComponent(item.id);
        await requestFor(account, signal, '/api/v1/travel/me/trips?' + query, { method: 'DELETE' });
        if (signal.aborted || travelOwner() !== account) throw new Error('Account changed');
        acknowledgeTripDeletion(item.id);
    }
}
export function hasPendingTravelWrites(): boolean {
    return Boolean(travelOwner() && (pendingPlaces().length || pendingTripDeletes().length || listTrips().some(t => !t.serverId || t.pendingSync)));
}
export function syncAccount(account: string, retry = false): Promise<void> {
    prepareTravelAccount(account);
    if (running) return running;
    if (syncedFor === account && !retry) return Promise.resolve();
    if (retry) {
        generation++; controller?.abort(); syncedFor = null; setTripRemote(null); setBlockRemote(null); setPhotoRemote(null);
    }
    const token = generation;
    const signal = (controller = new AbortController()).signal;
    running = (async () => {
        const status = await requestFor<{ protocol: number }>(account, signal, '/api/v1/travel/me/sync-status');
        if (status?.protocol !== 2) throw new Error('Travel server upgrade required');
        const imported = needsLegacyImport();
        const places = await requestFor<ServerPlace[]>(account, signal, '/api/v1/travel/me/saved-places/import', {
            method: 'POST', body: json({ places: imported ? readSavedPlaces().map(toServerPlace) : [] }),
        });
        if (signal.aborted || travelOwner() !== account || !Array.isArray(places)) throw new Error('Travel sync interrupted');
        // Only the first migration imports the shared browser list; later sessions read server truth.
        if (imported) finishLegacyImport();
        await flushPlaces(account, signal);
        const latest = await requestFor<ServerPlace[]>(account, signal, '/api/v1/travel/me/saved-places');
        if (signal.aborted || travelOwner() !== account || !Array.isArray(latest)) throw new Error('Travel sync interrupted');
        applyPlaces(latest);
        await flushTripDeletes(account, signal);
        await syncTrips(account, signal);
        if (signal.aborted || travelOwner() !== account) throw new Error('Account changed');
        syncedFor = account;
        notifyTravelState();
        setTripRemote({
            save: (trip) => pushTrip(trip, account, signal).then((pushed) => pushed?.serverId).catch(() => undefined),
            remove: () => { void flushTripDeletes(account, signal).catch(() => notifyTravelState()); },
        });
        setBlockRemote((block) => { void pushBlocks(account, signal, [block]).catch(() => undefined); });
        void syncBlocks(account, signal).catch(() => undefined);
        setPhotoRemote(() => { void syncPhotoBlocks(account, signal); });
        void syncPhotoBlocks(account, signal);
    })().finally(() => { if (generation === token) running = null; });
    return running;
}
export function stopAccountSync(): void { prepareTravelAccount(null); }
function sendPlaces(): void {
    const owner = travelOwner(), signal = controller?.signal;
    if (!owner || !signal || syncedFor !== owner) return;
    placeWrites = placeWrites.catch(() => undefined).then(() => flushPlaces(owner, signal)).catch(() => undefined);
}
export function pushSavedPlace(place: SavedPlace | null): void {
    if (!travelOwner() || !place) return;
    queuePlace(place.id, place);
    sendPlaces();
}
export function pullSavedPlace(id: string): void {
    if (!travelOwner()) return;
    queuePlace(id, null);
    sendPlaces();
}
export function resetAccountSyncForTest(): void {
    generation++; controller?.abort(); controller = null; syncedFor = null; running = null; setTripRemote(null); setBlockRemote(null); setPhotoRemote(null); resetTravelOwnerForTest(); placeWrites = Promise.resolve(); photoWrites = Promise.resolve();
}
