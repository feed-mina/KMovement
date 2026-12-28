import React from 'react';
import { Linking } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useSessionStore } from '@kride/core';
import TripLiveNativeScreen from '../screens/TripLiveNativeScreen';
import TripLogNativeScreen from '../screens/TripLogNativeScreen';
import KrideFocusNativeScreen from '../screens/KrideFocusNativeScreen';
import { WEB_ONLY_SCREENS } from '../screenPolicy';
import { alternativesUrl, areaCodeOf, directionsUrl, distanceKm, distanceLabel, fetchAlternatives, fetchWeather, nearbyUrl } from '../travel/tripPlaces';
import { changeTrip, deleteTrip, openTrips, resetTripsForTest, startTrip, storageKey, syncTrips, useTripStore } from '../travel/tripStore';
import { MAX_STOPS, newTrip, nextStop, placesOfCourse, placesToReuse, todayInSeoul, tripProgress, withReplacement, withStop, type Trip, type TripPlace } from '../travel/trips';

/** 2026-12-28: 여행 중 모드 · 내 여행 기록 in the app, kept in the account like the web's. */

const API = 'https://api.example';
const PLACES: TripPlace[] = [
  { id: 'p1', title: '광장시장', addr: '서울특별시 종로구', lat: 37.57, lng: 127.0, plannedTime: '10:00' },
  { id: 'p2', title: '북촌한옥마을', addr: '서울특별시 종로구', lat: 37.582, lng: 126.983, plannedTime: '13:00' },
  { id: 'p3', title: '남산타워', addr: '서울특별시 용산구', lat: 37.551, lng: 126.988 },
];
const course = (over: Partial<Parameters<typeof startTrip>[0]> = {}) => ({ title: '서울 코스', travelDate: '2026-12-28', source: 'route' as const, places: PLACES, ...over });

const json = (status: number, body: unknown) => ({ ok: status < 300, status, json: async () => body }) as unknown as Response;

/** The account server's trip rules (TravelOpsService): one row per trip key, deleted keys stay deleted, empty fields come back as null. */
const accountServer = () => {
  const rows = new Map<number, any>();
  const gone = new Set<string>();
  const calls: string[] = [];
  let lastId = 100;
  const server = {
    rows,
    gone,
    calls,
    account: '7',
    online: true,
    /** Set to hold back answers; the returned function lets them go. */
    gate: null as Promise<void> | null,
    /** The next answer is lost after the server has done the work. */
    loseNext: false,
    nearby: [] as any[],
    add(row: any) {
      rows.set(row.id, { source: 'saved', createdAt: '2026-12-01T09:00:00', ...row });
    },
  };
  const out = (row: any) => ({ ...row, key: undefined, stops: row.stops.map((s: any) => ({ addr: null, areaCode: null, memo: null, replacedBy: null, reason: null, plannedTime: null, ...s })) });
  const handle = (method: string, path: string, init: RequestInit): Response => {
    const headers = init.headers as Record<string, string>;
    if (headers['X-Kride-Travel-Account'] !== server.account) return json(409, { message: 'Travel account changed.' });
    const body = init.body ? JSON.parse(String(init.body)) : null;
    if (path === 'sync-status') return json(200, { data: { protocol: 2 } });
    if (method === 'GET') return json(200, { data: [...rows.values()].map(out) });
    if (method === 'POST') {
      const key = headers['X-Kride-Travel-Trip-Key'];
      if (!/^trip-[a-z0-9]+-[a-z0-9]+$/.test(key)) return json(400, { message: 'Invalid client trip key' });
      if (gone.has(key)) return json(409, { message: '이미 삭제한 여행이에요.' });
      const known = [...rows.values()].find((r) => r.key === key);
      const row = { ...body, id: known?.id ?? (lastId += 1), key, createdAt: '2026-12-28T09:00:00' };
      rows.set(row.id, row);
      return json(200, { data: out(row) });
    }
    if (method === 'PUT') {
      const id = Number(path.split('/')[1]);
      if (!rows.has(id)) return json(400, { message: 'Trip not found' });
      rows.set(id, { ...rows.get(id), ...body, id });
      return json(200, { data: out(rows.get(id)) });
    }
    const query = new URLSearchParams(path.split('?')[1]);
    const row = [...rows.values()].find((r) => String(r.id) === query.get('tripId') || (r.key && r.key === query.get('clientKey')));
    if (query.get('clientKey')) gone.add(String(query.get('clientKey')));
    if (row?.key) gone.add(row.key);
    if (row) rows.delete(row.id);
    return json(200, { data: { deleted: true } });
  };
  const fetchMock = jest.fn(async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET';
    const [, path] = String(url).split('/api/v1/travel/me/');
    if (!path) {
      if (url.includes('/route/weather')) return json(200, { fallback: true, weather_label: '모듈 없음' });
      if (url.includes('/api/v1/tour/')) return json(200, { data: server.nearby });
      return json(404, {});
    }
    calls.push(`${method} ${path}`);
    if (!server.online) throw new TypeError('Network request failed');
    const answer = handle(method, path, init);
    if (server.gate) await server.gate;
    if (server.loseNext) {
      server.loseNext = false;
      throw new TypeError('Network request failed');
    }
    return answer;
  });
  global.fetch = fetchMock as unknown as typeof fetch;
  return Object.assign(server, { fetchMock });
};

