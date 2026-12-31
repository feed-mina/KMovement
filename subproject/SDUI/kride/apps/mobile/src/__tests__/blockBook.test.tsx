import React from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useSessionStore } from '@kride/core';
import BlockBookNativeScreen from '../screens/BlockBookNativeScreen';
import { MAX_AREAS, placesToWatch, refreshBlockAlert, turnOffBlockAlert, turnOnBlockAlert } from '../blocks/blockAlert';
import { BLOCK_ALERT_TASK, TELL_AGAIN_MS, onBlockArea, readAlertBox } from '../blocks/blockAlertTask';
import { bookKey, collectBlock, mergeCollected, openBlockBook, resetBlockBookForTest, slotInfo, syncBlockBook, useBlockBookStore, type CollectedBlock } from '../blocks/blockBook';
import { BLOCK_SETS } from '../blocks/blockCatalog';
import { COLLECT_RADIUS_M, LOCATION_FRESH_MS, formatDistance, readBlockLocation, type BlockLocation } from '../blocks/blockLocation';
import { followBlockBook } from '../blocks/useBlockAlert';
import { resetTripsForTest } from '../travel/tripStore';

/** 2026-12-31: 앱의 내 성지 도감과 도착 알림. 웹과 같은 규칙으로 받고, 같은 계정에 모은다. */

jest.mock('expo-router', () => ({ useRouter: jest.fn(), useRootNavigationState: jest.fn() }));
jest.mock('expo-task-manager', () => ({ defineTask: jest.fn() }));
jest.mock('expo-location', () => ({
  Accuracy: { High: 4 },
  GeofencingEventType: { Enter: 1, Exit: 2 },
  requestForegroundPermissionsAsync: jest.fn(),
  getForegroundPermissionsAsync: jest.fn(),
  requestBackgroundPermissionsAsync: jest.fn(),
  getBackgroundPermissionsAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
  startGeofencingAsync: jest.fn(),
  stopGeofencingAsync: jest.fn(),
  hasStartedGeofencingAsync: jest.fn(),
}));
jest.mock('expo-notifications', () => ({
  AndroidImportance: { HIGH: 6 },
  setNotificationChannelAsync: jest.fn(),
  setNotificationHandler: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  getPermissionsAsync: jest.fn(),
}));

const API = 'https://api.example';
const ALL = BLOCK_SETS.flatMap((set) => set.places);
const [PALGAK, JOGYESA] = BLOCK_SETS[0].places;
const NOW = 1_800_000_000_000;
const NOBODY = new Set<string>();
const location = Location as jest.Mocked<typeof Location>;
const notifications = Notifications as jest.Mocked<typeof Notifications>;
const json = (status: number, data: unknown) => ({ ok: status < 300, status, json: async () => ({ data }) }) as unknown as Response;
const originalFetch = global.fetch;

/** 장소에서 북쪽으로 meters 만큼 떨어진 곳. */
const north = (place: { lat: number; lng: number }, meters: number) => ({ lat: place.lat + meters / 111_195, lng: place.lng });
const standing = (place: { lat: number; lng: number }, meters: number, at = NOW): BlockLocation => ({ status: 'ok', ...north(place, meters), accuracy: 10, at });
const gps = (place: { lat: number; lng: number }, meters: number, accuracy = 10) => {
  const at = north(place, meters);
  location.getCurrentPositionAsync.mockResolvedValue({ coords: { latitude: at.lat, longitude: at.lng, accuracy } } as never);
};
const allow = (granted = true) => ({ granted, android: { accuracy: 'fine' } }) as never;
const login = (userSqno: number | null) =>
  act(() => useSessionStore.setState({ isHydrated: true, isLoggedIn: userSqno !== null, user: userSqno === null ? null : { userSqno } } as never));

beforeEach(async () => {
  jest.clearAllMocks();
  await resetBlockBookForTest();
  resetTripsForTest();
  await AsyncStorage.clear();
  global.fetch = jest.fn(async () => json(200, [])) as unknown as typeof fetch;
  for (const ask of [location.requestForegroundPermissionsAsync, location.getForegroundPermissionsAsync, location.requestBackgroundPermissionsAsync, location.getBackgroundPermissionsAsync]) {
    (ask as jest.Mock).mockResolvedValue(allow());
  }
  notifications.requestPermissionsAsync.mockResolvedValue(allow());
  notifications.getPermissionsAsync.mockResolvedValue(allow());
  location.hasStartedGeofencingAsync.mockResolvedValue(true);
  location.startGeofencingAsync.mockResolvedValue(undefined);
  jest.spyOn(AppState, 'addEventListener').mockReturnValue({ remove: jest.fn() } as never);
  login(null);
});
afterEach(() => {
  global.fetch = originalFetch;
  jest.restoreAllMocks();
});

