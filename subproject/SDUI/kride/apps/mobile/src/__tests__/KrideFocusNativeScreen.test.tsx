import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import KrideFocusNativeScreen, {
  buildChatRequest, buildNativeItineraryRequest, chatAnswer, extractChatMarkers, extractCoursePlaces, itineraryFailureText, seoulToday,
} from '../screens/KrideFocusNativeScreen';

const mockOnboardingState = {
  duration: 'day',
  selectedArtists: [{ id: 1, name: 'BTS' }],
  selectedRegions: [{ id: 1, name: '서울' }],
  purposes: ['kculture'],
  budget: { min: 30000, max: 200000 },
};

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children, ...props }: any) => {
    const { View } = require('react-native');
    return <View {...props}>{children}</View>;
  },
}));

jest.mock('../components/KrideMap', () => ({
  __esModule: true,
  default: ({ markers, style }: any) => {
    const { Text, View } = require('react-native');
    return <View testID="native-map" style={style}><Text>{`markers:${markers.length}`}</Text></View>;
  },
}));

jest.mock('@kride/core', () => ({
  authFetch: (url: string, init: RequestInit = {}) =>
    global.fetch(url, { ...init, headers: { Authorization: 'Bearer test-token', ...(init.headers as Record<string, string>) } }),
  ITINERARY_LOADING_STAGE_INTERVAL_MS: 4500,
  ITINERARY_LOADING_STAGES: [
    { id: 'preferences', label: '취향 분석', message: '여행 취향을 살펴보고 있어요' },
    { id: 'route', label: '동선 구성', message: '장소와 이동 동선을 맞추고 있어요' },
    { id: 'polish', label: '코스 정리', message: '라이의 추천 코스를 정리하고 있어요' },
  ],
  nextItineraryLoadingStage: (index: number) => (index + 1) % 3,
  useOnboardingStore: (selector: (state: any) => unknown) => selector(mockOnboardingState),
}));