const login = (userSqno: number) => act(async () => {
  await useSessionStore.getState().setSession({ accessToken: `token-${userSqno}`, userSqno });
});
const logout = () => act(async () => {
  await useSessionStore.getState().clearSession();
});
const settle = () => act(async () => {
  for (let i = 0; i < 40; i += 1) await Promise.resolve();
});
const trips = () => useTripStore.getState().trips;
const stored = async (owner: string | null) => JSON.parse((await AsyncStorage.getItem(storageKey(owner))) ?? 'null');

const realFetch = global.fetch;
let server: ReturnType<typeof accountServer>;

beforeEach(async () => {
  resetTripsForTest();
  await AsyncStorage.clear();
  await useSessionStore.getState().clearSession();
  server = accountServer();
});
afterEach(async () => {
  global.fetch = realFetch;
  jest.restoreAllMocks();
  await useSessionStore.getState().clearSession();
});

describe('trip rules (web lib/travel/trips.ts)', () => {
  const trip = newTrip(course()) as Trip;

  it('walks through the stops and reports progress like the web', () => {
    expect(tripProgress(trip)).toEqual({ visited: 0, total: 3, state: '예정' });
    const one = withStop(trip, 'p1', { status: 'VISITED' });
    expect(nextStop(one)?.id).toBe('p2');
    expect(tripProgress(one)).toEqual({ visited: 1, total: 3, state: '진행 중' });
    const all = withStop(withStop(one, 'p2', { status: 'SKIPPED' }), 'p3', { status: 'VISITED' });
    expect(tripProgress(all)).toEqual({ visited: 2, total: 3, state: '완료' });
    expect(nextStop(all)).toBeUndefined();
  });

  it('keeps the swapped place and puts the new one right after it', () => {
    const swapped = withReplacement(trip, 'p1', { id: 'alt', title: '통인시장', lat: 37.58, lng: 126.97 }, 'waiting');
    expect(swapped.stops.map((s) => [s.id, s.status])).toEqual([['p1', 'REPLACED'], ['alt', 'PLANNED'], ['p2', 'PLANNED'], ['p3', 'PLANNED']]);
    expect(swapped.stops[0]).toMatchObject({ replacedBy: '통인시장', reason: 'waiting' });
    expect(tripProgress(swapped).total).toBe(3);
    expect(placesToReuse(swapped).map((p) => p.id)).toEqual(['alt', 'p2', 'p3']);
  });

  it('never makes a trip the server would refuse', () => {
    const many = Array.from({ length: 60 }, (_, i) => ({ id: `x${i}`, title: `곳 ${i}`, lat: 37, lng: 127 }));
    const full = newTrip(course({ places: many })) as Trip;
    expect(full.stops).toHaveLength(MAX_STOPS);
    expect(withReplacement(full, 'x0', PLACES[0], 'rain').stops).toHaveLength(MAX_STOPS);
    expect(full.id).toMatch(/^trip-[a-z0-9]+-[a-z0-9]+$/);
    expect(newTrip(course({ places: [PLACES[0], PLACES[0], { id: 'n', title: '좌표 없음', lat: NaN, lng: NaN }] }))?.stops).toHaveLength(1);
    expect(newTrip(course({ places: [] }))).toBeNull();
  });

  it('reads the stops of an AI course', () => {
    const days = [{ day: 1, morning: { places: [{ poiId: 'poi-1', name: '경복궁', address: '서울특별시 종로구', lat: 37.57, lon: 126.97, visitTime: '10:00–12:00' }] }, evening: { places: [{ name: '좌표 없음' }] } }];
    expect(placesOfCourse(days)).toEqual([{ id: 'poi-1', title: '경복궁', addr: '서울특별시 종로구', lat: 37.57, lng: 126.97, plannedTime: '10:00' }]);
    expect(placesOfCourse(undefined)).toEqual([]);
  });

  it('knows today in Seoul', () => {
    expect(todayInSeoul(new Date('2026-12-28T16:00:00Z'))).toBe('2026-12-29');
  });
});

