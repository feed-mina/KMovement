import React from 'react';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { Linking } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useSessionStore } from '@kride/core';
import ConcertDay from '../concerts/ConcertDay';
import { groupShows } from '../concerts/concerts';
import { setShowLang } from '../concerts/lang';
import type { Partner } from '../concerts/partners';
import SaleAlertButton from '../concerts/SaleAlertButton';
import { LANG_NAME, LANGS, type Lang } from '../concerts/showLang';
import { KOPIS_SOURCE, TEXT } from '../concerts/showText';
import ConcertListNativeScreen from '../screens/ConcertListNativeScreen';
import ShowDetailNativeScreen from '../screens/ShowDetailNativeScreen';
import { resetTripsForTest, startTrip } from '../travel/tripStore';

/** 2027-01-01 가이드 5·6단계: 다른 언어로 보기, 예매 시작 알림, 공연 날 화면. 계산은 웹 tests/lib/showDay.test.ts 가 같은 파일로 시험한다. */
jest.mock('expo-notifications', () => ({
  AndroidImportance: { HIGH: 6 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
  setNotificationChannelAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
  cancelScheduledNotificationAsync: jest.fn(async () => undefined),
}));
let mockPartners: Partner[] = [];
jest.mock('../concerts/partners', () => {
  const real = jest.requireActual('../concerts/partners');
  return { ...real, partnerRows: (lang: string, areaCode?: string) => real.partnerRows(lang, areaCode, mockPartners) };
});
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
  mockPartners = [];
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

const change = (from: Lang, to: Lang) => {
  fireEvent.press(screen.getByLabelText(`${TEXT[from].language}: ${LANG_NAME[from]}`));
  expect(screen.getAllByRole('radio').map((item) => item.props.accessibilityLabel)).toEqual(LANGS.map((lang) => LANG_NAME[lang]));
  fireEvent.press(screen.getByLabelText(LANG_NAME[to]));
  expect(screen.queryByRole('radio')).toBeNull();
};
const detail = () => render(<ShowDetailNativeScreen apiBase="https://api.example" eventId={1} onNavigate={jest.fn()} onBack={jest.fn()} onAbroad={jest.fn()} />);
/** 화면에 남은 한국어. */
const koreanLeft = () => [...JSON.stringify(screen.toJSON()).matchAll(/"([^"]*[가-힣][^"]*)"/g)].map(([, text]) => text.trim());

it('keeps the language button names that the phone tour presses', () => {
  const tour = readFileSync(resolve(__dirname, '../../e2e/course_android.py'), 'utf8');
  for (const lang of LANGS) expect(tour).toContain(`pick_language("${TEXT[lang].language}: ${LANG_NAME[lang]}"`);
});

it('switches the list and the detail to English and remembers it', async () => {
  const view = render(<ConcertListNativeScreen apiBase="https://api.example" onNavigate={jest.fn()} />);
  expect(await screen.findByText('143,000원')).toBeTruthy();
  change('ko', 'en');
  expect(screen.getByText('K-pop concerts in Korea')).toBeTruthy();
  expect(screen.getByText('KRW 143,000')).toBeTruthy();
  expect(screen.getByLabelText('Jeonghan × Joshua, Jan 30, BEXCO, KRW 143,000')).toBeTruthy();
  expect(await AsyncStorage.getItem('kride.show-lang')).toBe('en');
  view.unmount();

  detail();
  expect(await screen.findByText('29 days to go')).toBeTruthy();
  expect(screen.getByText('6:00 PM')).toBeTruthy();
  expect(screen.getByText('Bring the passport you booked with.', { exact: false })).toBeTruthy();
  expect(screen.getByText('Open ticket page')).toBeTruthy();
  fireEvent.press(screen.getByText('Getting back'));
  expect(screen.getByText('Last train: no data yet')).toBeTruthy();
  change('en', 'ko');
  expect(screen.getByText('D-29')).toBeTruthy();
});

it.each([
  ['ja', { list: '韓国のK-POPコンサート', price: '143,000ウォン', row: 'JEONGHAN × JOSHUA, 1月 30, BEXCO, 143,000ウォン', left: 'あと29日', day: '1月(土)', buy: 'チケットを見る', way: '帰り方', train: '終電の情報はありません' }],
  ['zh-Hant', { list: '韓國K-POP演唱會', price: '143,000韓元', row: '淨漢 × JOSHUA, 1月 30, BEXCO, 143,000韓元', left: '還有29天', day: '1月（週六）', buy: '前往購票', way: '回程', train: '沒有末班車資訊' }],
] as const)('reads the list and the detail in %s', async (lang, said) => {
  const view = render(<ConcertListNativeScreen apiBase="https://api.example" onNavigate={jest.fn()} />);
  expect(await screen.findByText('143,000원')).toBeTruthy();
  change('ko', lang);
  for (const text of [said.list, said.price]) expect(screen.getByText(text)).toBeTruthy();
  expect(screen.getByLabelText(said.row)).toBeTruthy();
  expect(await AsyncStorage.getItem('kride.show-lang')).toBe(lang);
  view.unmount();

  detail();
  for (const text of [said.left, said.day, said.buy]) expect(await screen.findByText(text)).toBeTruthy();
  // 공연장의 한국어 이름은 기사님께 보여 드릴 수 있게 일부러 함께 적는다.
  expect([...new Set(koreanLeft())]).toEqual(['벡스코 제1전시장']);
  fireEvent.press(screen.getByText(said.way));
  expect(screen.getByText(said.train)).toBeTruthy();
});

it('marks every partner link as an ad, records the press, and shows nothing without a link', async () => {
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  const empty = detail();
  await screen.findByText('D-29');
  expect(screen.queryByText('광고')).toBeNull();
  empty.unmount();

  mockPartners = [
    { id: 'stay-busan', kind: 'stay', seller: 'Stay Shop', areas: ['6'], links: { ko: { name: '부산 숙소', url: 'https://stay.example/ko' }, ja: { name: '釜山のホテル', url: 'https://stay.example/ja' } } },
    { id: 'seoul-only', kind: 'play', seller: 'Play Shop', areas: ['1'], links: { ko: { name: '서울 댄스 수업', url: 'https://play.example/ko' } } },
  ];
  detail();
  fireEvent.press(await screen.findByLabelText('광고, 부산 숙소, 숙소, Stay Shop'));
  expect(screen.queryByText('서울 댄스 수업')).toBeNull();
  expect(screen.getByText(/수수료를 받아요/)).toBeTruthy();
  expect(open).toHaveBeenCalledWith('https://stay.example/ko');
  expect(global.fetch).toHaveBeenCalledWith('https://api.example/api/v1/travel/booking-clicks', expect.objectContaining({ body: JSON.stringify({ placeKey: 'stay-busan', category: 'STAY', source: 'app_concert_detail' }) }));
  change('ko', 'ja');
  expect(screen.getByLabelText('広告, 釜山のホテル, 宿泊, Stay Shop')).toBeTruthy();
  fireEvent.press(screen.getByText('行き方'));
  expect(screen.queryByText('広告')).toBeNull();
});

it('shows seat prices, the KOPIS source, and a venue known only by its address', async () => {
  const hall = { ...ROW, region: '대구', venue: '대구 엑스코', venueAddress: '대구광역시 북구 엑스코로 10', venueLat: 35.907, venueLng: 128.613, priceMin: 99000, priceMax: 143000, priceText: 'R석 143,000원, S석 99,000원', kopisId: 'PF1' };
  global.fetch = jest.fn(async (input: string) => {
    const url = String(input);
    const data = url.includes('/kpop/events/') ? hall : url.includes('event-feed') ? { items: [hall], totalCount: 1, artists: [] } : [];
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ data }) };
  }) as unknown as typeof fetch;
  detail();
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
  it('writes the alert in the language of the screen', async () => {
    for (const [lang, button, title] of [
      ['en', 'Remind me when tickets open', 'Jeonghan × Joshua: Fan club presale opens tomorrow'],
      ['ja', '販売開始の通知を受け取る', 'JEONGHAN × JOSHUA：ファンクラブ先行は明日開始です'],
      ['zh-Hant', '開賣前通知我', '淨漢 × JOSHUA：會員預售明天開賣'],
    ] as const) {
      notifications.scheduleNotificationAsync.mockClear();
      await AsyncStorage.clear();
      const view = render(<SaleAlertButton show={show} lang={lang} />);
      fireEvent.press(screen.getByText(button));
      await waitFor(() => expect(notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(4));
      expect(notifications.scheduleNotificationAsync.mock.calls[0][0].content.title).toBe(title);
      view.unmount();
    }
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