describe('KrideFocusNativeScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          reply: '추천 코스를 준비했어요.',
          pois: [{ id: 1, name: '서울숲', lat: 37.544, lng: 127.037 }],
        },
      }),
    }) as jest.Mock;
  });

  it('keeps map and chat in separate sibling regions inside safe-area and keyboard layout', () => {
    const screen = render(<KrideFocusNativeScreen apiBase="https://example.com" autoGenerate={false} />);

    expect(screen.getByTestId('kride-focus-screen')).toBeTruthy();
    expect(screen.getByTestId('kride-focus-keyboard')).toBeTruthy();
    expect(screen.getByTestId('kride-focus-map-region')).toBeTruthy();
    expect(screen.getByTestId('kride-focus-chat-region')).toBeTruthy();
    expect(screen.getByLabelText('여행봇 메시지')).toBeTruthy();
    expect(screen.getByText('서울 하루 코스 추천')).toBeTruthy();
  });

  it('closes and reopens the chat without removing the map', () => {
    const screen = render(<KrideFocusNativeScreen apiBase="https://example.com" autoGenerate={false} />);

    fireEvent.press(screen.getByLabelText('여행봇 닫기'));
    expect(screen.queryByTestId('kride-focus-chat-region')).toBeNull();
    expect(screen.getByTestId('kride-focus-map-region')).toBeTruthy();

    fireEvent.press(screen.getByLabelText('여행봇 열기'));
    expect(screen.getByTestId('kride-focus-chat-region')).toBeTruthy();
  });

  it('sends a message with the native session and updates the map from the response', async () => {
    const screen = render(<KrideFocusNativeScreen apiBase="https://example.com" autoGenerate={false} />);
    fireEvent.changeText(screen.getByLabelText('여행봇 메시지'), '서울 코스 추천');
    fireEvent.press(screen.getByLabelText('메시지 보내기'));

    await waitFor(() => expect(screen.getByText('추천 코스를 준비했어요.')).toBeTruthy());
    expect(screen.getByText('markers:1')).toBeTruthy();
    expect(global.fetch).toHaveBeenCalledWith(
      'https://example.com/api/kride/chat',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ Authorization: 'Bearer test-token' }),
      }),
    );
  });

  it('normalizes explicit and itinerary place coordinates', () => {
    expect(extractChatMarkers({ pois: [{ name: 'A', latitude: 37.5, longitude: 127 }] })).toHaveLength(1);
    expect(extractChatMarkers({
      itinerary: { days: [{ morning: { places: [{ name: 'B', lat: 37.6, lng: 127.1 }] } }] },
    })).toEqual([expect.objectContaining({ name: 'B', lat: 37.6, lng: 127.1 })]);
  });

  it('shows the branded loading panel while the initial itinerary is generated', async () => {
    let resolveRequest!: (value: unknown) => void;
    (global.fetch as jest.Mock).mockImplementationOnce(() => new Promise((resolve) => {
      resolveRequest = resolve;
    }));

    const screen = render(<KrideFocusNativeScreen apiBase="https://example.com" />);
    expect(await screen.findByTestId('native-itinerary-loading')).toBeTruthy();
    expect(screen.getByLabelText('여행 취향을 살펴보고 있어요')).toBeTruthy();
    expect(screen.queryByTestId('kride-focus-map-region')).toBeNull();

    resolveRequest({
      ok: true,
      json: async () => ({
        itinerary: [],
        mapData: { markers: [{ name: '서울숲', lat: 37.544, lng: 127.037 }] },
      }),
    });

    await waitFor(() => expect(screen.getByTestId('kride-focus-map-region')).toBeTruthy());
    expect(screen.getByText('markers:1')).toBeTruthy();
    expect(global.fetch).toHaveBeenCalledWith(
      'https://example.com/api/kride/recommend/itinerary',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('builds the same course request as the web', () => {
    expect(buildNativeItineraryRequest({
      duration: 'onenight',
      artists: [{ id: 1, name: 'BTS' }],
      regions: [{ name: '서울' }],
      purposes: ['photo'],
      budget: { min: 30000, max: 2000000 },
      visitDate: '2026-12-26',
    })).toEqual({
      duration: '1박2일',
      artists: ['BTS'],
      artistIds: [1],
      regions: ['서울'],
      purposes: ['photo'],
      budget: { min: 30000, max: 2000000 },
      visitDate: '2026-12-26',
      responseLocale: 'ko',
      acknowledgeUnverifiedConditions: false,
    });
    expect(seoulToday(new Date('2026-12-20T16:00:00Z'))).toBe('2026-12-21');
  });

  it('explains a refused course in plain Korean', () => {
    expect(itineraryFailureText(401)).toContain('로그인');
    expect(itineraryFailureText(403)).toContain('시험 계정');
    expect(itineraryFailureText(422, 'unsupported_conditions')).toContain('한 곳');
  });

  it('tells the user to log in when the chat is refused for login', async () => {
    (global.fetch as jest.Mock).mockImplementationOnce(async () => ({ ok: false, status: 401, json: async () => ({}) }));
    const screen = render(<KrideFocusNativeScreen apiBase="https://example.com" autoGenerate={false} />);
    fireEvent.changeText(screen.getByLabelText('여행봇 메시지'), '서울 코스 추천');
    fireEvent.press(screen.getByLabelText('메시지 보내기'));
    await waitFor(() => expect(screen.getByText(/로그인하면 여행봇과 이야기할 수 있어요/)).toBeTruthy());
  });

  // The CPU chat's real course answer (2026-12-21 screenshot): reply holds only the caution line,
  // the stops are in itinerary.days. The app used to print the caution line alone.
  const courseAnswer = {
    intent: 'itinerary',
    reply: '서울 당일치기 일반 장소입니다. 아티스트 연관·영업시간·가격·예약 가능 여부는 검증하지 않았습니다. 방문 전 출처를 확인하세요.',
    status: 'ok',
    itinerary: {
      aiSummary: '고궁과 한옥 골목, 저녁 쇼핑으로 이어지는 하루예요.',
      scopeNotice: '휴무일·영업시간과 1인 장소 방문비 합계를 확인했습니다.',
      days: [{
        day: 1,
        morning: { places: [{ poiId: 'p1', name: '경복궁', lat: 37.5796, lon: 126.977, visitTime: '10:00–12:00', selectionReason: '오전에 문을 여는 곳' }] },
        afternoon: { places: [{ poiId: 'p2', name: '북촌한옥마을', lat: 37.5826, lon: 126.9836, aiReason: '경복궁에서 걸어갈 수 있어요' }] },
        evening: { places: [{ poiId: 'p3', name: '명동', lat: 37.5637, lon: 126.9827 }] },
      }],
      mapData: { markers: [
        { id: 'p1', name: '경복궁', lat: 37.5796, lng: 126.977 },
        { id: 'p2', name: '북촌한옥마을', lat: 37.5826, lng: 126.9836 },
        { id: 'p3', name: '명동', lat: 37.5637, lng: 126.9827 },
      ] },
    },
  };

  it('turns the course answer into numbered stops instead of the caution line alone', () => {
    const places = extractCoursePlaces(courseAnswer.itinerary);
    expect(places.map((p) => p.name)).toEqual(['경복궁', '북촌한옥마을', '명동']);
    expect(places[0]).toEqual(expect.objectContaining({ label: '오전 10:00–12:00', reason: '오전에 문을 여는 곳', lat: 37.5796, lng: 126.977 }));
    expect(places[1].reason).toBe('경복궁에서 걸어갈 수 있어요');
    const answer = chatAnswer(courseAnswer);
    expect(answer.text).toBe('고궁과 한옥 골목, 저녁 쇼핑으로 이어지는 하루예요.');
    expect(answer.notice).toContain('휴무일');
  });

  it('says plainly when the course came back empty', () => {
    const answer = chatAnswer({ intent: 'itinerary', reply: 'notice', itinerary: { days: [], reasonCode: 'budget_no_combination' } });
    expect(answer.text).toContain('코스를 못 찾았어요');
    expect(answer.text).toContain('예산');
    expect(answer.error).toBe(true);
  });

  it('asks the chat within the only scope the server answers (서울 당일치기)', () => {
    const request = buildChatRequest('강남 데이트 코스 짜줘', {
      artists: ['BTS'], artistIds: [1], purposes: ['kculture'], budget: [30000.4, 200000],
    });
    expect(request).toEqual(expect.objectContaining({
      intent: 'itinerary', regions: ['서울'], duration: 1, artists: ['BTS'], artistIds: [1],
      purposes: ['데이트', 'kculture'], budget: [30000, 200000], acknowledgeUnverifiedConditions: false,
    }));
    expect(buildChatRequest('서울 하루 코스 추천', { artists: ['X'], artistIds: [0], purposes: [], budget: [0, 1] }))
      .toEqual(expect.objectContaining({ artists: [], artistIds: [] }));
  });

  it('shows the course stops and the map pins after tapping 서울 하루 코스 추천', async () => {
    (global.fetch as jest.Mock).mockImplementationOnce(async () => ({ ok: true, json: async () => courseAnswer }));
    const screen = render(<KrideFocusNativeScreen apiBase="https://example.com" autoGenerate={false} />);
    fireEvent.press(screen.getByText('서울 하루 코스 추천'));
    await waitFor(() => expect(screen.getByTestId('kride-focus-course')).toBeTruthy());
    expect(screen.getByText('북촌한옥마을')).toBeTruthy();
    expect(screen.getByText('markers:3')).toBeTruthy();
    expect(screen.queryByText(/검증하지 않았습니다/)).toBeNull();
  });

  it('offers a general-places course when the server asks for consent, and resends with it', async () => {
    (global.fetch as jest.Mock)
      .mockImplementationOnce(async () => ({ ok: false, status: 422, json: async () => ({ detail: { code: 'consent_required', message: '선택한 아티스트의 검증된 후보가 없습니다. 일반 코스 전환은 직접 동의해 주세요.' } }) }))
      .mockImplementationOnce(async () => ({ ok: true, json: async () => courseAnswer }));
    const screen = render(<KrideFocusNativeScreen apiBase="https://example.com" autoGenerate={false} />);
    fireEvent.press(screen.getByText('서울 하루 코스 추천'));
    const button = await screen.findByText('일반 장소로 코스 받기');
    fireEvent.press(button);
    await waitFor(() => expect(screen.getByTestId('kride-focus-course')).toBeTruthy());
    const second = JSON.parse((global.fetch as jest.Mock).mock.calls[1][1].body);
    expect(second.acknowledgeUnverifiedConditions).toBe(true);
    fireEvent.press(screen.getByText('여행봇에게 코스 바꿔 달라고 하기'));
    expect(screen.queryByText('일반 장소로 코스 받기')).toBeNull();
    expect(screen.getAllByText('서울 하루 코스 추천')).toHaveLength(1);
  });

  // 2026-12-21 phone test: the server had no place with confirmed hours and prices, answered
  // an empty course (no_verified_candidates), and the app could only say "코스를 못 찾았어요".
  const emptyVerified = { intent: 'itinerary', reply: 'notice', status: 'empty_candidates', itinerary: { days: [], reasonCode: 'no_verified_candidates' } };

  it('offers the public-data-hours places when no confirmed place exists, once', () => {
    const first = chatAnswer(emptyVerified, { text: '서울 하루 코스 추천', consented: false });
    expect(first.consentFor).toBe('서울 하루 코스 추천');
    expect(first.consentLabel).toBe('확인 필요 장소로 코스 받기');
    expect(first.text).toContain('공공데이터 영업시간');
    const afterConsent = chatAnswer(emptyVerified, { text: '서울 하루 코스 추천', consented: true });
    expect(afterConsent.consentFor).toBeUndefined();
    expect(afterConsent.text).toContain('코스를 못 찾았어요');
  });

  it('gets a course with the user\'s consent after an empty verified answer', async () => {
    (global.fetch as jest.Mock)
      .mockImplementationOnce(async () => ({ ok: true, json: async () => emptyVerified }))
      .mockImplementationOnce(async () => ({ ok: true, json: async () => courseAnswer }));
    const screen = render(<KrideFocusNativeScreen apiBase="https://example.com" autoGenerate={false} />);
    fireEvent.press(screen.getByText('서울 하루 코스 추천'));
    fireEvent.press(await screen.findByText('확인 필요 장소로 코스 받기'));
    await waitFor(() => expect(screen.getByTestId('kride-focus-course')).toBeTruthy());
    // Only the chat requests: the course's arrival cards make their own GET calls afterwards.
    const bodies = (global.fetch as jest.Mock).mock.calls
      .filter((call) => String(call[0]).endsWith('/api/kride/chat'))
      .map((call) => JSON.parse(call[1].body));
    expect(bodies[0].acknowledgeUnverifiedConditions).toBe(false);
    expect(bodies[1].acknowledgeUnverifiedConditions).toBe(true);
    expect(screen.getByText('3개 장소')).toBeTruthy();
  });

  const firstCourse = (answers: any[]) => {
    const mock = global.fetch as jest.Mock;
    answers.forEach((answer) => mock.mockImplementationOnce(async () => answer));
    const onNavigate = jest.fn();
    const screen = render(<KrideFocusNativeScreen apiBase="https://example.com" onNavigate={onNavigate} />);
    return { screen, onNavigate, bodies: () => mock.mock.calls.filter(([url]) => String(url).includes('/recommend/itinerary')).map(([, init]) => JSON.parse(init.body)) };
  };
  const COURSE_OK = {
    ok: true,
    json: async () => ({ status: 'ok', itinerary: [{ day: 1, morning: { places: [{ name: '경복궁', lat: 37.57, lon: 126.97 }] } }], mapData: { markers: [{ name: '경복궁', lat: 37.57, lng: 126.97 }] } }),
  };

  it.each([
    ['an empty course', { ok: true, json: async () => ({ itinerary: [], mapData: { markers: [] }, status: 'empty_candidates', reasonCode: 'no_verified_candidates' }) }],
    ['the plain sentence of an older server', { ok: false, status: 422, json: async () => ({ detail: '재확인이 필요한 장소를 사용하려면 동의가 필요해요.' }) }],
  ])('asks for the consent with a button after %s, and makes the course with it', async (_name, refused) => {
    const { screen, bodies } = firstCourse([refused, COURSE_OK]);
    await waitFor(() => expect(screen.getByText('확인된 장소 부족')).toBeTruthy());
    expect(screen.queryByText('추천 동선 준비 중')).toBeNull();
    fireEvent.press(screen.getByText('확인 필요 장소로 코스 받기'));
    await waitFor(() => expect(screen.getByText('1개 장소')).toBeTruthy());
    expect(bodies().map((body) => body.acknowledgeUnverifiedConditions)).toEqual([false, true]);
    expect(screen.queryByText('확인 필요 장소로 코스 받기')).toBeNull();
  });

  // 2026-12-31 phone test: the course was on the map while the bot still said there were too few places,
  // the lines about the places were thrown away, and the arrival cards were cut in half.
  it('shows a finished course by itself: every place with a line about it, and no old question', async () => {
    const refused = { ok: false, status: 422, json: async () => ({ detail: { code: 'consent_required' } }) };
    const { itinerary } = courseAnswer;
    const made = { ok: true, json: async () => ({ status: 'ok', itinerary: itinerary.days, mapData: itinerary.mapData, aiSummary: itinerary.aiSummary, scopeNotice: itinerary.scopeNotice }) };
    const { screen, onNavigate } = firstCourse([refused, made]);
    fireEvent.press(await screen.findByText('확인 필요 장소로 코스 받기'));
    expect(await screen.findByText('3곳을 순서대로 가요')).toBeTruthy();
    expect(screen.getByText('오늘의 코스')).toBeTruthy();
    expect(screen.getByText('고궁과 한옥 골목, 저녁 쇼핑으로 이어지는 하루예요.')).toBeTruthy();
    expect(screen.getByText('경복궁에서 걸어갈 수 있어요')).toBeTruthy();
    expect(screen.getByText('영업시간은 가기 전에 한 번 더 확인해 주세요.')).toBeTruthy();
    expect(screen.getAllByText('길찾기')).toHaveLength(3);
    expect(screen.queryByTestId('kride-focus-chat-region')).toBeNull();

    fireEvent.press(screen.getByText('여행봇에게 코스 바꿔 달라고 하기'));
    expect(screen.getByLabelText('여행봇 메시지')).toBeTruthy();
    expect(screen.queryByText(/조건을 확인한 장소가 부족해요/)).toBeNull();
    fireEvent.press(screen.getByText('코스 보기'));
    expect(screen.getByTestId('kride-focus-course')).toBeTruthy();
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it('describes a place in a few words, from the AI or else from its record', () => {
    const place = (extra: object) => extractCoursePlaces({ days: [{ morning: { places: [{ name: '가', lat: 37.5, lon: 127, ...extra }] } }] })[0];
    const selectionReason = '선택한 테마(맛집)에 맞는 곳 · 「드라마A」 촬영지 · 식당 · 오전에 문을 여는 곳(공공데이터 영업시간 기준)';
    expect(place({ selectionReason, aiReason: '드라마A에 나온 식당이에요' })).toMatchObject({ description: '드라마A에 나온 식당이에요', byAi: true });
    expect(place({ selectionReason })).toMatchObject({ description: '선택한 테마(맛집)에 맞는 곳 · 「드라마A」 촬영지', byAi: false });
    expect(place({ selectionReason: '오전에 문을 여는 곳' }).description).toBe('오전에 문을 여는 곳');
    expect(place({ address: '서울 중구', visitStatus: 'unverified' })).toMatchObject({ description: '서울 중구', unverified: true });
  });

  it('gives the chat a consent button too when an older server sends only a sentence', async () => {
    const refused = { ok: false, status: 422, json: async () => ({ detail: '재확인이 필요한 장소를 사용하려면 동의가 필요해요.' }) };
    const mock = global.fetch as jest.Mock;
    const screen = render(<KrideFocusNativeScreen apiBase="https://example.com" autoGenerate={false} />);
    mock.mockImplementationOnce(async () => refused);
    fireEvent.press(screen.getByText('서울 하루 코스 추천'));
    fireEvent.press(await screen.findByText('확인 필요 장소로 코스 받기'));
    await waitFor(() => expect(mock.mock.calls.filter(([url]) => String(url).endsWith('/api/kride/chat'))).toHaveLength(2));
    expect(JSON.parse(mock.mock.calls[1][1].body).acknowledgeUnverifiedConditions).toBe(true);
  });

  it('leads to the conditions when no course can be found, and does not ask for the consent twice', async () => {
    const empty = { ok: true, json: async () => ({ itinerary: [], status: 'empty_candidates' }) };
    const { screen, onNavigate } = firstCourse([empty]);
    fireEvent.press(await screen.findByText('조건 다시 고르기'));
    expect(onNavigate).toHaveBeenCalledWith('/ROUTE_PLANNER?from=ai');
    expect(screen.queryByText('확인 필요 장소로 코스 받기')).toBeNull();
  });
});
