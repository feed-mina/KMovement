import React from 'react';
import { Linking } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useSessionStore } from '@kride/core';
import { aiStops, groupByDay, kakaoDirections, legLabel, summarize, tourStops } from '../course/courseStops';
import { buildAiRequest, emptyProblem, refusalCode } from '../course/aiCourse';
import { upcomingDates } from '../course/dates';
import { TABS, WEB_ONLY_SCREENS } from '../screenPolicy';
import { refreshSavedPlaces, resetSavedPlacesForTest, startSavedPlaces, toggleSavedPlace } from '../travel/savedPlaces';
import { resetTripsForTest, useTripStore } from '../travel/tripStore';
import RoutePlannerNativeScreen, { resolveMode } from '../screens/RoutePlannerNativeScreen';

/** 코스 만들기 (ROUTE_PLANNER): 기본 코스 · 저장한 장소 · AI 코스 on one screen, directions in Kakao Map. */

const API = 'https://api.example';
jest.setTimeout(30000);

const answer = (body: unknown, status = 200) =>
  ({ ok: status >= 200 && status < 300, status, headers: { get: () => null }, json: async () => body }) as unknown as Response;
const originalFetch = global.fetch;
type Handler = (url: string, init?: RequestInit) => Response;
const serve = (handler: Handler) => {
  const mock = jest.fn(async (url: string, init?: RequestInit) => handler(String(url), init));
  global.fetch = mock as unknown as typeof fetch;
  return mock;
};
const callsTo = (mock: jest.Mock, part: string) => mock.mock.calls.filter(([url]) => String(url).includes(part));
const bodyOf = (call: any[]) => JSON.parse(call[1].body);

const logIn = () => act(() => useSessionStore.getState().setSession({ accessToken: 'tok', refreshToken: 'ref', userSqno: 7 }));

const FOOD = [
  { contentId: 'a', title: '첫 집', addr: '서울 중구', mapX: 126.98, mapY: 37.55 },
  { contentId: 'far', title: '먼 집', addr: '서울 노원구', mapX: 127.08, mapY: 37.65 },
  { contentId: 'near', title: '가까운 집', addr: '서울 용산구', mapX: 126.981, mapY: 37.551 },
  { contentId: 'none', title: '좌표 없는 집' },
];
const SAVED = [
  { id: 'A', title: '남산 성지', addr: null, lat: 37.55, lng: 126.98 },
  { id: 'B', title: '골목 카페', addr: '서울 중구', lat: 37.56, lng: 126.99, areaCode: '1' },
  { id: 'C', title: '쉬는 식당', addr: '서울 중구', lat: 37.551, lng: 126.981 },
];
const everyDay = (hours: number[][]) => Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((day) => [String(day), hours]));
const HOURS = {
  A: { status: 'verified', weekly: everyDay([[600, 1320]]) },
  B: { status: 'unverified', weekly: everyDay([[600, 1320]]) },
  C: { status: 'unverified', weekly: everyDay([]) },
};
const COURSE = {
  status: 'ok',
  aiSummary: '걷기 좋은 순서로 골랐어요.',
  scopeNotice: '방문 전 꼭 확인하세요.',
  itinerary: [
    {
      day: 1,
      morning: { places: [{ poiId: 'm', name: '아침 성지', address: '서울 중구', lat: 37.55, lon: 126.98, visitTime: '09:00–12:00', selectionReason: '성지순례에 맞는 곳', aiReason: '하루를 열기 좋아요' }] },
      afternoon: { places: [] },
      evening: { places: [{ poiId: 'e', name: '저녁 식당', lat: 37.56, lon: 126.99 }] },
    },
  ],
};

const world = (over: Partial<Record<'saved' | 'hours' | 'ai', () => Response>> = {}): Handler => (url) => {
  if (url.includes('/restaurants')) return answer({ data: FOOD });
  if (url.includes('/me/sync-status')) return answer({ data: { protocol: 2 } });
  if (url.includes('/me/saved-places')) return (over.saved ?? (() => answer({ data: SAVED })))();
  if (url.includes('/visit-hours')) return (over.hours ?? (() => answer({ hours: HOURS })))();
  if (url.includes('/recommend/itinerary')) return (over.ai ?? (() => answer(COURSE)))();
  return answer({}, 404);
};

