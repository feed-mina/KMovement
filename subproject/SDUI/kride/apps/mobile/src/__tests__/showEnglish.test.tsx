import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useSessionStore } from '@kride/core';
import ConcertDay from '../concerts/ConcertDay';
import { groupShows } from '../concerts/concerts';
import { setShowLang } from '../concerts/lang';
import SaleAlertButton from '../concerts/SaleAlertButton';
import { KOPIS_SOURCE } from '../concerts/showText';
import ConcertListNativeScreen from '../screens/ConcertListNativeScreen';
import ShowDetailNativeScreen from '../screens/ShowDetailNativeScreen';
import { resetTripsForTest, startTrip } from '../travel/tripStore';

/** 2027-01-01 가이드 5·6단계: 영어로 보기, 예매 시작 알림, 공연 날 화면. 계산은 웹 tests/lib/showDay.test.ts 가 같은 파일로 시험한다. */
jest.mock('expo-notifications', () => ({
  AndroidImportance: { HIGH: 6 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
  setNotificationChannelAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
  cancelScheduledNotificationAsync: jest.fn(async () => undefined),
}));
const notifications = Notifications as jest.Mocked<typeof Notifications>;
const ROW = {
  id: 1, artistId: 20, artistNameKo: '세븐틴(SEVENTEEN)', titleKo: 'JOURNEY', date: '2027-01-30', region: '부산', venue: '벡스코 제1전시장', officialUrl: 'https://nol.yanolja.com/a',
  description: '무대 정한 × 조슈아 (세븐틴 유닛) / 시작 18:00 / 가격 143,000원 / 예매처 NOL 티켓 https://nol.yanolja.com/a / 해외 예매 https://world.nol.com/a / 예매 열림 선예매 2027-01-05 20:00 / 예매 열림 일반 예매 2027-01-06 20:00 / 확인처 예매처 / 확인한 날 2027-01-01',
};
const originalFetch = global.fetch;
const clock = (now: string) => jest.useFakeTimers({ now: new Date(now), doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'queueMicrotask', 'nextTick'] });

beforeEach(async () => {
  clock('2027-01-01T03:00:00Z');
  jest.clearAllMocks();
  await AsyncStorage.clear();
  resetTripsForTest();
  let made = 0;
  notifications.scheduleNotificationAsync.mockImplementation(async () => `n${(made += 1)}`);
  notifications.requestPermissionsAsync.mockResolvedValue({ granted: true } as never);
  global.fetch = jest.fn(async (input: string) => {
    const url = String(input);
    const data = url.includes('/kpop/events/') ? ROW : url.includes('event-feed') ? { items: [ROW], totalCount: 1, artists: [] } : [];
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ data }) };
  }) as unknown as typeof fetch;
  await act(async () => { useSessionStore.setState({ isHydrated: true }); });
});
afterEach(async () => {
  act(() => setShowLang('ko'));
  jest.useRealTimers();
  global.fetch = originalFetch;
  await act(async () => { await useSessionStore.getState().clearSession(); });
});

it('switches the list and the detail to English and remembers it', async () => {
  const view = render(<ConcertListNativeScreen apiBase="https://api.example" onNavigate={jest.fn()} />);
  expect(await screen.findByText('143,000원')).toBeTruthy();
  fireEvent.press(screen.getByLabelText('Read in English'));
  expect(screen.getByText('K-pop concerts in Korea')).toBeTruthy();
  expect(screen.getByText('KRW 143,000')).toBeTruthy();
  expect(screen.getByLabelText('Jeonghan × Joshua, Jan 30, BEXCO, KRW 143,000')).toBeTruthy();
  expect(await AsyncStorage.getItem('kride.show-lang')).toBe('en');
  view.unmount();

  render(<ShowDetailNativeScreen apiBase="https://api.example" eventId={1} onNavigate={jest.fn()} onBack={jest.fn()} onAbroad={jest.fn()} />);
  expect(await screen.findByText('29 days to go')).toBeTruthy();
  expect(screen.getByText('6:00 PM')).toBeTruthy();
  expect(screen.getByText('Bring the passport you booked with.', { exact: false })).toBeTruthy();
  expect(screen.getByText('Open ticket page')).toBeTruthy();
  fireEvent.press(screen.getByText('Getting back'));
  expect(screen.getByText('Last train: no data yet')).toBeTruthy();
  fireEvent.press(screen.getByLabelText('한국어로 보기'));
  expect(screen.getByText('D-29')).toBeTruthy();
});

