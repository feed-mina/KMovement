import { travelStorageKey } from './travelStorage';
import type { TourPoi } from '@/services/tourApi';

/**
 * 탐색 화면 ♥ 저장 (여행 운영 가이드 1단계).
 * 하트 id 목록은 예전 키(kride:saved-pois)를 그대로 쓰고, 코스를 만들 때 필요한 이름·좌표는 따로 둔다.
 * 로그인하면 lib/travel/accountSync.ts 가 계정 표(user_saved_place, V131)와 맞춘다. 로그아웃 상태에서는 이 브라우저에만 있다.
 */
export const SAVED_KEY = 'kride:saved-pois';
export const SAVED_DETAIL_KEY = 'kride:saved-poi-details';
/** 내 여행 기록 "이 코스 다시 쓰기"가 넘기는 장소 묶음. 한 번 읽으면 지운다. */
export const COURSE_DRAFT_KEY = 'kride:saved-course-draft';

export interface SavedPlace {
    id: string;
    title: string;
    addr?: string;
    lat: number;
    lng: number;
    areaCode?: string;
    contentTypeId?: string;
    savedAt: number;
}

function readJson<T>(storage: Storage | undefined, key: string, fallback: T): T {
    try {
        const raw = storage?.getItem(key);
        return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
        return fallback;
    }
}

function local(): Storage | undefined {
    return typeof window === 'undefined' ? undefined : window.localStorage;
}

export function readSavedIds(): string[] {
    const ids = readJson<unknown>(local(), travelStorageKey(SAVED_KEY), []);
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
}

export function writeSavedIds(ids: Iterable<string>): void {
    try { local()?.setItem(travelStorageKey(SAVED_KEY), JSON.stringify([...ids])); } catch { /* 저장 공간이 막힌 브라우저 */ }
}

function readDetails(): Record<string, SavedPlace> {
    const details = readJson<unknown>(local(), travelStorageKey(SAVED_DETAIL_KEY), {});
    return details && typeof details === 'object' && !Array.isArray(details) ? details as Record<string, SavedPlace> : {};
}

export function writeSavedDetails(details: Record<string, SavedPlace>): void {
    try { local()?.setItem(travelStorageKey(SAVED_DETAIL_KEY), JSON.stringify(details)); } catch { /* noop */ }
}

export function isValidPlace(place: unknown): place is SavedPlace {
    if (!place || typeof place !== 'object') return false;
    const p = place as SavedPlace;
    return typeof p.id === 'string' && typeof p.title === 'string'
        && Number.isFinite(p.lat) && Number.isFinite(p.lng)
        && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180 && !(p.lat === 0 && p.lng === 0);
}

export function toSavedPlace(poi: TourPoi, savedAt = Date.now()): SavedPlace | null {
    if (!poi.contentId || poi.mapY == null || poi.mapX == null) return null;
    const place: SavedPlace = {
        id: poi.contentId,
        title: poi.title,
        addr: poi.addr,
        lat: Number(poi.mapY),
        lng: Number(poi.mapX),
        areaCode: poi.areaCode,
        contentTypeId: poi.contentTypeId,
        savedAt,
    };
    return isValidPlace(place) ? place : null;
}

/** 하트를 누른 장소의 이름·좌표를 남긴다. 좌표가 없는 장소는 코스에 넣을 수 없어 남기지 않는다. */
export function rememberSavedPlace(poi: TourPoi): SavedPlace | null {
    const place = toSavedPlace(poi);
    if (!place) return null;
    const details = readDetails();
    details[place.id] = { ...place, savedAt: details[place.id]?.savedAt ?? place.savedAt };
    writeSavedDetails(details);
    return details[place.id];
}

export function forgetSavedPlace(id: string): void {
    const details = readDetails();
    if (!(id in details)) return;
    delete details[id];
    writeSavedDetails(details);
}

/** 예전에 하트만 눌러 둔 장소는 목록에 다시 보일 때 이름·좌표를 채운다. */
export function backfillSavedPlaces(pois: TourPoi[], savedIds: Set<string>): void {
    const details = readDetails();
    let changed = false;
    for (const poi of pois) {
        if (!poi.contentId || !savedIds.has(poi.contentId) || details[poi.contentId]) continue;
        const place = toSavedPlace(poi);
        if (!place) continue;
        details[place.id] = place;
        changed = true;
    }
    if (changed) writeSavedDetails(details);
}

/** ♥ 목록 중 코스로 보낼 수 있는(이름·좌표가 있는) 장소. 저장한 순서대로. */
export function readSavedPlaces(): SavedPlace[] {
    const ids = readSavedIds();
    const details = readDetails();
    return ids.map((id) => details[id]).filter(isValidPlace);
}

export function rememberCourseDraft(places: SavedPlace[]): void {
    try { window.sessionStorage.setItem(COURSE_DRAFT_KEY, JSON.stringify(places.filter(isValidPlace))); } catch { /* noop */ }
}

export function consumeCourseDraft(): SavedPlace[] | null {
    if (typeof window === 'undefined') return null;
    const draft = readJson<unknown>(window.sessionStorage, COURSE_DRAFT_KEY, null);
    try { window.sessionStorage.removeItem(COURSE_DRAFT_KEY); } catch { /* noop */ }
    return Array.isArray(draft) ? draft.filter(isValidPlace) : null;
}