describe('places around the next stop', () => {
  it('finds the province from the code or the address', () => {
    expect(areaCodeOf({ areaCode: '39', addr: '서울특별시' })).toBe('39');
    expect(areaCodeOf({ addr: '부산광역시 해운대구' })).toBe('6');
    expect(areaCodeOf({ addr: '충청북도 청주시' })).toBe('33');
    expect(areaCodeOf({ addr: '전북특별자치도 전주시' })).toBe('37');
    expect(areaCodeOf({})).toBe('1');
  });

  it('asks the same addresses as the web and keeps the three nearest', async () => {
    expect(alternativesUrl(API, 'waiting', '1')).toBe(`${API}/api/v1/tour/restaurants?areaCode=1&numOfRows=48&pageNo=1`);
    expect(alternativesUrl(API, 'rain', '1')).toBe(`${API}/api/v1/tour/poi?areaCode=1&contentTypeId=14&numOfRows=48`);
    expect(alternativesUrl(API, 'closed', '1')).toBe(`${API}/api/v1/tour/holy?areaCode=1`);
    const at = (id: string, d: number) => ({ contentId: id, title: id, mapY: 37.57 + d, mapX: 127.0 });
    server.nearby = [at('far', 0.02), at('c', 0.008), at('p2', 0.001), at('a', 0.002), at('b', 0.004), at('d', 0.0085), { title: '번호 없음' }, { ...at('same', 0.0001), title: '광장 시장' }];
    const found = await fetchAlternatives(API, 'waiting', { ...PLACES[0], status: 'PLANNED' }, ['p1', 'p2']);
    expect(found.map((p) => p.id)).toEqual(['a', 'b', 'c']);
    expect(found[0].km).toBe(0.2);
    expect([0, 0.2].map(distanceLabel)).toEqual(['바로 근처', '0.2km']);
    expect(distanceKm({ lat: 37.5665, lng: 126.978 }, { lat: 35.1796, lng: 129.0756 })).toBeCloseTo(325, 0);
  });

  it('shows no weather for the stand-in answer', async () => {
    expect(await fetchWeather(API, PLACES[0])).toBeNull();
    global.fetch = jest.fn(async () => json(200, { weather_label: '비', pop: 80, pty: '비' })) as unknown as typeof fetch;
    expect(await fetchWeather(API, PLACES[0])).toEqual({ label: '비', pop: 80, rainy: true });
  });

  it('builds map addresses', () => {
    expect(directionsUrl({ title: '가, 나', lat: 37.5, lng: 127 })).toBe(`https://map.kakao.com/link/to/${encodeURIComponent('가  나')},37.5,127`);
    expect(nearbyUrl('공중화장실', { lat: 37.5, lng: 127 })).toBe(`https://www.google.com/maps/search/${encodeURIComponent('공중화장실')}/@37.5,127,17z`);
  });
});

describe('kept on the phone', () => {
  it('goes on from the next place after the app was closed', async () => {
    const trip = (await startTrip(course())) as Trip;
    changeTrip(trip.id, (t) => withStop(t, 'p1', { status: 'VISITED' }));
    await settle();
    resetTripsForTest();
    expect(trips()).toEqual([]);

    render(<TripLiveNativeScreen apiBase={API} onNavigate={jest.fn()} />);
    expect(await screen.findByText('다음: 북촌한옥마을')).toBeTruthy();
    expect(screen.getByText('3곳 중 1곳 방문')).toBeTruthy();
    expect(server.calls).toEqual([]); // a guest's trip never leaves the phone
  });

  it('says so when the phone storage cannot be read, and writes nothing over it', async () => {
    await startTrip(course());
    await settle();
    resetTripsForTest();
    jest.spyOn(AsyncStorage, 'getItem').mockRejectedValueOnce(new Error('disk'));
    render(<TripLogNativeScreen apiBase={API} onNavigate={jest.fn()} />);
    expect(await screen.findByText('이 휴대폰에 저장된 여행을 읽지 못했어요.')).toBeTruthy();
    await act(async () => { await startTrip(course({ title: '새 코스' })); }); // reads again first
    expect(trips()).toHaveLength(2);
  });
});