it('shows seat prices, the KOPIS source, and a venue known only by its address', async () => {
  const hall = { ...ROW, region: '대구', venue: '대구 엑스코', venueAddress: '대구광역시 북구 엑스코로 10', venueLat: 35.907, venueLng: 128.613, priceMin: 99000, priceMax: 143000, priceText: 'R석 143,000원, S석 99,000원', kopisId: 'PF1' };
  global.fetch = jest.fn(async (input: string) => {
    const url = String(input);
    const data = url.includes('/kpop/events/') ? hall : url.includes('event-feed') ? { items: [hall], totalCount: 1, artists: [] } : [];
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ data }) };
  }) as unknown as typeof fetch;
  render(<ShowDetailNativeScreen apiBase="https://api.example" eventId={1} onNavigate={jest.fn()} onBack={jest.fn()} onAbroad={jest.fn()} />);
  expect(await screen.findByText('R석 143,000원, S석 99,000원')).toBeTruthy();
  expect(screen.getByText(KOPIS_SOURCE)).toBeTruthy();
  fireEvent.press(screen.getByText('가는 길'));
  expect(screen.getByText('가까운 역은 아직 확인하지 못했어요')).toBeTruthy();
});

describe('ticket alerts', () => {
  const [show] = groupShows([ROW]);
  it('asks Android for a day before and 10 minutes before, and takes them back', async () => {
    render(<SaleAlertButton show={show} />);
    fireEvent.press(screen.getByText('예매 시작 알림 받기'));
    expect(await screen.findByText('예매 시작 알림 끄기')).toBeTruthy();
    const made = notifications.scheduleNotificationAsync.mock.calls.map(([call]) => [call.content.title, new Date((call.trigger as unknown as { date: number }).date).toISOString()]);
    expect(made).toEqual([
      ['정한 × 조슈아 선예매, 내일 열려요', '2027-01-04T11:00:00.000Z'],
      ['정한 × 조슈아 선예매, 10분 뒤에 열려요', '2027-01-05T10:50:00.000Z'],
      ['정한 × 조슈아 일반 예매, 내일 열려요', '2027-01-05T11:00:00.000Z'],
      ['정한 × 조슈아 일반 예매, 10분 뒤에 열려요', '2027-01-06T10:50:00.000Z'],
    ]);
    fireEvent.press(screen.getByText('예매 시작 알림 끄기'));
    expect(await screen.findByText('예매 시작 알림 받기')).toBeTruthy();
    expect(notifications.cancelScheduledNotificationAsync).toHaveBeenCalledTimes(4);
  });
  it('says so when notifications are blocked, and hides once every sale is open', async () => {
    notifications.requestPermissionsAsync.mockResolvedValue({ granted: false } as never);
    const view = render(<SaleAlertButton show={show} />);
    fireEvent.press(screen.getByText('예매 시작 알림 받기'));
    expect(await screen.findByText(/알림이 막혀 있어요/)).toBeTruthy();
    expect(notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
    view.unmount();
    clock('2027-01-07T00:00:00Z');
    render(<SaleAlertButton show={show} />);
    expect(screen.toJSON()).toBeNull();
  });
});

describe('the day of the show', () => {
  const save = () => act(async () => {
    await startTrip({ title: '공연 날', travelDate: '2027-01-30', source: 'route', places: [
      { id: 'museum', title: '부산시립미술관', lat: 35.1667, lng: 129.137, plannedTime: '14:00' },
      { id: 'show-1', title: '정한 × 조슈아 공연 · 벡스코', lat: 35.1691, lng: 129.1363, plannedTime: '18:00' },
    ] });
  });
  it('stays away on other days', async () => {
    await save();
    render(<ConcertDay onNavigate={jest.fn()} />);
    await waitFor(() => expect(screen.toJSON()).toBeNull());
  });
  it('counts down and says one thing to do now', async () => {
    clock('2027-01-30T06:40:00Z'); // 서울 15:40
    await save();
    const go = jest.fn();
    render(<ConcertDay onNavigate={go} />);
    expect(await screen.findByText('2:20')).toBeTruthy();
    expect(screen.getByText('지금은 공연장으로 갈 시간')).toBeTruthy();
    expect(screen.getByText('정보 없음')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('공연 정보'));
    expect(go).toHaveBeenCalledWith('/KPOP_EVENT_DETAIL?eventId=1');
  });
});