const show = (props: { initialMode?: string; onNavigate?: jest.Mock } = {}) =>
  render(<RoutePlannerNativeScreen apiBase={API} onNavigate={props.onNavigate ?? jest.fn()} initialMode={props.initialMode} />);

let openURL: jest.SpyInstance;
beforeEach(async () => {
  await resetSavedPlacesForTest();
  resetTripsForTest();
  await AsyncStorage.clear();
  openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as never);
  useSessionStore.setState({ isHydrated: true });
});
afterEach(async () => {
  openURL.mockRestore();
  global.fetch = originalFetch;
  await act(async () => {
    await useSessionStore.getState().clearSession();
  });
});

describe('course rules', () => {
  it('opens from the tab and is no longer web-only', () => {
    expect(WEB_ONLY_SCREENS.ROUTE_PLANNER).toBeUndefined();
    expect(TABS.find((tab) => tab.key === 'course')?.screen).toBe('ROUTE_PLANNER');
    expect(TABS.find((tab) => tab.matches('KRIDE_INTRO1'))?.key).toBe('course');
    expect([resolveMode('saved'), resolveMode('ai'), resolveMode('nope'), resolveMode()]).toEqual(['saved', 'ai', 'tour', 'tour']);
  });

  it('joins places by the nearest one left and drops those without a position, like the web', () => {
    expect(tourStops(FOOD).map((stop) => stop.id)).toEqual(['a', 'near', 'far']);
  });

  it('uses the same words for a leg as the web', () => {
    expect(legLabel(0.8)).toBe('다음까지 0.8km · 도보 약 12분');
    expect(legLabel(4.26)).toBe('다음까지 4.3km · 이동 약 64분');
    expect(summarize([])).toEqual({ km: 0, time: '0분' });
  });

  it('writes Kakao Map links that a comma or slash in a name cannot break', () => {
    const cafe = { name: '카페 1,2/3', lat: 37.5, lng: 127.1234567 };
    expect(kakaoDirections(cafe)).toBe(`https://map.kakao.com/link/to/${encodeURIComponent('카페 1 2 3')},37.5,127.123457`);
    expect(kakaoDirections(cafe, { name: '역', lat: 37, lng: 127 })).toBe(
      `https://map.kakao.com/link/from/${encodeURIComponent('역')},37,127/to/${encodeURIComponent('카페 1 2 3')},37.5,127.123457`,
    );
  });

  it('reads an AI course in visiting order and keeps days apart', () => {
    const stops = aiStops({ itinerary: [COURSE.itinerary[0], { day: 2, morning: { places: [{ poiId: 'x', name: '둘째 날' }] } }] });
    expect(stops.map((stop) => [stop.day, stop.name, stop.when])).toEqual([[1, '아침 성지', '오전 09:00–12:00'], [1, '저녁 식당', '저녁'], [2, '둘째 날', '오전']]);
    expect(groupByDay(stops).map((group) => group.stops.length)).toEqual([2, 1]);
    expect(aiStops(null)).toEqual([]);
  });

  it('offers 14 days from today in Korea', () => {
    // 00:30 on 31 December in Korea is still the 30th in UTC.
    const dates = upcomingDates(new Date('2026-12-30T15:30:00Z'));
    expect(dates).toHaveLength(14);
    expect(dates[0]).toEqual({ value: '2026-12-31', label: '오늘 12/31 (목)' });
    expect(dates[1]).toEqual({ value: '2027-01-01', label: '내일 1/1 (금)' });
    expect(dates[13].value).toBe('2027-01-13');
  });

  it('asks for consent only while it can still help', () => {
    const empty = { status: 'empty_candidates', reasonCode: 'no_verified_candidates' };
    expect(emptyProblem(empty, false)?.next).toBe('consent');
    expect(emptyProblem(empty, true)?.next).toBe('basic');
    expect(emptyProblem({ status: 'empty_result', reasonCode: 'catalog_changed' }, true)?.next).toBe('retry');
    expect(emptyProblem({ status: 'ok' }, false)).toBeUndefined();
  });

  it('reads the consent request of an older course server, which sends only a sentence', () => {
    expect(refusalCode('영업시간·휴무일 재확인이 필요한 장소를 사용하려면 동의가 필요해요.')).toBe('consent_required');
    expect(refusalCode('현재 조건은 지원하지 않습니다.')).toBeUndefined();
    expect(refusalCode({ code: 'consent_required' })).toBe('consent_required');
    expect(refusalCode([{ msg: 'field required' }])).toBeUndefined();
    expect(refusalCode(undefined)).toBeUndefined();
  });
});

