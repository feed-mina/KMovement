import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { authFetch, useSessionStore } from '@kride/core';
import { newTrip, sortTrips, type Trip, type TripPlace, type TripStop } from './trips';

/**
 * 여행 기록 저장 상자. 누를 때마다 먼저 이 휴대폰에 적고, 로그인해 있으면 계정(/api/v1/travel/me/trips)에도 올린다.
 * 웹의 trips.ts + accountSync.ts 와 같은 약속이다.
 * - 기록은 계정마다 따로 둔다. 다른 사람이 로그인하면 앞 사람 기록은 보이지도, 올라가지도 않는다.
 * - 로그인 전에 만든 기록은 이 휴대폰에서 처음 로그인한 계정으로 한 번만 옮긴다.
 * - 올리지 못한 기록은 pendingSync 로 남아, 화면을 열거나 앱으로 돌아올 때 다시 올린다.
 */
type Deletion = { id: string; serverId?: number };
type Saved = { trips: Trip[]; activeId: string | null; deletes: Deletion[] };

type TripState = Saved & {
  /** undefined: nothing opened yet · null: not logged in · otherwise the member number */
  owner: string | null | undefined;
  ready: boolean;
  /** The phone's own storage could not be read; nothing is written until it can be. */
  unreadable: boolean;
  /** Guest trips can still move to the first account that logs in on this phone. */
  guestCanMove: boolean;
  sync: 'idle' | 'running' | 'done' | 'failed';
};

const EMPTY: Saved = { trips: [], activeId: null, deletes: [] };
const GUEST_KEY = 'kride.trips.v1:guest';
const MOVED_KEY = 'kride.trips.guest-moved-to';
export const storageKey = (owner: string | null) => (owner ? `kride.trips.v1:account:${owner}` : GUEST_KEY);

export const useTripStore = create<TripState>()(() => ({
  ...EMPTY,
  owner: undefined,
  ready: false,
  unreadable: false,
  guestCanMove: true,
  sync: 'idle',
}));
const get = useTripStore.getState;
const set = useTripStore.setState;

/** Who the trips on screen belong to. undefined while the saved login is still being read. */
export const sessionOwner = (s = useSessionStore.getState()): string | null | undefined =>
  s.isHydrated ? (s.isLoggedIn && s.user?.userSqno ? String(s.user.userSqno) : null) : undefined;

const parse = (raw: string | null): Saved => {
  try {
    const value = JSON.parse(raw ?? 'null');
    return {
      trips: Array.isArray(value?.trips) ? value.trips.filter((t: Trip) => t && typeof t.id === 'string' && Array.isArray(t.stops)) : [],
      activeId: typeof value?.activeId === 'string' ? value.activeId : null,
      deletes: Array.isArray(value?.deletes) ? value.deletes : [],
    };
  } catch {
    return EMPTY;
  }
};

// One write after another, so a slow older write never lands on top of a newer one.
let writes: Promise<unknown> = Promise.resolve();
const persist = () => {
  const { owner, trips, activeId, deletes } = get();
  if (owner === undefined) return;
  const body = JSON.stringify({ trips, activeId, deletes });
  writes = writes.then(() => AsyncStorage.setItem(storageKey(owner), body)).catch(() => undefined);
};

let opening: Promise<void> = Promise.resolve();

const load = async (owner: string | null) => {
  let saved = parse(await AsyncStorage.getItem(storageKey(owner)));
  const movedTo = await AsyncStorage.getItem(MOVED_KEY);
  if (owner && !movedTo) {
    const guest = parse(await AsyncStorage.getItem(GUEST_KEY));
    const fresh = guest.trips.filter((t) => !saved.trips.some((own) => own.id === t.id));
    saved = { ...saved, trips: [...fresh.map((t) => ({ ...t, pendingSync: true })), ...saved.trips], activeId: saved.activeId ?? guest.activeId };
    // Copy first, then remember it, then clear: a phone that dies halfway repeats the copy and loses nothing.
    await AsyncStorage.setItem(storageKey(owner), JSON.stringify(saved));
    await AsyncStorage.setItem(MOVED_KEY, owner);
    await AsyncStorage.removeItem(GUEST_KEY);
  }
  return { saved, guestCanMove: !owner && !movedTo };
};

/** Shows the trips of `owner`. Safe to call again and again; it reads the phone only when the owner changes. */
export const openTrips = (owner: string | null): Promise<void> => {
  const now = get();
  if (now.owner === owner && !now.unreadable) return opening;
  controller?.abort();
  set({ ...EMPTY, owner, ready: false, unreadable: false, sync: 'idle' });
  opening = writes
    .then(() => load(owner))
    .then(({ saved, guestCanMove }) => {
      if (get().owner === owner) set({ ...saved, guestCanMove, ready: true });
    })
    .catch(() => {
      if (get().owner === owner) set({ unreadable: true });
    });
  return opening;
};

