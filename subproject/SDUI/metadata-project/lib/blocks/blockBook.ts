import { listTrips } from '@/lib/travel/trips';
import { notifyTravelState, travelStorageKey } from '@/lib/travel/travelStorage';
import { findBlockPlace, type BlockPlace, type BlockSet } from './blockCatalog';

/** 받은 블록 한 개. 받은 기록은 쌓이기만 한다(지우는 기능 없음). */
export interface CollectedBlock {
    placeKey: string;
    blockId: string;
    title: string;
    /** 받은 순간 (1970년부터의 밀리초) */
    collectedAt: number;
}

export type SlotState = 'collected' | 'available' | 'locked';

const BOOK_KEY = 'kride:block-book.v1';
/** 로그인해 계정과 맞춰진 동안에만 채워진다. 받은 블록을 서버에도 올린다. */
let remote: ((block: CollectedBlock) => void) | null = null;

export function setBlockRemote(next: ((block: CollectedBlock) => void) | null): void { remote = next; }

function isCollected(value: unknown): value is CollectedBlock {
    if (typeof value !== 'object' || value === null) return false;
    const v = value as Record<string, unknown>;
    return typeof v.placeKey === 'string' && v.placeKey.length > 0 && typeof v.blockId === 'string' && v.blockId.length > 0
        && typeof v.title === 'string' && typeof v.collectedAt === 'number' && Number.isFinite(v.collectedAt);
}

/** 같은 장소가 두 번 있으면 먼저 받은 것을 남기고, 받은 순서대로 늘어놓는다. */
export function mergeCollected(...lists: CollectedBlock[][]): CollectedBlock[] {
    const byPlace = new Map<string, CollectedBlock>();
    for (const block of lists.flat()) {
        const old = byPlace.get(block.placeKey);
        if (!old || block.collectedAt < old.collectedAt) byPlace.set(block.placeKey, block);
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

/** 여행 기록에서 "방문함"으로 표시한 장소 번호. 2단계에서 블록을 받을 수 있는 조건이다. */
export function visitedPlaceKeys(): Set<string> {
    const keys = new Set<string>();
    for (const trip of listTrips())
        for (const stop of trip.stops) if (stop.status === 'VISITED') keys.add(stop.id);
    return keys;
}

export function slotState(place: BlockPlace, collected: CollectedBlock[], visited: Set<string>): SlotState {
    if (collected.some((block) => block.placeKey === place.placeKey)) return 'collected';
    return visited.has(place.placeKey) ? 'available' : 'locked';
}

/**
 * 블록을 받는다. 도감에 있는 장소이고 방문 표시가 있을 때만 받을 수 있다.
 * 이미 받았으면 그 기록을 그대로 돌려준다. 받을 수 없으면 null.
 */
export function collectBlock(placeKey: string, now: number = Date.now()): CollectedBlock | null {
    const place = findBlockPlace(placeKey);
    if (!place) return null;
    const collected = listCollected();
    const already = collected.find((block) => block.placeKey === placeKey);
    if (already) return already;
    if (!visitedPlaceKeys().has(placeKey)) return null;
    const block: CollectedBlock = { placeKey, blockId: place.blockId, title: place.title, collectedAt: now };
    write(mergeCollected(collected, [block]));
    remote?.(block);
    return block;
}

export function setProgress(set: BlockSet, collected: CollectedBlock[]): { got: number; total: number; percent: number } {
    const total = set.places.length;
    const got = set.places.filter((place) => collected.some((block) => block.placeKey === place.placeKey)).length;
    return { got, total, percent: total === 0 ? 0 : Math.round((got / total) * 100) };
}
