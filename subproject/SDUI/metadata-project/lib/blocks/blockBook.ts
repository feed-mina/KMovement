import { listTrips } from '@/lib/travel/trips';
import { notifyTravelState, travelStorageKey } from '@/lib/travel/travelStorage';
import { findBlockPlace, type BlockPlace, type BlockSet } from './blockCatalog';
import { COLLECT_RADIUS_M, LOCATION_FRESH_MS, distanceMeters, type BlockLocation } from './blockLocation';

/** 무엇으로 확인하고 받았나. location = 성지 반경 안의 실제 위치, visit = 여행 기록의 방문 체크(위치 확인 안 됨). */
export type BlockProof = 'location' | 'visit';

/** 받은 블록 한 개. 받은 기록은 쌓이기만 한다(지우는 기능 없음). */
export interface CollectedBlock {
    placeKey: string;
    blockId: string;
    title: string;
    /** 받은 순간 (1970년부터의 밀리초) */
    collectedAt: number;
    proof: BlockProof;
}

/** 도감 한 칸의 상태. 잠긴 칸은 위치를 알 때 성지까지의 거리(미터)를 함께 준다. */
export type SlotInfo =
    | { state: 'collected' }
    | { state: 'available'; proof: BlockProof }
    | { state: 'locked'; distanceM?: number };

const BOOK_KEY = 'kride:block-book.v1';
/** 로그인해 계정과 맞춰진 동안에만 채워진다. 받은 블록을 서버에도 올린다. */
let remote: ((block: CollectedBlock) => void) | null = null;

export function setBlockRemote(next: ((block: CollectedBlock) => void) | null): void { remote = next; }

/** 저장 값이 받은 블록 모양인지 본다. proof 는 3단계에서 생겨 없을 수 있다(normalize 가 채운다). */
function isCollected(value: unknown): value is CollectedBlock {
    if (typeof value !== 'object' || value === null) return false;
    const v = value as Record<string, unknown>;
    return typeof v.placeKey === 'string' && v.placeKey.length > 0 && typeof v.blockId === 'string' && v.blockId.length > 0
        && typeof v.title === 'string' && typeof v.collectedAt === 'number' && Number.isFinite(v.collectedAt);
}

/** 3단계 전에 받은 블록에는 proof 가 없다. 그때는 방문 체크로만 받을 수 있었다. */
function normalize(block: CollectedBlock): CollectedBlock {
    return { placeKey: block.placeKey, blockId: block.blockId, title: block.title, collectedAt: block.collectedAt, proof: block.proof === 'location' ? 'location' : 'visit' };
}

/**
 * 같은 장소가 두 번 있으면 먼저 받은 것을 남기고, 받은 순서대로 늘어놓는다.
 * 어느 한쪽이라도 위치로 확인했으면 그 표시는 남긴다(확인 표시를 모르는 옛 서버 응답과 합쳐도 지워지지 않게).
 */
export function mergeCollected(...lists: CollectedBlock[][]): CollectedBlock[] {
    const byPlace = new Map<string, CollectedBlock>();
    for (const raw of lists.flat()) {
        const block = normalize(raw);
        const old = byPlace.get(block.placeKey);
        if (!old) { byPlace.set(block.placeKey, block); continue; }
        const keep = block.collectedAt < old.collectedAt ? block : old;
        byPlace.set(block.placeKey, old.proof === 'location' || block.proof === 'location' ? { ...keep, proof: 'location' } : keep);
    }
    return [...byPlace.values()].sort((a, b) => a.collectedAt - b.collectedAt || a.placeKey.localeCompare(b.placeKey));
}

export function listCollected(): CollectedBlock[] {
    if (typeof window === 'undefined') return [];
    try {
        const raw = JSON.parse(window.localStorage.getItem(travelStorageKey(BOOK_KEY)) ?? '[]');
        return Array.isArray(raw) ? mergeCollected(raw.filter(isCollected)) : [];
    } catch {
        return [];
    }
}

function write(blocks: CollectedBlock[]): void {
    try { window.localStorage.setItem(travelStorageKey(BOOK_KEY), JSON.stringify(blocks)); } catch { /* 저장이 막힌 브라우저: 화면 값만 유지 */ }
    notifyTravelState();
}

/** 서버 목록과 맞춘 결과로 바꾼다(계정 맞추기 전용). */
export function replaceCollected(blocks: CollectedBlock[]): void { write(mergeCollected(blocks.filter(isCollected))); }

/** 여행 기록에서 "방문함"으로 표시한 장소 번호. 위치를 못 쓸 때 블록을 대신 받는 조건이다. */
export function visitedPlaceKeys(): Set<string> {
    const keys = new Set<string>();
    for (const trip of listTrips())
        for (const stop of trip.stops) if (stop.status === 'VISITED') keys.add(stop.id);
    return keys;
}

/**
 * 한 칸의 상태를 정한다. (3단계 규칙)
 * - 위치를 확인했으면: 성지 반경(COLLECT_RADIUS_M) 안일 때만 받을 수 있다. 방문 체크가 있어도 멀면 잠긴다.
 * - 위치를 못 쓰면(거절 · 실패 · 부정확): 방문 체크로 대신 받되 '위치 확인 안 됨'으로 남는다.
 * - 아직 위치를 확인하지 않았거나 확인한 지 오래됐으면: 잠긴다.
 */
export function slotInfo(place: BlockPlace, collected: CollectedBlock[], visited: Set<string>, location: BlockLocation, now: number = Date.now()): SlotInfo {
    if (collected.some((block) => block.placeKey === place.placeKey)) return { state: 'collected' };
    if (location.status === 'ok') {
        if (now - location.at > LOCATION_FRESH_MS) return { state: 'locked' };
        const distanceM = distanceMeters(location, place);
        return distanceM <= COLLECT_RADIUS_M ? { state: 'available', proof: 'location' } : { state: 'locked', distanceM };
    }
    if (location.status === 'idle' || location.status === 'asking') return { state: 'locked' };
    return visited.has(place.placeKey) ? { state: 'available', proof: 'visit' } : { state: 'locked' };
}

/**
 * 블록을 받는다. 도감에 있는 장소이고 slotInfo 가 받을 수 있다고 할 때만 받는다.
 * 이미 받았으면 그 기록을 그대로 돌려준다. 받을 수 없으면 null.
 */
export function collectBlock(placeKey: string, location: BlockLocation, now: number = Date.now()): CollectedBlock | null {
    const place = findBlockPlace(placeKey);
    if (!place) return null;
    const collected = listCollected();
    const already = collected.find((block) => block.placeKey === placeKey);
    if (already) return already;
    const slot = slotInfo(place, collected, visitedPlaceKeys(), location, now);
    if (slot.state !== 'available') return null;
    const block: CollectedBlock = { placeKey, blockId: place.blockId, title: place.title, collectedAt: now, proof: slot.proof };
    write(mergeCollected(collected, [block]));
    remote?.(block);
    return block;
}

export function setProgress(set: BlockSet, collected: CollectedBlock[]): { got: number; total: number; percent: number } {
    const total = set.places.length;
    const got = set.places.filter((place) => collected.some((block) => block.placeKey === place.placeKey)).length;
    return { got, total, percent: total === 0 ? 0 : Math.round((got / total) * 100) };
}