describe('기본 코스', () => {
  it('saves the course as a trip and opens 여행 중 모드', async () => {
    serve(world());
    const go = jest.fn();
    show({ onNavigate: go });
    fireEvent.press(await screen.findByText('이 코스로 여행 시작하기'));
    await waitFor(() => expect(go).toHaveBeenCalledWith('/TRIP_LIVE'));
    const [trip] = useTripStore.getState().trips;
    expect(trip.source).toBe('route');
    expect(trip.stops).toHaveLength(3);
    expect(trip.stops[0].title).toBe('첫 집');
  });

  it('shows a course without a login and opens directions in Kakao Map', async () => {
    const mock = serve(world());
    show();
    expect(await screen.findByText('3곳')).toBeTruthy();
    expect(screen.getByTestId('kride-tile-map')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('첫 집 카카오맵 길찾기'));
    expect(openURL).toHaveBeenLastCalledWith(`https://map.kakao.com/link/to/${encodeURIComponent('첫 집')},37.55,126.98`);
    fireEvent.press(screen.getByLabelText('첫 집에서 가까운 집까지 카카오맵 길찾기'));
    expect(openURL).toHaveBeenLastCalledWith(expect.stringContaining('/link/from/'));

    fireEvent.press(screen.getByText('제주'));
    await waitFor(() => expect(callsTo(mock, 'restaurants?areaCode=39')).toHaveLength(1));
    // 자연·힐링 shows the same 맛집 as 맛집투어, so going between them or through another mode must not ask again.
    await screen.findByText('3곳');
    fireEvent.press(screen.getByText('맛집투어'));
    await waitFor(() => expect(callsTo(mock, 'restaurants')).toHaveLength(3));
    await screen.findByText('3곳');
    fireEvent.press(screen.getByText('자연·힐링'));
    fireEvent.press(screen.getByText('AI 코스'));
    fireEvent.press(screen.getByText('기본 코스'));
    expect(await screen.findByText('3곳')).toBeTruthy();
    expect(callsTo(mock, 'restaurants')).toHaveLength(3);
  });

  it('shows 성지 for 성지순례, the chosen artist first, and says so when it has to show something else', async () => {
    const HOLY = [{ contentId: 'h', title: '뮤비 촬영지', addr: '서울 중구', mapX: 126.98, mapY: 37.55 }];
    const MINE = [{ contentId: 'm', title: '앨범 촬영지', addr: '서울 중구', mapX: 126.98, mapY: 37.55 }];
    const mock = serve((url) => {
      if (url.includes('/holy/artists')) return answer({ data: [{ artistId: 18, name: '태연(Taeyeon)', poiCount: 31, regionCount: 8 }] });
      if (url.includes('artistId=18')) return answer({ data: url.includes('areaCode=1&') ? MINE : [] });
      if (url.includes('/holy?areaCode=39')) return answer({ data: [] });
      if (url.includes('/holy')) return answer({ data: HOLY });
      if (url.includes('/restaurants')) return answer({ data: FOOD });
      return answer({}, 404);
    });
    show();
    expect(await screen.findByText('뮤비 촬영지')).toBeTruthy();
    expect(callsTo(mock, 'restaurants')).toHaveLength(0);

    fireEvent.press(await screen.findByText('태연(Taeyeon) 31곳'));
    expect(await screen.findByText('앨범 촬영지')).toBeTruthy();

    fireEvent.press(screen.getByText('부산'));
    expect(await screen.findByText('부산에는 태연(Taeyeon) 장소가 아직 없어서, 이 지역의 다른 성지를 보여 드려요.')).toBeTruthy();

    fireEvent.press(screen.getByText('전체'));
    fireEvent.press(screen.getByText('제주'));
    expect(await screen.findByText('제주에는 성지 장소가 아직 없어서, 이 지역 맛집으로 보여 드려요.')).toBeTruthy();
    expect(screen.getByText('3곳')).toBeTruthy();
  });

  it('falls back to 성지 when there is no 맛집, and offers a retry when there is nothing', async () => {
    let empty = true;
    serve((url) => (url.includes('/restaurants') || empty ? answer({ data: [] }) : answer({ data: FOOD })));
    show();
    fireEvent.press(await screen.findByText('다시 시도'));
    expect(await screen.findByText('다시 시도')).toBeTruthy();
    fireEvent.press(screen.getByText('맛집투어'));
    expect(await screen.findByText('다시 시도')).toBeTruthy();
    empty = false;
    fireEvent.press(screen.getByText('다시 시도'));
    expect(await screen.findByText('관광공사 맛집 자료를 받지 못해서, 이 지역의 성지 장소로 보여 드려요.')).toBeTruthy();
  });

  it('leads to the five steps', async () => {
    serve(world());
    const go = jest.fn();
    show({ onNavigate: go });
    await screen.findByText('3곳');
    fireEvent.press(screen.getByText('취향부터 고르기'));
    expect(go).toHaveBeenCalledWith('/KRIDE_INTRO1');
  });
});

