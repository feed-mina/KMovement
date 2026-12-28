import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSessionStore } from '@kride/core';
import {
  MAX_SAVED_PLACES,
  getSavedState,
  refreshSavedPlaces,
  resetSavedPlacesForTest,
  startSavedPlaces,
  toSavedPlace,
  toggleSavedPlace,
} from '../travel/savedPlaces';
import type { SavedPlace } from '../travel/savedPlaces';

/** 0.3.14 (2026-12-28): hearts (♡) shared with the web through the account. */
const API = 'https://api.example';
const ME = `${API}/api/v1/travel/me/`;

const spot = (id: string): SavedPlace => ({ id, title: `장소 ${id}`, lat: 37.5, lng: 127, areaCode: '1', contentTypeId: '39' });
const reply = (status: number, data: unknown = null) =>
  ({ ok: status >= 200 && status < 300, status, json: async () => ({ data }) }) as unknown as Response;

const realFetch = global.fetch;
/** The account lists the server keeps, by member number. The web writes to the same ones. */
let accounts: Record<string, SavedPlace[]>;
let calls: string[];
let online: boolean;
let protocol: number;
/** Holds the next answers back until it is called. */
let release: (() => void) | null;
let gate: Promise<void>;

const holdAnswers = () => {
  gate = new Promise((resolve) => {
    release = () => {
      gate = Promise.resolve();
      resolve();
    };
  });
};

/** Follows TravelOpsController / TravelOpsService: the token decides the member, the header must agree. */
const serve = async (url: string, init: RequestInit = {}): Promise<Response> => {
  const method = init.method ?? 'GET';
  const headers = (init.headers ?? {}) as Record<string, string>;
  calls.push(`${method} ${url.replace(ME, '')}`);
  if (!online) throw new TypeError('Network request failed');
  const member = headers.Authorization?.replace('Bearer t', '');
  if (!member) return reply(401);
  if (headers['X-Kride-Travel-Account'] !== member) return reply(409);
  const respond = async (data: unknown, status = 200) => {
    await gate;
    return reply(status, data);
  };
  if (url === `${ME}sync-status`) return respond({ account: member, protocol });
  const list = (accounts[member] ??= []);
  if (method === 'DELETE') {
    const key = decodeURIComponent(url.split('placeKey=')[1]);
    accounts[member] = list.filter((p) => p.id !== key);
  }
  if (method === 'POST') {
    const { places } = JSON.parse(String(init.body)) as { places: Array<SavedPlace & { savedAt?: unknown }> };
    if (places.some((p) => p.savedAt !== undefined)) return reply(400);
    for (const place of places) {
      if (list.some((p) => p.id === place.id) || list.length >= MAX_SAVED_PLACES) continue;
      list.push(place);
    }
  }
  return respond(accounts[member].map((p) => ({ ...p, savedAt: '2026-12-28T13:00:00' })));
};

const settle = async () => {
  for (let i = 0; i < 60; i += 1) await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
  for (let i = 0; i < 60; i += 1) await Promise.resolve();
};
const login = async (member: number) => {
  await useSessionStore.getState().setSession({ accessToken: `t${member}`, refreshToken: 'r', userSqno: member });
  await settle();
};
const logout = async () => {
  await useSessionStore.getState().clearSession();
  await settle();
};
const restartApp = async () => {
  await resetSavedPlacesForTest();
  startSavedPlaces(API);
  await settle();
};
const ids = () => getSavedState().places.map((p) => p.id);
const onServer = (member: number) => (accounts[member] ?? []).map((p) => p.id);

beforeEach(async () => {
  accounts = {};
  calls = [];
  online = true;
  protocol = 2;
  release = null;
  gate = Promise.resolve();
  global.fetch = serve as unknown as typeof fetch;
  await resetSavedPlacesForTest();
  await AsyncStorage.clear();
  await useSessionStore.getState().clearSession();
  startSavedPlaces(API);
  await settle();
});

afterAll(async () => {
  global.fetch = realFetch;
  await resetSavedPlacesForTest();
  await useSessionStore.getState().clearSession();
});

describe('hearts before a login', () => {
  it('stay on the phone, survive a restart and ask the server nothing', async () => {
    expect(getSavedState()).toMatchObject({ sync: 'guest', places: [], guestMoves: true });
    expect(toggleSavedPlace(spot('a'))).toBe('added');
    toggleSavedPlace(spot('b'));
    expect(toggleSavedPlace(spot('a'))).toBe('removed');
    await restartApp();
    expect(ids()).toEqual(['b']);
    expect(getSavedState().pending).toBe(0);
    expect(calls).toEqual([]);
  });

  it('move once, to the first account that logs in, and join what the web saved there', async () => {
    accounts['1'] = [spot('web')];
    toggleSavedPlace(spot('a'));
    await login(1);
    expect(getSavedState()).toMatchObject({ sync: 'synced', pending: 0 });
    expect(ids()).toEqual(['web', 'a']);
    expect(onServer(1)).toEqual(['web', 'a']);

    await logout();
    expect(getSavedState()).toMatchObject({ sync: 'guest', places: [], guestMoves: false });
    toggleSavedPlace(spot('later'));
    await login(1);
    expect(onServer(1)).toEqual(['web', 'a']);
    await logout();
    expect(ids()).toEqual(['later']);
  });

  it('belong to the first account even when that login had no connection', async () => {
    toggleSavedPlace(spot('a'));
    online = false;
    await login(1);
    expect(getSavedState()).toMatchObject({ sync: 'error', pending: 1 });
    online = true;
    await login(2);
    expect(ids()).toEqual([]);
    expect(onServer(2)).toEqual([]);
    await login(1);
    expect(onServer(1)).toEqual(['a']);
  });
});