describe('받는 규칙 (웹과 같다)', () => {
  it('150m 안에서만 위치로 받고, 멀면 방문 체크가 있어도 잠긴다', () => {
    expect(COLLECT_RADIUS_M).toBe(150);
    expect(slotInfo(JOGYESA, [], NOBODY, standing(JOGYESA, 140), NOW)).toEqual({ state: 'available', proof: 'location' });
    expect(slotInfo(JOGYESA, [], new Set([JOGYESA.placeKey]), standing(JOGYESA, 160), NOW).state).toBe('locked');
    expect(slotInfo(JOGYESA, [], NOBODY, standing(JOGYESA, 10), NOW + LOCATION_FRESH_MS + 1).state).toBe('locked');
  });
  it('위치를 못 쓰면 방문 체크한 곳만 "위치 확인 안 됨"으로 받는다', () => {
    const visited = new Set([JOGYESA.placeKey]);
    expect(slotInfo(JOGYESA, [], visited, { status: 'denied' })).toEqual({ state: 'available', proof: 'visit' });
    expect(slotInfo(PALGAK, [], visited, { status: 'denied' }).state).toBe('locked');
    expect(slotInfo(JOGYESA, [], visited, { status: 'idle' }).state).toBe('locked');
  });
  it('같은 장소는 먼저 받은 기록을 남기고, 위치 확인 표시는 지워지지 않는다', () => {
    const early: CollectedBlock = { placeKey: 'a', blockId: 'gate', title: 'A', collectedAt: 1, proof: 'visit' };
    expect(mergeCollected([{ ...early, collectedAt: 2, proof: 'location' }], [early])).toEqual([{ ...early, proof: 'location' }]);
  });
  it('위치의 거절 · 부정확 · 실패를 값으로 돌려준다', async () => {
    gps(JOGYESA, 0);
    expect(await readBlockLocation(() => NOW)).toEqual({ status: 'ok', lat: JOGYESA.lat, lng: JOGYESA.lng, accuracy: 10, at: NOW });
    gps(JOGYESA, 0, 900);
    expect(await readBlockLocation()).toEqual({ status: 'imprecise', accuracy: 900 });
    location.getCurrentPositionAsync.mockRejectedValue(new Error('off'));
    expect(await readBlockLocation()).toEqual({ status: 'unavailable' });
    location.requestForegroundPermissionsAsync.mockResolvedValue(allow(false));
    expect(await readBlockLocation()).toEqual({ status: 'denied' });
    expect([formatDistance(4), formatDistance(148), formatDistance(3240), formatDistance(24_600)]).toEqual(['약 10m', '약 150m', '약 3.2km', '약 25km']);
  });
});

