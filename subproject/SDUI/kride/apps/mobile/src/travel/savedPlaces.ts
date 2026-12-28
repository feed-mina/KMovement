import AsyncStorage from '@react-native-async-storage/async-storage';
import { authFetch, useSessionStore } from '@kride/core';

/**
 * Saved places (♡), kept in the same account list the web uses
 * (metadata-project lib/travel/savedPlaces.ts + travelStorage.ts + accountSync.ts).
 *
 * - Every heart is written on the phone first, then sent to the account. A heart
 *   pressed without a connection waits in `pending` and goes up later.
 * - Each account has its own box, and so does the guest, so nobody sees the
 *   hearts of whoever was logged in before them.
 * - Hearts collected before any login move once, to the first account that logs in.
 *
 * AsyncStorage has to be waited for (the web's localStorage does not), so the
 * open box is held in memory and written back after each change.
 */
export type SavedPlace = {
  id: string;
  title: string;
  addr?: string;
  lat: number;
  lng: number;
  areaCode?: string;
  contentTypeId?: string;
};

/** The parts of a place in the 탐색 list that saving needs. */
type PlaceLike = {
  contentId?: string;
  contentTypeId?: string;
  title: string;
  addr?: string;
  areaCode?: string;
  mapX?: number | string;
  mapY?: number | string;
};

/** place: the heart to add, or null when it was taken away. */
type Change = { id: string; place: SavedPlace | null };
type Box = { places: SavedPlace[]; pending: Change[] };

/** relogin: logged in, but the session does not say which member this is. */
export type SyncState = 'loading' | 'guest' | 'syncing' | 'synced' | 'error' | 'relogin';
export type SavedState = {
  sync: SyncState;
  places: SavedPlace[];
  /** Changes the account does not have yet. */
  pending: number;
  /** Guest hearts will still move to the next login (that happens only once per phone). */
  guestMoves: boolean;
  /** Hearts the account refused in the last sync. */
  refused: number;
};
export type ToggleResult = 'added' | 'removed' | 'full' | 'not-ready' | 'relogin';

/** Same limit as the server (TravelOpsService.MAX_SAVED_PLACES). */
export const MAX_SAVED_PLACES = 200;
const REQUEST_TIMEOUT_MS = 15_000;
const GUEST = 'guest';
const MOVED_KEY = 'kride:travel:guest-moved-to';
const boxKey = (owner: string) => `kride:travel:saved-places:${owner}`;

const LOADING: SavedState = { sync: 'loading', places: [], pending: 0, guestMoves: false, refused: 0 };

let api = '';
let owner: string | null = null;
let box: Box | null = null;
let state: SavedState = LOADING;
/** Goes up whenever the owner changes; answers that belong to an older one are thrown away. */
let generation = 0;
let handshakeFor = -1;
let running: { generation: number; promise: Promise<void> } | null = null;
let writes: Promise<unknown> = Promise.resolve();
let stopWatching: (() => void) | null = null;
const listeners = new Set<() => void>();

export const getSavedState = (): SavedState => state;
export const subscribeSaved = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const publish = (change: Partial<SavedState>) => {
  state = { ...state, ...change, places: box?.places ?? [], pending: box?.pending.length ?? 0 };
  listeners.forEach((listener) => listener());
};

const isValidPlace = (value: unknown): value is SavedPlace => {
  const p = value as SavedPlace | null;
  return (
    !!p && typeof p.id === 'string' && !!p.id && typeof p.title === 'string' && !!p.title &&
    Number.isFinite(p.lat) && Number.isFinite(p.lng) &&
    Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180 && !(p.lat === 0 && p.lng === 0)
  );
};

/** Only the fields the server stores. It answers 400 to a numeric `savedAt`, so no time is kept or sent. */
const cleanPlace = (p: SavedPlace): SavedPlace => ({
  id: p.id,
  title: p.title,
  ...(p.addr ? { addr: p.addr } : {}),
  lat: p.lat,
  lng: p.lng,
  ...(p.areaCode ? { areaCode: p.areaCode } : {}),
  ...(p.contentTypeId ? { contentTypeId: p.contentTypeId } : {}),
});