describe('저장한 장소', () => {
  it('asks for a login first and comes back to the same way', async () => {
    const mock = serve(world());
    const go = jest.fn();
    show({ initialMode: 'saved', onNavigate: go });
    fireEvent.press(await screen.findByText('로그인하기'));
    expect(go).toHaveBeenCalledWith(`/LOGIN_PAGE?returnTo=${encodeURIComponent('/ROUTE_PLANNER?from=saved')}`);
    expect(mock).not.toHaveBeenCalled();
  });

  it('makes a course from the hearts kept on the phone before any login, and asks for the login only to start the trip', async () => {
    const mock = serve(world());
    startSavedPlaces(API);
    const [A, B] = SAVED;
    await waitFor(() => expect(toggleSavedPlace({ ...A, addr: '서울 용산구' })).toBe('added'));
    toggleSavedPlace({ ...B, addr: '서울 중구' });
    const go = jest.fn();
    show({ initialMode: 'saved', onNavigate: go });
    expect(await screen.findByText('저장한 2곳 코스')).toBeTruthy();
    expect(screen.queryByText('여행 시작하기')).toBeNull();
    fireEvent.press(screen.getByText('로그인하고 여행 시작하기'));
    expect(go).toHaveBeenCalledWith(`/LOGIN_PAGE?returnTo=${encodeURIComponent('/ROUTE_PLANNER?from=saved')}`);
    expect(callsTo(mock, '/travel/me/')).toHaveLength(0);
  });

  it('says so when the account cannot be read, and retries', async () => {
    await logIn();
    let status = 503;
    serve(world({ saved: () => answer({ data: SAVED }, status) }));
    show({ initialMode: 'saved' });
    fireEvent.press(await screen.findByText('다시 시도'));
    await screen.findByText('저장한 장소를 불러오지 못했어요');
    status = 200;
    fireEvent.press(await screen.findByText('다시 시도'));
    expect(await screen.findByText('저장한 3곳 코스')).toBeTruthy();
    status = 503;
    await act(() => refreshSavedPlaces());
    expect(screen.getByText('계정의 목록을 아직 못 읽어서, 이 휴대폰에 있는 목록으로 이었어요.')).toBeTruthy();
    expect(screen.getByText('저장한 3곳 코스')).toBeTruthy();
  });

  it('orders the account places, warns about closed ones and starts a trip in the account', async () => {
    await logIn();
    const mock = serve(world());
    const go = jest.fn();
    show({ initialMode: 'saved', onNavigate: go });
    expect(await screen.findByText('1곳이 이날 쉬거나 도착할 때 문을 닫아요. 날짜나 출발 시각을 바꿔 보세요.')).toBeTruthy();
    expect(callsTo(mock, 'saved-places')[0][1].headers).toMatchObject({ Authorization: 'Bearer tok', 'X-Kride-Travel-Account': '7' });
    // The opening-hours page is public, so the login stays out of it.
    expect(callsTo(mock, 'visit-hours')[0][1].headers.Authorization).toBeUndefined();
    expect(screen.getByText('1. 남산 성지')).toBeTruthy();
    expect(screen.getByText('2. 골목 카페')).toBeTruthy();
    expect(screen.getByText('3. 쉬는 식당')).toBeTruthy();
    expect(screen.getByText('운영시간 10:00~22:00 · 검수 완료')).toBeTruthy();

    fireEvent.press(screen.getByLabelText('11:00 출발'));
    await act(async () => {
      fireEvent.press(screen.getByText('여행 시작하기'));
    });
    // The trip is kept on the phone and is the one 여행 중 모드 opens; tripStore sends it to the account.
    await waitFor(() => expect(go).toHaveBeenCalledWith('/TRIP_LIVE'));
    const { trips, activeId, owner } = useTripStore.getState();
    expect(owner).toBe('7');
    expect(trips).toHaveLength(1);
    expect(trips[0]).toMatchObject({ id: activeId, source: 'saved', travelDate: upcomingDates()[0].value, pendingSync: true });
    // 11:00 + an hour there + 21 minutes for 1.4 km. The place closed that day stays out.
    expect(trips[0].stops.map((stop) => [stop.id, stop.plannedTime, stop.status])).toEqual([['A', '11:00', 'PLANNED'], ['B', '12:21', 'PLANNED']]);
    // Coming back to the app reads the account again. The same places must not bring the button back (a second trip) or ask for the hours again.
    await act(() => refreshSavedPlaces());
    expect(screen.getByText('이 코스로 여행을 시작했어요')).toBeTruthy();
    expect(callsTo(mock, 'visit-hours')).toHaveLength(1);
  });

  it('still orders places when opening hours cannot be read, and guides an empty list', async () => {
    await logIn();
    serve(world({ hours: () => answer({}, 502) }));
    const first = show({ initialMode: 'saved' });
    expect(await screen.findByText('운영시간 자료를 불러오지 못했어요. 순서만 정했어요.')).toBeTruthy();
    first.unmount();
    await act(() => resetSavedPlacesForTest());
    serve(world({ saved: () => answer({ data: [] }) }));
    const go = jest.fn();
    show({ initialMode: 'saved', onNavigate: go });
    fireEvent.press(await screen.findByText('탐색에서 장소 고르기'));
    expect(go).toHaveBeenCalledWith('/TOUR_EXPLORE?category=HOLY');
  });
});