describe('kept in the account', () => {
  it('saves a new trip once and each press after it', async () => {
    await login(7);
    await openTrips('7');
    await syncTrips({ apiBase: API, pull: true });
    server.calls.length = 0;
    const trip = (await startTrip(course())) as Trip;
    changeTrip(trip.id, (t) => withStop(t, 'p1', { status: 'VISITED' }));
    changeTrip(trip.id, (t) => withStop(t, 'p2', { status: 'VISITED', memo: '좋았다' }));
    await settle();
    expect(server.calls).toEqual(['POST trips', 'PUT trips/101']);
    expect(server.rows.get(101).stops.map((s: any) => s.status)).toEqual(['VISITED', 'VISITED', 'PLANNED']);
    expect(server.rows.get(101).stops[1].memo).toBe('좋았다');
    expect(trips()[0]).toMatchObject({ serverId: 101, pendingSync: false });
    const [, init] = server.fetchMock.mock.calls.find(([url]) => String(url).endsWith('/trips/101')) as [string, RequestInit];
    expect(init.credentials).toBe('omit');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer token-7', 'X-Kride-Travel-Account': '7' });
  });

  it('keeps presses made offline and sends them later', async () => {
    await login(7);
    await openTrips('7');
    server.online = false;
    const trip = (await startTrip(course())) as Trip;
    await syncTrips({ apiBase: API, pull: true });
    changeTrip(trip.id, (t) => withStop(t, 'p1', { status: 'VISITED' }));
    await settle();
    expect((await stored('7')).trips[0]).toMatchObject({ pendingSync: true });

    server.online = true;
    await syncTrips({ apiBase: API, pull: true });
    expect([...server.rows.values()].map((r) => r.stops[0].status)).toEqual(['VISITED']);
    expect(trips()[0].pendingSync).toBeFalsy();
  });

  it('makes no second copy when the answer to the first save was lost', async () => {
    await login(7);
    await openTrips('7');
    await syncTrips({ apiBase: API, pull: true });
    server.loseNext = true;
    await startTrip(course());
    await settle();
    expect(server.rows.size).toBe(1);
    expect(trips()[0].pendingSync).toBe(true);
    await syncTrips({ apiBase: API, pull: true });
    expect(server.rows.size).toBe(1);
    expect(trips()).toHaveLength(1);
    expect(trips()[0].pendingSync).toBeFalsy();
  });

  it('brings trips and memos made on the web, and drops trips deleted there', async () => {
    server.add({ id: 5, title: '웹에서 만든 여행', travelDate: '2026-12-20', stops: [{ id: 'w1', title: '성수', lat: 37.54, lng: 127.05, status: 'VISITED', memo: '웹 메모' }] });
    await login(7);
    await openTrips('7');
    await syncTrips({ apiBase: API, pull: true });
    expect(trips()).toEqual([expect.objectContaining({ id: 'srv-5', serverId: 5, title: '웹에서 만든 여행' })]);
    expect(trips()[0].stops[0]).toEqual({ id: 'w1', title: '성수', lat: 37.54, lng: 127.05, status: 'VISITED', memo: '웹 메모' });

    changeTrip('srv-5', (t) => withStop(t, 'w1', { memo: '앱 메모' }));
    await settle();
    expect(server.rows.get(5).stops[0].memo).toBe('앱 메모');

    server.rows.delete(5);
    await syncTrips({ apiBase: API, pull: true });
    expect(trips()).toEqual([]);
  });

  it('does not lose a press made while the account list is on its way', async () => {
    server.add({ id: 5, title: '여행', travelDate: '2026-12-20', stops: [{ id: 'w1', title: '성수', lat: 37.54, lng: 127.05, status: 'PLANNED' }] });
    await login(7);
    await openTrips('7');
    await syncTrips({ apiBase: API, pull: true });
    let release = () => {};
    server.gate = new Promise((resolve) => (release = resolve));
    const round = syncTrips({ apiBase: API, pull: true });
    await settle();
    changeTrip('srv-5', (t) => withStop(t, 'w1', { status: 'VISITED' }));
    release();
    server.gate = null;
    await round;
    await settle();
    expect(trips()[0].stops[0].status).toBe('VISITED');
    expect(server.rows.get(5).stops[0].status).toBe('VISITED');
  });

  it('deletes from the account too, even when pressed during the first save or offline', async () => {
    await login(7);
    await openTrips('7');
    await syncTrips({ apiBase: API, pull: true });
    let release = () => {};
    server.gate = new Promise((resolve) => (release = resolve));
    const trip = (await startTrip(course())) as Trip;
    await settle();
    deleteTrip(trip.id);
    release();
    server.gate = null;
    await settle();
    expect(server.rows.size).toBe(0);
    expect(trips()).toEqual([]);

    server.add({ id: 5, title: '여행', travelDate: '2026-12-20', stops: [{ id: 'w1', title: '성수', lat: 37.54, lng: 127.05, status: 'PLANNED' }] });
    await syncTrips({ apiBase: API, pull: true });
    server.online = false;
    deleteTrip('srv-5');
    await settle();
    expect((await stored('7')).deletes).toEqual([{ id: 'srv-5', serverId: 5 }]);
    server.online = true;
    await syncTrips({ apiBase: API, pull: true });
    expect(server.rows.size).toBe(0);
    expect(trips()).toEqual([]);
  });

  it('lets a trip go when it was deleted on another device before the phone heard of the save', async () => {
    await login(7);
    await openTrips('7');
    await syncTrips({ apiBase: API, pull: true });
    server.loseNext = true;
    const trip = (await startTrip(course())) as Trip;
    await settle();
    server.gone.add(trip.id);
    server.rows.clear();
    await syncTrips({ apiBase: API, pull: true });
    expect(trips()).toEqual([]);
    expect(useTripStore.getState().sync).toBe('done');
  });
});