describe('저장과 계정', () => {
  it('받은 블록은 휴대폰에 남고, 처음 로그인한 계정으로 한 번만 옮긴다', async () => {
    await openBlockBook(null);
    expect(collectBlock(JOGYESA.placeKey, standing(JOGYESA, 20), NOBODY, NOW)?.proof).toBe('location');
    expect(collectBlock(PALGAK.placeKey, standing(JOGYESA, 20), NOBODY, NOW)).toBeNull();
    await openBlockBook('7');
    expect(useBlockBookStore.getState().blocks.map((b) => b.placeKey)).toEqual([JOGYESA.placeKey]);
    expect(JSON.parse((await AsyncStorage.getItem(bookKey('7'))) ?? '[]')).toHaveLength(1);
    await openBlockBook('8');
    expect(useBlockBookStore.getState().blocks).toEqual([]);
    await openBlockBook(null);
    expect(useBlockBookStore.getState()).toMatchObject({ blocks: [], guestCanMove: false });
  });
  it('계정에 올리고, 웹에서 받은 블록을 합친다. 실패해도 휴대폰의 블록은 그대로다', async () => {
    await openBlockBook('7');
    collectBlock(JOGYESA.placeKey, standing(JOGYESA, 20), NOBODY, NOW);
    global.fetch = jest.fn(async () => json(500, null)) as unknown as typeof fetch;
    await syncBlockBook(API);
    expect(useBlockBookStore.getState()).toMatchObject({ sync: 'failed', blocks: [{ placeKey: JOGYESA.placeKey }] });

    const fetchMock = jest.fn(async (_url: string, init: RequestInit) =>
      json(200, [...JSON.parse(String(init.body)).souvenirs, { placeKey: PALGAK.placeKey, blockId: 'pavilion', title: '북악팔각정', collectedAtMs: NOW - 5, verifiedBy: 'VISIT_CHECK' }]));
    global.fetch = fetchMock as unknown as typeof fetch;
    await syncBlockBook(API);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${API}/api/v1/travel/me/block-souvenirs/import`);
    expect(new Headers(init.headers).get('X-Kride-Travel-Account')).toBe('7');
    expect(JSON.parse(String(init.body)).souvenirs).toEqual([{ placeKey: JOGYESA.placeKey, blockId: 'gate', title: '조계사', collectedAtMs: NOW, verifiedBy: 'LOCATION' }]);
    expect(useBlockBookStore.getState().sync).toBe('done');
    expect(useBlockBookStore.getState().blocks.map((b) => [b.placeKey, b.proof])).toEqual([[PALGAK.placeKey, 'visit'], [JOGYESA.placeKey, 'location']]);
  });
  it('로그인 전에는 서버를 부르지 않는다', async () => {
    await openBlockBook(null);
    await syncBlockBook(API);
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

describe('도착 알림', () => {
  const enter = (placeKey: string, now: number) => onBlockArea({ data: { eventType: 1, region: { identifier: placeKey } } }, now);

  it('아직 못 받은 곳을 150m 구역으로 맡기고, 안드로이드의 100곳 제한 안에 들어간다', async () => {
    expect(ALL.length).toBeLessThanOrEqual(MAX_AREAS);
    expect(await turnOnBlockAlert([JOGYESA.placeKey])).toBe('on');
    const [task, areas = []] = location.startGeofencingAsync.mock.calls[0];
    expect(task).toBe(BLOCK_ALERT_TASK);
    expect(areas).toHaveLength(ALL.length - 1);
    expect(areas[0]).toEqual({ identifier: PALGAK.placeKey, latitude: PALGAK.lat, longitude: PALGAK.lng, radius: 150, notifyOnEnter: true, notifyOnExit: false });
    expect(areas.some((a) => a.identifier === JOGYESA.placeKey)).toBe(false);
  });
  it('허락이 하나라도 없으면 켜지 않고 무엇이 없는지 알려 준다', async () => {
    location.requestBackgroundPermissionsAsync.mockResolvedValue(allow(false));
    expect(await turnOnBlockAlert([])).toBe('always');
    location.requestForegroundPermissionsAsync.mockResolvedValue({ granted: true, android: { accuracy: 'coarse' } } as never);
    expect(await turnOnBlockAlert([])).toBe('precise');
    location.requestForegroundPermissionsAsync.mockResolvedValue(allow(false));
    expect(await turnOnBlockAlert([])).toBe('location');
    notifications.requestPermissionsAsync.mockResolvedValue(allow(false));
    expect(await turnOnBlockAlert([])).toBe('notification');
    expect(location.startGeofencingAsync).not.toHaveBeenCalled();
    expect((await readAlertBox()).on).toBe(false);
  });
  it('구역에 들어오면 한 번 알리고, 12시간 안에는 다시 알리지 않는다', async () => {
    await turnOnBlockAlert([]);
    await enter(JOGYESA.placeKey, NOW);
    await enter(JOGYESA.placeKey, NOW + 60_000);
    expect(notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
    expect(notifications.scheduleNotificationAsync.mock.calls[0][0]).toMatchObject({
      content: { body: '조계사에서 블록을 받을 수 있어요. 눌러서 받아 보세요.', data: { screen: 'BLOCK_BOOK', placeKey: JOGYESA.placeKey } },
    });
    await enter(JOGYESA.placeKey, NOW + TELL_AGAIN_MS);
    expect(notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(2);
  });
  it('나갈 때, 모르는 구역, 꺼 둔 뒤에는 알리지 않는다', async () => {
    await turnOnBlockAlert([PALGAK.placeKey]);
    await onBlockArea({ data: { eventType: 2, region: { identifier: JOGYESA.placeKey } } }, NOW);
    await enter(PALGAK.placeKey, NOW);
    await turnOffBlockAlert();
    await enter(JOGYESA.placeKey, NOW);
    expect(notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
    expect(location.stopGeofencingAsync).toHaveBeenCalledWith(BLOCK_ALERT_TASK);
    location.startGeofencingAsync.mockClear();
    expect(await refreshBlockAlert([])).toBe('off');
    expect(location.startGeofencingAsync).not.toHaveBeenCalled();
  });
  it('블록을 받으면 그곳을 빼고 구역을 다시 맡긴다', async () => {
    await openBlockBook(null);
    await turnOnBlockAlert([]);
    location.startGeofencingAsync.mockClear();
    const stop = followBlockBook();
    await waitFor(() => expect(location.startGeofencingAsync).toHaveBeenCalledTimes(1));
    act(() => void collectBlock(JOGYESA.placeKey, standing(JOGYESA, 20), NOBODY, NOW));
    await waitFor(() => expect(location.startGeofencingAsync).toHaveBeenCalledTimes(2));
    expect(location.startGeofencingAsync.mock.calls[1][1]).toHaveLength(ALL.length - 1);
    expect(Object.keys((await readAlertBox()).places)).not.toContain(JOGYESA.placeKey);
    stop();
  });
  it('이름에는 아티스트를 붙인다', () => {
    expect(placesToWatch([]).find((p) => p.title === '얼큰한 조벡이 수제비')?.name).toBe('얼큰한 조벡이 수제비(레드벨벳)');
  });
});

describe('도감 화면', () => {
  const show = (near?: string) => render(<BlockBookNativeScreen apiBase={API} near={near} onNavigate={jest.fn()} />);

  it('기본 9곳이 먼저 나오고, 아티스트를 고르면 그 장소로 바뀐다', async () => {
    show();
    expect(await screen.findByText('북악팔각정')).toBeTruthy();
    expect(screen.getByText('9곳 중 0곳')).toBeTruthy();
    fireEvent.press(screen.getByText('블랙핑크 0/12'));
    expect(screen.getByText('12곳 중 0곳')).toBeTruthy();
    expect(screen.queryByText('북악팔각정')).toBeNull();
  });
  it('성지에서 위치를 확인하고 블록을 받는다', async () => {
    gps(JOGYESA, 60);
    show();
    fireEvent.press(await screen.findByText('내 위치 확인'));
    expect(await screen.findByText('조계사에 도착했어요. 블록을 받아 보세요.')).toBeTruthy();
    expect(screen.getByText('기본 0/9 · 받기 1')).toBeTruthy();
    fireEvent.press(screen.getByText('여기 있어요 · 블록 받기'));
    expect(await screen.findByText('위치 확인됨 (성지 150m 안)')).toBeTruthy();
    fireEvent.press(screen.getByText('닫기'));
    expect(screen.getByText('9곳 중 1곳')).toBeTruthy();
  });
  it('도착 알림을 누르고 들어오면 위치를 바로 확인하고, 다른 아티스트의 성지면 그 묶음을 연다', async () => {
    const place = BLOCK_SETS.find((set) => set.artist === '레드벨벳')!.places[0];
    gps(place, 30);
    show('tapped-1');
    expect(await screen.findByText(`${place.title}(레드벨벳)에 도착했어요. 블록을 받아 보세요.`)).toBeTruthy();
    expect(screen.getByText('5곳 중 0곳')).toBeTruthy();
    fireEvent.press(screen.getByText(`${place.title} 블록 받기`));
    expect(await screen.findByText('위치 확인됨 (성지 150m 안)')).toBeTruthy();
    fireEvent.press(screen.getByText('닫기'));
    expect(screen.queryByText(`${place.title} 블록 받기`)).toBeNull();
    expect(screen.getByText('5곳 중 1곳')).toBeTruthy();
  });
  it('알림은 무엇을 물을지 먼저 알려 준 뒤에 켜고, 끌 수 있다', async () => {
    show();
    fireEvent.press(await screen.findByText('도착 알림 켜기'));
    expect(notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    fireEvent.press(screen.getByText('이어서 켜기'));
    fireEvent.press(await screen.findByText('도착 알림 끄기'));
    expect(await screen.findByText('도착 알림 켜기')).toBeTruthy();
    expect((await readAlertBox()).on).toBe(false);
  });
  it('「항상 허용」이 아니면 왜 안 켜졌는지 말하고 설정으로 안내한다', async () => {
    location.requestBackgroundPermissionsAsync.mockResolvedValue(allow(false));
    show();
    fireEvent.press(await screen.findByText('도착 알림 켜기'));
    fireEvent.press(screen.getByText('이어서 켜기'));
    expect(await screen.findByText(/「항상 허용」이 아니어서 켤 수 없어요/)).toBeTruthy();
    expect(screen.getByText('휴대폰 설정 열기')).toBeTruthy();
  });
});