describe('AI 코스', () => {
  it('keeps the chosen conditions through a login', async () => {
    const mock = serve(world());
    const go = jest.fn();
    const first = show({ initialMode: 'ai', onNavigate: go });
    fireEvent.press(screen.getByText('부산'));
    fireEvent.press(screen.getByText('로그인하고 코스 만들기'));
    expect(go).toHaveBeenCalledWith(`/LOGIN_PAGE?returnTo=${encodeURIComponent('/ROUTE_PLANNER?from=ai')}`);
    expect(callsTo(mock, 'itinerary')).toHaveLength(0);
    first.unmount();
    await logIn();
    show({ initialMode: 'ai' });
    expect(screen.getByText('부산에는 확인을 마친 장소가 아직 없어서 꼭 필요해요.')).toBeTruthy();
  });

  it('sends the web request and shows the course with its reasons', async () => {
    await logIn();
    const mock = serve(world());
    show({ initialMode: 'ai' });
    fireEvent.press(screen.getByText('자연·힐링'));
    fireEvent.press(screen.getByText('1박2일'));
    fireEvent.changeText(screen.getByLabelText('최대 방문비'), '50,000');
    fireEvent.press(screen.getByLabelText('AI 코스 만들기 시작'));
    expect(await screen.findByText('걷기 좋은 순서로 골랐어요.')).toBeTruthy();
    expect(bodyOf(callsTo(mock, 'itinerary')[0])).toEqual(
      buildAiRequest({ region: '서울', purpose: '자연·힐링', duration: '1박2일', visitDate: upcomingDates()[0].value, budgetMin: 0, budgetMax: 50000, locale: 'ko', consent: false }),
    );
    expect(screen.getByText('고른 이유 · 성지순례에 맞는 곳')).toBeTruthy();
    expect(screen.getByText('AI 설명 · 하루를 열기 좋아요')).toBeTruthy();
    expect(screen.getByText('방문 전 꼭 확인하세요.')).toBeTruthy();
    fireEvent.press(screen.getByText('조건 바꾸기'));
    expect(screen.getByLabelText('AI 코스 만들기 시작')).toBeTruthy();
  });

  it('does not start without the consent a province needs, nor with a backwards budget', async () => {
    await logIn();
    const mock = serve(world());
    show({ initialMode: 'ai' });
    fireEvent.press(screen.getByText('제주'));
    fireEvent.press(screen.getByLabelText('AI 코스 만들기 시작'));
    expect(callsTo(mock, 'itinerary')).toHaveLength(0);
    fireEvent.press(screen.getByRole('checkbox'));
    fireEvent.changeText(screen.getByLabelText('최소 방문비'), '9000000');
    expect(screen.getByText('최소 방문비가 최대보다 커요.')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('AI 코스 만들기 시작'));
    expect(callsTo(mock, 'itinerary')).toHaveLength(0);
    fireEvent.changeText(screen.getByLabelText('최소 방문비'), '');
    fireEvent.press(screen.getByLabelText('AI 코스 만들기 시작'));
    await screen.findByText('걷기 좋은 순서로 골랐어요.');
    expect(bodyOf(callsTo(mock, 'itinerary')[0])).toMatchObject({ regions: ['제주'], acknowledgeUnverifiedConditions: true });
  });

  it('asks before using unchecked places, then sends the consent the person gave', async () => {
    await logIn();
    const mock = serve(world({
      ai: () => (callsTo(mock, 'itinerary').length > 1 ? answer(COURSE) : answer({ status: 'empty_candidates', reasonCode: 'no_verified_candidates', itinerary: [] })),
    }));
    show({ initialMode: 'ai' });
    fireEvent.press(screen.getByLabelText('AI 코스 만들기 시작'));
    fireEvent.press(await screen.findByText('확인 필요 장소로 코스 받기'));
    expect(await screen.findByText('걷기 좋은 순서로 골랐어요.')).toBeTruthy();
    expect(callsTo(mock, 'itinerary').map((call) => bodyOf(call).acknowledgeUnverifiedConditions)).toEqual([false, true]);
  });

  it('says who can use it on a 403 and leads to the 기본 코스', async () => {
    await logIn();
    serve(world({ ai: () => answer({ detail: 'x' }, 403) }));
    show({ initialMode: 'ai' });
    fireEvent.press(screen.getByLabelText('AI 코스 만들기 시작'));
    expect(await screen.findByText('AI 코스는 지금 시험 계정만 받을 수 있어요')).toBeTruthy();
    fireEvent.press(screen.getByText('기본 코스 보기'));
    expect(await screen.findByText('3곳')).toBeTruthy();
  });
});