describe('whose trips', () => {
  it('moves guest trips to the first account once, and shows no one else’s', async () => {
    const mine = render(<TripLogNativeScreen apiBase={API} onNavigate={jest.fn()} />);
    expect(await screen.findByText('여행 기록은 이 휴대폰에 저장돼요. 로그인하면 계정에도 저장돼요.')).toBeTruthy();
    await act(async () => { await startTrip(course({ title: '손님 여행' })); });
    await login(7);
    await waitFor(() => expect(screen.getByText('여행 기록은 내 계정에 저장돼요.')).toBeTruthy());
    expect(screen.getByText('손님 여행')).toBeTruthy();
    expect([...server.rows.values()].map((r) => r.title)).toEqual(['손님 여행']);

    // Another person on the same phone.
    await logout();
    expect(screen.queryByText('손님 여행')).toBeNull();
    expect(await screen.findByText('로그인하지 않고 만든 여행은 이 휴대폰에만 저장돼요.')).toBeTruthy();
    await act(async () => { await startTrip(course({ title: '둘째 손님 여행' })); });
    server.account = '8';
    server.rows.clear();
    await login(8);
    await waitFor(() => expect(screen.getByText('여행 기록은 내 계정에 저장돼요.')).toBeTruthy());
    expect(screen.queryByText('둘째 손님 여행')).toBeNull();
    expect(screen.queryByText('손님 여행')).toBeNull();
    expect(server.rows.size).toBe(0);
    mine.unmount();
  });

  it('drops an answer that arrives after the person logged out', async () => {
    server.add({ id: 5, title: '앞 사람 여행', travelDate: '2026-12-20', stops: [{ id: 'w1', title: '성수', lat: 37.54, lng: 127.05, status: 'PLANNED' }] });
    await login(7);
    await openTrips('7');
    let release = () => {};
    server.gate = new Promise((resolve) => (release = resolve));
    const round = syncTrips({ apiBase: API, pull: true });
    await settle();
    await logout();
    await openTrips(null);
    release();
    await round;
    await settle();
    expect(trips()).toEqual([]);
    expect(await stored(null)).toBeNull();
  });
});