/** null when the place has no id or no position: a course cannot use it and the server refuses it. */
export const toSavedPlace = (place: PlaceLike): SavedPlace | null => {
  if (!place.contentId || place.mapX == null || place.mapY == null) return null;
  const saved = {
    id: place.contentId,
    title: place.title,
    addr: place.addr,
    lat: Number(place.mapY),
    lng: Number(place.mapX),
    areaCode: place.areaCode,
    contentTypeId: place.contentTypeId,
  };
  return isValidPlace(saved) ? cleanPlace(saved) : null;
};

const readBox = (raw: string | null | undefined): Box => {
  try {
    const value = JSON.parse(raw ?? 'null') as Partial<Box> | null;
    return {
      places: Array.isArray(value?.places) ? value.places.filter(isValidPlace) : [],
      pending: Array.isArray(value?.pending)
        ? value.pending.filter((c) => typeof c?.id === 'string' && (c.place === null || isValidPlace(c.place)))
        : [],
    };
  } catch {
    return { places: [], pending: [] };
  }
};

/** One write after another, so an older list never lands on top of a newer one. */
const write = (pairs: Array<[string, string]>) => {
  // A phone that cannot write still works until the app closes.
  writes = writes.then(() => AsyncStorage.multiSet(pairs)).catch(() => undefined);
};
const saveBox = () => {
  if (owner && box) write([[boxKey(owner), JSON.stringify(box)]]);
};

const isAccount = (value: string | null): value is string => !!value?.startsWith('account:');

const openBox = async (next: string, current: number) => {
  await writes;
  const stored: ReadonlyArray<readonly [string, string | null]> = await AsyncStorage.multiGet([
    boxKey(next),
    boxKey(GUEST),
    MOVED_KEY,
  ]).catch(() => []);
  if (current !== generation) return;
  const read = (key: string) => stored.find(([name]) => name === key)?.[1];
  const moved = !!read(MOVED_KEY);
  box = readBox(read(boxKey(next)));
  if (isAccount(next) && !moved) {
    const known = new Set(box.places.map((p) => p.id));
    const guest = readBox(read(boxKey(GUEST))).places.filter((p) => !known.has(p.id));
    box = {
      places: [...box.places, ...guest],
      pending: [...box.pending.filter((c) => !guest.some((p) => p.id === c.id)), ...guest.map((place) => ({ id: place.id, place }))],
    };
    // Together, so a phone that stops halfway neither loses the hearts nor moves them twice.
    write([
      [boxKey(next), JSON.stringify(box)],
      [boxKey(GUEST), JSON.stringify({ places: [], pending: [] })],
      [MOVED_KEY, next],
    ]);
  }
  publish({ sync: isAccount(next) ? 'syncing' : 'guest', guestMoves: !moved && !isAccount(next) });
  if (isAccount(next)) void refreshSavedPlaces();
};

const selectOwner = (next: string | null) => {
  if (next === owner) return;
  owner = next;
  generation += 1;
  running = null;
  box = null;
  state = LOADING;
  publish(next === 'relogin' ? { sync: 'relogin' } : {});
  if (next && next !== 'relogin') void openBox(next, generation);
};

const ownerOf = ({ isHydrated, isLoggedIn, user }: ReturnType<typeof useSessionStore.getState>) => {
  if (!isHydrated) return null;
  if (!isLoggedIn) return GUEST;
  return user?.userSqno != null ? `account:${user.userSqno}` : 'relogin';
};

/** Opens the box of whoever is logged in and follows logins and logouts from then on. */
export const startSavedPlaces = (apiBase: string) => {
  api = apiBase;
  if (!stopWatching) stopWatching = useSessionStore.subscribe((session) => selectOwner(ownerOf(session)));
  selectOwner(ownerOf(useSessionStore.getState()));
};