const openForSession = async () => {
  const owner = sessionOwner();
  if (owner !== undefined) await openTrips(owner);
  return get().ready;
};

// ── 바꾸기 ──

const commit = (next: Partial<Saved>) => {
  set(next);
  persist();
  void syncTrips();
};

const edited = (trip: Trip): Trip => ({ ...trip, rev: (trip.rev ?? 0) + 1, pendingSync: Boolean(get().owner) });

/** Starts a trip from any screen (코스 화면, 여행봇, 다시 쓰기) and makes it the one 여행 중 모드 shows. */
export const startTrip = async (input: { title: string; travelDate: string; source: Trip['source']; places: TripPlace[] }): Promise<Trip | null> => {
  const made = newTrip(input);
  if (!made || !(await openForSession())) return null;
  const trip = edited(made);
  commit({ trips: [trip, ...get().trips], activeId: trip.id });
  return trip;
};

export const changeTrip = (id: string, change: (trip: Trip) => Trip) => {
  if (!get().ready || !get().trips.some((t) => t.id === id)) return;
  commit({ trips: get().trips.map((t) => (t.id === id ? edited(change(t)) : t)) });
};

export const setActiveTrip = (id: string | null) => {
  if (!get().ready) return;
  set({ activeId: id });
  persist();
};

export const deleteTrip = (id: string) => {
  const { ready, owner, trips, deletes, activeId } = get();
  const target = trips.find((t) => t.id === id);
  if (!ready || !target) return;
  commit({
    trips: trips.filter((t) => t.id !== id),
    deletes: owner ? [...deletes.filter((d) => d.id !== id), { id, serverId: target.serverId }] : deletes,
    activeId: activeId === id ? null : activeId,
  });
};

// ── 계정과 맞추기 ──

type ServerStop = { [K in keyof TripStop]: TripStop[K] | null };
type ServerTrip = { id: number; title: string; travelDate: string; source: Trip['source']; createdAt?: string | null; stops: ServerStop[] };

class Refused extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const TIMEOUT_MS = 20_000;
/** The server lists only the latest 50 trips, so with a full list a missing trip may just be an older one. */
const LIST_LIMIT = 50;

let apiBase = '';
let controller: AbortController | null = null;
let running: Promise<void> | null = null;
let again: { pull: boolean } | null = null;

const call = async <T,>(owner: string, signal: AbortSignal, path: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}): Promise<T> => {
  const mine = new AbortController();
  const stop = () => mine.abort();
  const timer = setTimeout(stop, TIMEOUT_MS);
  signal.addEventListener('abort', stop);
  try {
    if (signal.aborted) throw new Error('stopped');
    const response = await authFetch(`${apiBase}/api/v1/travel/me/${path}`, {
      method: init.method ?? 'GET',
      // A leftover cookie could belong to someone else and is read before the header.
      credentials: 'omit',
      headers: {
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        // The server refuses the call when the login is not this member any more.
        'X-Kride-Travel-Account': owner,
        ...init.headers,
      },
      ...(init.body ? { body: JSON.stringify(init.body) } : {}),
      signal: mine.signal,
    });
    const body = await response.json().catch(() => null);
    if (signal.aborted || get().owner !== owner) throw new Error('stopped');
    if (!response.ok) throw new Refused(response.status, String(body?.message ?? ''));
    return body?.data as T;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
  }
};

const fromServer = (t: ServerTrip, local?: Trip): Trip => ({
  id: local?.id ?? `srv-${t.id}`,
  serverId: t.id,
  rev: local?.rev,
  title: t.title,
  travelDate: t.travelDate,
  source: t.source,
  createdAt: local?.createdAt ?? (Date.parse(t.createdAt ?? '') || 0),
  // The server answers null for empty fields; on the phone they are simply absent.
  stops: t.stops.map((s) => Object.fromEntries(Object.entries(s).filter(([, v]) => v !== null && v !== undefined)) as TripStop),
});

const flushDeletes = async (owner: string, signal: AbortSignal) => {
  for (const item of get().deletes) {
    // A trip that never got a server number may still have reached the server; its own key finds it there.
    const query = item.serverId ? `tripId=${item.serverId}` : `clientKey=${encodeURIComponent(item.id)}`;
    await call(owner, signal, `trips?${query}`, { method: 'DELETE' });
    set({ deletes: get().deletes.filter((d) => d !== item) });
    persist();
  }
};