describe('TRIP_LIVE screen', () => {
  const show = async () => {
    const onNavigate = jest.fn();
    render(<TripLiveNativeScreen apiBase={API} onNavigate={onNavigate} />);
    await settle();
    return onNavigate;
  };

  it('is no longer web-only', () => {
    expect(WEB_ONLY_SCREENS.TRIP_LIVE).toBeUndefined();
    expect(WEB_ONLY_SCREENS.TRIP_LOG).toBeUndefined();
  });

  it('explains how to start when there is no trip', async () => {
    const onNavigate = await show();
    expect(screen.getByText('진행 중인 여행이 없어요')).toBeTruthy();
    fireEvent.press(screen.getByText('코스 만들러 가기'));
    fireEvent.press(screen.getByText('내 여행 목록'));
    fireEvent.press(screen.getByText('로그인하고 내 계정의 여행 보기'));
    expect(onNavigate.mock.calls.map(([path]) => path)).toEqual(['/ROUTE_PLANNER', '/TRIP_LOG', '/LOGIN_PAGE?returnTo=%2FTRIP_LIVE']);
  });

  it('offers an unfinished trip that was started somewhere else', async () => {
    server.add({ id: 5, title: '웹에서 시작한 여행', travelDate: '2026-12-28', stops: [{ id: 'w1', title: '성수', lat: 37.54, lng: 127.05, status: 'PLANNED' }] });
    server.add({ id: 6, title: '다녀온 여행', travelDate: '2026-12-20', stops: [{ id: 'w1', title: '성수', lat: 37.54, lng: 127.05, status: 'VISITED' }] });
    await login(7);
    await show();
    expect(screen.queryByText(/다녀온 여행/)).toBeNull();
    fireEvent.press(screen.getByText('웹에서 시작한 여행 · 2026-12-28'));
    expect(screen.getByText('다음: 성수')).toBeTruthy();
  });

  it('counts a double tap once, then goes on to the end', async () => {
    let now = 1_000_000;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    await startTrip(course());
    const onNavigate = await show();
    expect(screen.getByText('다음: 광장시장')).toBeTruthy();
    fireEvent.press(screen.getByText('도착했어요 ✓'));
    fireEvent.press(screen.getByText('도착했어요 ✓'));
    expect(screen.getByText('다음: 북촌한옥마을')).toBeTruthy();
    now += 1000;
    fireEvent.press(screen.getByText('건너뛰기'));
    now += 1000;
    fireEvent.press(screen.getByText('빼고 이어 가기'));
    expect(screen.getByText('오늘 코스를 모두 마쳤어요')).toBeTruthy();
    expect(screen.getByText('임시 휴무 때문에 건너뜀')).toBeTruthy();
    fireEvent.press(screen.getByText('여행 마치고 기록 보기'));
    expect(onNavigate).toHaveBeenCalledWith('/TRIP_LOG');
    expect(useTripStore.getState().activeId).toBeNull();
  });

  it('swaps the next place for a nearby one', async () => {
    server.nearby = [{ contentId: 'alt', title: '통인시장', addr: '서울특별시 종로구', mapY: 37.571, mapX: 127.0, areaCode: '1' }];
    await startTrip(course());
    await show();
    fireEvent.press(screen.getByText('다른 맛집 보기'));
    expect(await screen.findByText('통인시장 · 0.1km')).toBeTruthy();
    fireEvent.press(screen.getByText('여기로 바꾸기'));
    expect(screen.getByText('다음: 통인시장')).toBeTruthy();
    expect(screen.getByText('웨이팅 때문에 「통인시장」 장소로 바꿈')).toBeTruthy();
    expect(screen.queryByTestId('trip-alternatives')).toBeNull();
  });

  it('filters the cards and opens map apps', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined as never);
    await startTrip(course());
    await show();
    fireEvent.press(screen.getByText('비'));
    expect(screen.getByText('날씨 정보를 지금 받을 수 없어요. 실내 장소는 아래 버튼으로 찾아볼 수 있어요.')).toBeTruthy();
    expect(screen.queryByText('다른 맛집 보기')).toBeNull();
    fireEvent.press(screen.getByText('길찾기'));
    fireEvent.press(screen.getByText('🚻 화장실'));
    expect(openURL.mock.calls.map(([url]) => url)).toEqual([directionsUrl(PLACES[0]), nearbyUrl('공중화장실', PLACES[0])]);
  });
});