describe('hearts of an account', () => {
  it('go up when pressed and come off the account when pressed again', async () => {
    await login(1);
    toggleSavedPlace(spot('a'));
    expect(ids()).toEqual(['a']);
    await settle();
    expect(onServer(1)).toEqual(['a']);
    toggleSavedPlace(spot('a'));
    await settle();
    expect(onServer(1)).toEqual([]);
    expect(getSavedState()).toMatchObject({ sync: 'synced', places: [], pending: 0 });
  });

  it('follow the web: added there shows here, removed there disappears here', async () => {
    accounts['1'] = [spot('a'), spot('b')];
    await login(1);
    expect(ids()).toEqual(['a', 'b']);
    accounts['1'] = [spot('b'), spot('c')];
    await refreshSavedPlaces();
    expect(ids()).toEqual(['b', 'c']);
  });

  it('are never shown to the next person', async () => {
    accounts['1'] = [spot('a')];
    await login(1);
    await login(2);
    expect(ids()).toEqual([]);
    expect(onServer(2)).toEqual([]);
    await logout();
    expect(ids()).toEqual([]);
  });

  it('wait on the phone without a connection, also over a restart, and go up later', async () => {
    accounts['1'] = [spot('old')];
    await login(1);
    online = false;
    toggleSavedPlace(spot('a'));
    toggleSavedPlace(spot('old'));
    await settle();
    expect(getSavedState()).toMatchObject({ sync: 'error', pending: 2 });
    await restartApp();
    expect(ids()).toEqual(['a']);
    online = true;
    await refreshSavedPlaces();
    expect(getSavedState()).toMatchObject({ sync: 'synced', pending: 0 });
    expect(onServer(1)).toEqual(['a']);
  });

  it('keep the last press when the heart is pressed again before the answer', async () => {
    await login(1);
    holdAnswers();
    toggleSavedPlace(spot('a'));
    await settle();
    toggleSavedPlace(spot('a'));
    toggleSavedPlace(spot('b'));
    release?.();
    await settle();
    expect(ids()).toEqual(['b']);
    expect(onServer(1)).toEqual(['b']);
    expect(getSavedState()).toMatchObject({ sync: 'synced', pending: 0 });
  });

  it('ignore an answer that arrives after someone else logged in', async () => {
    accounts['1'] = [spot('a')];
    holdAnswers();
    await login(1);
    await login(2);
    release?.();
    await settle();
    expect(getSavedState()).toMatchObject({ sync: 'synced', places: [] });
  });

  it('stop at the limit and say what the account refused', async () => {
    accounts['1'] = Array.from({ length: MAX_SAVED_PLACES }, (_, i) => spot(`s${i}`));
    toggleSavedPlace(spot('guest'));
    await login(1);
    expect(getSavedState()).toMatchObject({ sync: 'synced', refused: 1, pending: 0 });
    expect(ids()).toHaveLength(MAX_SAVED_PLACES);
    expect(toggleSavedPlace(spot('more'))).toBe('full');
  });

  it('are not sent to a server that cannot check whose list it is', async () => {
    protocol = 1;
    toggleSavedPlace(spot('a'));
    await login(1);
    expect(calls).toEqual(['GET sync-status']);
    expect(getSavedState()).toMatchObject({ sync: 'error', pending: 1 });
  });

  it('need a member number', async () => {
    await useSessionStore.getState().setSession({ accessToken: 'opaque' });
    await settle();
    expect(getSavedState().sync).toBe('relogin');
    expect(toggleSavedPlace(spot('a'))).toBe('relogin');
    expect(calls).toEqual([]);
  });
});

describe('toSavedPlace', () => {
  it('keeps what the server stores and refuses a place without a position', () => {
    expect(toSavedPlace({ contentId: 'a', title: '가문', addr: '서울', mapX: '127.02', mapY: 37.6, areaCode: '1', contentTypeId: '39' })).toEqual({
      id: 'a', title: '가문', addr: '서울', lat: 37.6, lng: 127.02, areaCode: '1', contentTypeId: '39',
    });
    expect(toSavedPlace({ contentId: 'a', title: '좌표 없는 집' })).toBeNull();
    expect(toSavedPlace({ title: '번호 없는 집', mapX: 127, mapY: 37 })).toBeNull();
    expect(toSavedPlace({ contentId: 'a', title: '0', mapX: 0, mapY: 0 })).toBeNull();
  });
});