/** Sends each changed trip. One refused trip does not hold back the others. */
const flushChanges = async (owner: string, signal: AbortSignal) => {
  for (const { id } of get().trips.filter((t) => t.pendingSync)) {
    const trip = get().trips.find((t) => t.id === id);
    if (!trip) continue; // deleted while an earlier one was on its way
    const body = { title: trip.title, travelDate: trip.travelDate, source: trip.source, stops: trip.stops };
    try {
      const saved = trip.serverId
        ? await call<ServerTrip>(owner, signal, `trips/${trip.serverId}`, { method: 'PUT', body })
        : await call<ServerTrip>(owner, signal, 'trips', { method: 'POST', body, headers: { 'X-Kride-Travel-Trip-Key': trip.id } });
      if (!saved?.id) throw new Error('no trip in the answer');
      set({
        trips: get().trips.map((t) => (t.id === id ? { ...t, serverId: saved.id, pendingSync: t.rev !== trip.rev } : t)),
        // Deleted here while the first save was on its way: now its server number is known.
        deletes: get().deletes.map((d) => (d.id === id ? { ...d, serverId: saved.id } : d)),
      });
      persist();
    } catch (error) {
      if (!(error instanceof Refused) || ![400, 409].includes(error.status)) throw error;
      if (error.status === 409) {
        // 409 with a new trip: it was saved before and has since been deleted on another device.
        if (trip.serverId || !error.message.includes('삭제')) throw error;
        set({ trips: get().trips.filter((t) => t.id !== id) });
        persist();
      }
      // 400: the trip is gone from the account (the list below settles that) or cannot be kept there; it stays on the phone.
    }
  }
};

const pullTrips = async (owner: string, signal: AbortSignal) => {
  const server = await call<ServerTrip[]>(owner, signal, 'trips');
  if (!Array.isArray(server)) throw new Error('no list in the answer');
  // From here on nothing waits, so no press can fall between reading and writing.
  const { trips, deletes, activeId } = get();
  const left = new Map(server.map((t) => [t.id, t]));
  const merged = trips.flatMap((trip): Trip[] => {
    if (!trip.serverId) return [trip];
    const theirs = left.get(trip.serverId);
    left.delete(trip.serverId);
    if (theirs) return [trip.pendingSync ? trip : fromServer(theirs, trip)];
    return server.length >= LIST_LIMIT ? [trip] : []; // deleted on another device
  });
  deletes.forEach((d) => d.serverId && left.delete(d.serverId));
  const next = [...merged, ...[...left.values()].map((t) => fromServer(t))];
  set({ trips: next, activeId: next.some((t) => t.id === activeId) ? activeId : null });
  persist();
};

const syncOnce = async (owner: string, signal: AbortSignal, pull: boolean) => {
  if (pull) {
    const status = await call<{ protocol?: number }>(owner, signal, 'sync-status');
    if (status?.protocol !== 2) throw new Error('older server');
  }
  await flushDeletes(owner, signal);
  await flushChanges(owner, signal);
  if (pull) await pullTrips(owner, signal);
};

/**
 * Brings phone and account together. Only one run at a time: two at once could save the same new trip twice.
 * `pull` also reads the account's list; plain saves only send.
 */
export const syncTrips = (options: { apiBase?: string; pull?: boolean } = {}): Promise<void> => {
  if (options.apiBase) apiBase = options.apiBase;
  const pull = Boolean(options.pull);
  if (running) {
    again = { pull: pull || Boolean(again?.pull) };
    return running;
  }
  const { owner, ready } = get();
  // Until the first full round has worked, every save tries the full round again.
  const first = get().sync !== 'done';
  if (!owner || !ready || !apiBase) return Promise.resolve();
  const mine = (controller = new AbortController());
  set({ sync: 'running' });
  running = syncOnce(owner, mine.signal, pull || first)
    .then(
      () => 'done' as const,
      () => 'failed' as const,
    )
    .then((result) => {
      running = null;
      const next = again;
      again = null;
      if (get().owner === owner) set({ sync: result });
      // The owner changed meanwhile, or something was pressed: go round once more.
      if (next && (result === 'done' || get().owner !== owner)) return syncTrips(next);
      return undefined;
    });
  return running;
};

export const orderedTrips = () => sortTrips(get().trips);

export const resetTripsForTest = () => {
  controller?.abort();
  controller = null;
  running = null;
  again = null;
  apiBase = '';
  writes = Promise.resolve();
  opening = Promise.resolve();
  set({ ...EMPTY, owner: undefined, ready: false, unreadable: false, guestCanMove: true, sync: 'idle' });
};
