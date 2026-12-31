import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { authFetch } from '@kride/core';
import type { Trip } from '../travel/trips';
import { findBlockPlace, type BlockPlace, type BlockSet } from './blockCatalog';
import { COLLECT_RADIUS_M, LOCATION_FRESH_MS, distanceMeters, type BlockLocation } from './blockLocation';

/**
 * 받은 블록을 담는 상자 (웹 blockBook.ts + accountSync.ts 와 같은 약속).
 * - 받으면 먼저 이 휴대폰에 적고, 로그인해 있으면 계정(/api/v1/travel/me/block-souvenirs)에도 올린다.
 * - 받은 기록은 쌓이기만 한다. 지우는 기능이 없고, 계정과 합칠 때도 줄어들지 않는다.
 * - 상자는 계정마다 따로 둔다. 로그인 전에 받은 블록은 이 휴대폰에서 처음 로그인한 계정으로 한 번만 옮긴다.
 */

/** location: 성지 반경 안의 실제 위치로 확인 · visit: 여행 기록의 방문 체크(위치 확인 안 됨) */
export type BlockProof = 'location' | 'visit';
export type CollectedBlock = { placeKey: string; blockId: string; title: string; collectedAt: number; proof: BlockProof };
export type SlotInfo = { state: 'collected' } | { state: 'available'; proof: BlockProof } | { state: 'locked'; distanceM?: number };

// ── 규칙 ──

const isCollected = (value: unknown): value is CollectedBlock => {
  const v = value as Partial<CollectedBlock> | null;
  return (
    !!v && typeof v.placeKey === 'string' && !!v.placeKey && typeof v.blockId === 'string' && !!v.blockId &&
    typeof v.title === 'string' && typeof v.collectedAt === 'number' && Number.isFinite(v.collectedAt)
  );
};

/** 같은 장소가 두 번 있으면 먼저 받은 것을 남긴다. 어느 한쪽이라도 위치로 확인했으면 그 표시는 남긴다. */
export const mergeCollected = (...lists: CollectedBlock[][]): CollectedBlock[] => {
  const byPlace = new Map<string, CollectedBlock>();
  for (const raw of lists.flat()) {
    const block: CollectedBlock = {
      placeKey: raw.placeKey,
      blockId: raw.blockId,
      title: raw.title,
      collectedAt: raw.collectedAt,
      proof: raw.proof === 'location' ? 'location' : 'visit',
    };
    const old = byPlace.get(block.placeKey);
    if (!old) {
      byPlace.set(block.placeKey, block);
      continue;
    }
    const keep = block.collectedAt < old.collectedAt ? block : old;
    byPlace.set(block.placeKey, { ...keep, proof: old.proof === 'location' || block.proof === 'location' ? 'location' : 'visit' });
  }
  return [...byPlace.values()].sort((a, b) => a.collectedAt - b.collectedAt || a.placeKey.localeCompare(b.placeKey));
};

/** 여행 기록에서 "다녀옴"으로 표시한 장소 번호. 위치를 못 쓸 때 블록을 대신 받는 조건이다. */
export const visitedPlaceKeys = (trips: Trip[]) =>
  new Set(trips.flatMap((trip) => trip.stops.filter((stop) => stop.status === 'VISITED').map((stop) => stop.id)));

/**
 * 한 칸의 상태.
 * - 위치를 확인했으면 성지 반경 안일 때만 받을 수 있다. 방문 체크가 있어도 멀면 잠긴다.
 * - 위치를 못 쓰면(거절 · 실패 · 부정확) 방문 체크로 대신 받되 '위치 확인 안 됨'으로 남는다.
 * - 아직 확인하지 않았거나 확인한 지 오래됐으면 잠긴다.
 */