/** Every answer of these addresses is the whole list of the account. */
const request = async <T,>(account: string, path: string, init: RequestInit = {}): Promise<T> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await authFetch(`${api}/api/v1/travel/me/${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        // The server refuses the call (409) when the login belongs to another member.
        'X-Kride-Travel-Account': account.slice('account:'.length),
      },
    });
    if (!response.ok) throw new Error(String(response.status));
    return (await response.json())?.data as T;
  } finally {
    clearTimeout(timer);
  }
};

const STALE = new Error('Account changed');

const syncWith = async (account: string, current: number) => {
  const ask = async <T,>(path: string, init?: RequestInit): Promise<T> => {
    const answer = await request<T>(account, path, init);
    if (current !== generation || !box) throw STALE;
    return answer;
  };
  const askList = async (path: string, init?: RequestInit) => {
    const answer = await ask<SavedPlace[]>(path, init);
    if (!Array.isArray(answer)) throw new Error('invalid list');
    return answer.filter(isValidPlace).map(cleanPlace);
  };
  /** Forgets changes that went up, unless the heart was pressed again in the meantime. */
  const done = (sent: Change[]) => {
    box = { places: box!.places, pending: box!.pending.filter((c) => !sent.includes(c)) };
    saveBox();
  };

  if (handshakeFor !== current) {
    // An older server would not check whose list this is, so it gets nothing.
    if ((await ask<{ protocol?: number }>('sync-status'))?.protocol !== 2) throw new Error('Travel server upgrade required');
    handshakeFor = current;
  }

  let refused = 0;
  do {
    const sent = box!.pending;
    let list: SavedPlace[] | null = null;
    for (const change of sent.filter((c) => !c.place)) {
      list = await askList(`saved-places?placeKey=${encodeURIComponent(change.id)}`, { method: 'DELETE' });
      done([change]);
    }
    const added = sent.filter((c) => c.place);
    if (added.length) {
      // One call for all of them. The server skips what it cannot keep (over 200) instead of failing the rest.
      list = await askList('saved-places/import', {
        method: 'POST',
        body: JSON.stringify({ places: added.map((c) => cleanPlace(c.place!)) }),
      });
      const kept = new Set(list.map((p) => p.id));
      refused += added.filter((c) => !kept.has(c.id) && box!.pending.includes(c)).length;
      done(added);
    }
    const server: SavedPlace[] = list ?? (await askList('saved-places'));
    // The account's list wins; hearts pressed while waiting stay on top of it.
    const waiting = new Map(box!.pending.map((c) => [c.id, c.place]));
    box = {
      places: [...server.filter((p) => !waiting.has(p.id)), ...[...waiting.values()].filter((p): p is SavedPlace => !!p)],
      pending: box!.pending,
    };
    saveBox();
  } while (box.pending.length);
  publish({ sync: 'synced', refused });
};

/** Sends waiting hearts and reads the account's list again. Does nothing for a guest. */
export const refreshSavedPlaces = (): Promise<void> => {
  if (!box || !isAccount(owner)) return Promise.resolve();
  if (running?.generation === generation) return running.promise;
  const current = generation;
  publish({ sync: 'syncing' });
  const promise = syncWith(owner, current)
    .catch(() => {
      if (current === generation) publish({ sync: 'error' });
    })
    .finally(() => {
      if (running?.generation === current) running = null;
    });
  running = { generation: current, promise };
  return promise;
};

/** Presses the heart. The screen changes at once; the account follows. */
export const toggleSavedPlace = (place: SavedPlace): ToggleResult => {
  if (owner === 'relogin') return 'relogin';
  if (!box) return 'not-ready';
  const has = box.places.some((p) => p.id === place.id);
  if (!has && box.places.length >= MAX_SAVED_PLACES) return 'full';
  box = {
    places: has ? box.places.filter((p) => p.id !== place.id) : [...box.places, place],
    pending: isAccount(owner) ? [...box.pending.filter((c) => c.id !== place.id), { id: place.id, place: has ? null : place }] : [],
  };
  saveBox();
  publish({ refused: 0 });
  void refreshSavedPlaces();
  return has ? 'removed' : 'added';
};

export const resetSavedPlacesForTest = async () => {
  stopWatching?.();
  stopWatching = null;
  generation += 1;
  owner = null;
  box = null;
  running = null;
  state = LOADING;
  await writes;
};