describe('TRIP_LOG screen', () => {
  const show = async () => {
    const onNavigate = jest.fn();
    const view = render(<TripLogNativeScreen apiBase={API} onNavigate={onNavigate} />);
    await settle();
    return { onNavigate, view };
  };

  it('saves a memo to the account when the box is left', async () => {
    await login(7);
    await startTrip(course());
    await show();
    fireEvent.changeText(screen.getByLabelText('광장시장 메모'), '빈대떡 맛있음');
    fireEvent(screen.getByLabelText('광장시장 메모'), 'blur');
    await settle();
    expect([...server.rows.values()][0].stops[0].memo).toBe('빈대떡 맛있음');
    expect(screen.getByDisplayValue('빈대떡 맛있음')).toBeTruthy();
  });

  it('saves a memo when the screen is closed while typing', async () => {
    await startTrip(course());
    const { view } = await show();
    fireEvent.changeText(screen.getByLabelText('남산타워 메모'), '야경');
    view.unmount();
    expect(trips()[0].stops[2].memo).toBe('야경');
  });

  it('asks before deleting', async () => {
    await startTrip(course());
    await show();
    fireEvent.press(screen.getByText('기록 지우기'));
    expect(trips()).toHaveLength(1);
    fireEvent.press(screen.getByText('취소'));
    fireEvent.press(screen.getByText('기록 지우기'));
    fireEvent.press(screen.getByText('네, 지울게요'));
    expect(trips()).toHaveLength(0);
    expect(screen.getByText('아직 여행 기록이 없어요')).toBeTruthy();
  });

  it('uses a course again as a new trip for today', async () => {
    const old = (await startTrip(course({ travelDate: '2026-12-01' }))) as Trip;
    changeTrip(old.id, (t) => withStop(t, 'p1', { status: 'VISITED', memo: '메모' }));
    const { onNavigate } = await show();
    fireEvent.press(screen.getByText('이 코스 다시 쓰기'));
    await waitFor(() => expect(onNavigate).toHaveBeenCalledWith('/TRIP_LIVE'));
    expect(trips()).toHaveLength(2);
    const made = trips().find((t) => t.id === useTripStore.getState().activeId);
    expect(made?.travelDate).toBe(todayInSeoul());
    expect(made?.stops.every((s) => s.status === 'PLANNED' && s.memo === undefined)).toBe(true);
    expect(trips().find((t) => t.id === old.id)?.stops[0]).toMatchObject({ status: 'VISITED', memo: '메모' });
  });

  it('offers another try when the account did not get the trip', async () => {
    await login(7);
    server.online = false;
    await startTrip(course());
    await show();
    expect(screen.getByText('아직 계정에 올리지 못한 기록이 있어요. 이 휴대폰에는 저장돼 있어요.')).toBeTruthy();
    server.online = true;
    fireEvent.press(screen.getByText('계정에 다시 올리기'));
    await settle();
    expect(screen.getByText('여행 기록은 내 계정에 저장돼요.')).toBeTruthy();
    expect(server.rows.size).toBe(1);
  });
});

describe('starting from the travel bot', () => {
  it('turns the course it answered into a trip', async () => {
    const itinerary = [{ day: 1, morning: { places: [{ poiId: 'poi-1', name: '경복궁', lat: 37.57, lon: 126.97, visitTime: '10:00–12:00' }] }, afternoon: { places: [{ poiId: 'poi-2', name: '북촌', lat: 37.58, lon: 126.98 }] } }];
    global.fetch = jest.fn(async (url: string) =>
      url.endsWith('/api/kride/chat')
        ? json(200, { intent: 'itinerary', itinerary: { itinerary, mapData: { markers: [{ id: 'poi-1', name: '경복궁', lat: 37.57, lng: 126.97 }] } } })
        : json(404, {})) as unknown as typeof fetch;
    const onNavigate = jest.fn();
    render(<KrideFocusNativeScreen apiBase={API} onNavigate={onNavigate} autoGenerate={false} />);
    expect(screen.queryByText(/여행 시작하기/)).toBeNull();
    fireEvent.press(screen.getByText('서울 하루 코스 추천'));
    fireEvent.press(await screen.findByText('이 코스로 여행 시작하기 · 2곳'));
    await waitFor(() => expect(onNavigate).toHaveBeenCalledWith('/TRIP_LIVE'));
    expect(trips()[0]).toMatchObject({ source: 'route', travelDate: todayInSeoul() });
    expect(trips()[0].stops.map((s) => [s.title, s.plannedTime])).toEqual([['경복궁', '10:00'], ['북촌', undefined]]);
  });
});