export const slotInfo = (place: BlockPlace, collected: CollectedBlock[], visited: Set<string>, location: BlockLocation, now = Date.now()): SlotInfo => {
  if (collected.some((block) => block.placeKey === place.placeKey)) return { state: 'collected' };
  if (location.status === 'ok') {
    if (now - location.at > LOCATION_FRESH_MS) return { state: 'locked' };
    const distanceM = distanceMeters(location, place);
    return distanceM <= COLLECT_RADIUS_M ? { state: 'available', proof: 'location' } : { state: 'locked', distanceM };
  }
  if (location.status === 'idle' || location.status === 'asking') return { state: 'locked' };
  return visited.has(place.placeKey) ? { state: 'available', proof: 'visit' } : { state: 'locked' };
};

export const setProgress = (set: BlockSet, collected: CollectedBlock[]) => {
  const total = set.places.length;
  const got = set.places.filter((place) => collected.some((block) => block.placeKey === place.placeKey)).length;
  return { got, total, percent: total === 0 ? 0 : Math.round((got / total) * 100) };
};

// ── 저장 ──

type BookState = {
  /** undefined: 아직 아무 상자도 안 열었다 · null: 로그인 전 · 그 밖: 회원 번호 */
  owner: string | null | undefined;
  ready: boolean;
  /** 휴대폰의 저장 공간을 읽지 못했다. 읽힐 때까지 아무것도 쓰지 않는다. */
  unreadable: boolean;
  /** 로그인 전에 받은 블록이 다음 로그인 때 계정으로 옮겨지는지. */
  guestCanMove: boolean;
  blocks: CollectedBlock[];
  sync: 'idle' | 'running' | 'done' | 'failed';
};

const CLOSED: BookState = { owner: undefined, ready: false, unreadable: false, guestCanMove: true, blocks: [], sync: 'idle' };
const GUEST_KEY = 'kride.block-book.v1:guest';
const MOVED_KEY = 'kride.block-book.guest-moved-to';
export const bookKey = (owner: string | null) => (owner ? `kride.block-book.v1:account:${owner}` : GUEST_KEY);

export const useBlockBookStore = create<BookState>()(() => CLOSED);
const get = useBlockBookStore.getState;
const set = useBlockBookStore.setState;

const parse = (raw: string | null): CollectedBlock[] => {
  try {
    const value = JSON.parse(raw ?? '[]');
    return Array.isArray(value) ? mergeCollected(value.filter(isCollected)) : [];
  } catch {
    return [];
  }
};

// 한 번에 하나씩 써서, 늦게 끝난 옛 목록이 새 목록을 덮지 않게 한다.
let writes: Promise<unknown> = Promise.resolve();
const persist = () => {
  const { owner, blocks } = get();
  if (owner === undefined) return;
  const body = JSON.stringify(blocks);
  writes = writes.then(() => AsyncStorage.setItem(bookKey(owner), body)).catch(() => undefined);
};

const load = async (owner: string | null) => {
  let blocks = parse(await AsyncStorage.getItem(bookKey(owner)));
  const movedTo = await AsyncStorage.getItem(MOVED_KEY);
  if (owner && !movedTo) {
    blocks = mergeCollected(blocks, parse(await AsyncStorage.getItem(GUEST_KEY)));
    // 먼저 베끼고, 옮겼다고 적고, 그다음에 비운다. 중간에 꺼져도 잃는 블록이 없다.
    await AsyncStorage.setItem(bookKey(owner), JSON.stringify(blocks));
    await AsyncStorage.setItem(MOVED_KEY, owner);
    await AsyncStorage.removeItem(GUEST_KEY);
  }
  return { blocks, guestCanMove: !owner && !movedTo };
};

let opening: Promise<void> = Promise.resolve();

/** 그 사람의 상자를 연다. 여러 번 불러도 되고, 사람이 바뀔 때만 휴대폰을 다시 읽는다. */
export const openBlockBook = (owner: string | null): Promise<void> => {
  const now = get();
  if (now.owner === owner && !now.unreadable) return opening;
  set({ ...CLOSED, owner });
  opening = writes
    .then(() => load(owner))
    .then((saved) => {
      if (get().owner === owner) set({ ...saved, ready: true });
    })
    .catch(() => {
      if (get().owner === owner) set({ unreadable: true });
    });
  return opening;
};

/**
 * 블록을 받는다. 도감에 있는 장소이고 slotInfo 가 받을 수 있다고 할 때만 받는다.
 * 이미 받았으면 그 기록을 그대로 돌려준다. 받을 수 없으면 null.
 */
export const collectBlock = (placeKey: string, location: BlockLocation, visited: Set<string>, now = Date.now()): CollectedBlock | null => {
  const place = findBlockPlace(placeKey);
  const { ready, blocks } = get();
  if (!place || !ready) return null;
  const already = blocks.find((block) => block.placeKey === placeKey);
  if (already) return already;
  const slot = slotInfo(place, blocks, visited, location, now);
  if (slot.state !== 'available') return null;
  const block: CollectedBlock = { placeKey, blockId: place.blockId, title: place.title, collectedAt: now, proof: slot.proof };
  set({ blocks: mergeCollected(blocks, [block]) });
  persist();
  void syncBlockBook();
  return block;
};

// ── 계정과 맞추기 ──

type ServerBlock = { placeKey: string; blockId: string; title: string; collectedAtMs: number; verifiedBy?: string | null };

/** 서버가 한 번에 받는 개수 (BlockSouvenirService.MAX_IMPORT). */
const IMPORT_MAX = 200;
const TIMEOUT_MS = 20_000;
let api = '';
let running: Promise<void> | null = null;
let again = false;

/** 받은 블록을 올리고, 합쳐진 계정 전체 목록을 받는다. 서버는 이미 있는 장소를 그대로 둔다. */
const push = async (owner: string, blocks: CollectedBlock[]): Promise<CollectedBlock[]> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await authFetch(`${api}/api/v1/travel/me/block-souvenirs/import`, {
      method: 'POST',
      // 남아 있는 쿠키가 다른 사람 것일 수 있다.
      credentials: 'omit',
      // 로그인이 이 회원이 아니면 서버가 거절한다.
      headers: { 'Content-Type': 'application/json', 'X-Kride-Travel-Account': owner },
      body: JSON.stringify({
        souvenirs: blocks.map((b) => ({
          placeKey: b.placeKey,
          blockId: b.blockId,
          title: b.title,
          collectedAtMs: b.collectedAt,
          verifiedBy: b.proof === 'location' ? 'LOCATION' : 'VISIT_CHECK',
        })),
      }),
      signal: controller.signal,
    });
    const list = response.ok ? ((await response.json())?.data as ServerBlock[]) : null;
    if (!Array.isArray(list)) throw new Error(`Block sync failed: ${response.status}`);
    return list
      .map((b): CollectedBlock => ({ placeKey: b.placeKey, blockId: b.blockId, title: b.title, collectedAt: b.collectedAtMs, proof: b.verifiedBy === 'LOCATION' ? 'location' : 'visit' }))
      .filter(isCollected);
  } finally {
    clearTimeout(timer);
  }
};

const syncOnce = async (owner: string) => {
  const mine = get().blocks;
  let server: CollectedBlock[] = [];
  for (let i = 0; i === 0 || i < mine.length; i += IMPORT_MAX) {
    server = await push(owner, mine.slice(i, i + IMPORT_MAX));
    if (get().owner !== owner) return;
  }
  // 올리는 사이에 새로 받은 블록도 남긴다.
  set({ blocks: mergeCollected(server, get().blocks) });
  persist();
};

/** 로그인한 사람의 상자를 계정과 맞춘다. 로그인 전이면 아무것도 하지 않는다. */
export const syncBlockBook = (apiBase?: string): Promise<void> => {
  if (apiBase !== undefined) api = apiBase;
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      const { owner, ready } = get();
      if (!owner || !ready) return;
      set({ sync: 'running' });
      const ok = await syncOnce(owner).then(() => true, () => false);
      if (get().owner !== owner) again = true;
      else set({ sync: ok ? 'done' : 'failed' });
      if (!ok && get().owner === owner) return;
    } while (again);
  })().finally(() => {
    running = null;
  });
  return running;
};

export const resetBlockBookForTest = async () => {
  await writes;
  api = '';
  again = false;
  running = null;
  opening = Promise.resolve();
  set(CLOSED, true);
};
