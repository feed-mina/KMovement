import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useSessionStore } from '@kride/core';
import { chatParts } from '../components/ChatText';
import { LOGIN_REQUIRED_SCREENS, WEB_ONLY_SCREENS, isTripListScreen } from '../screenPolicy';
import BenefitsNativeScreen from '../screens/BenefitsNativeScreen';
import HomeNativeScreen from '../screens/HomeNativeScreen';
import { resetTripsForTest, startTrip } from '../travel/tripStore';

/** 2026-12-28, from the phone: trip pages without a trip, 혜택함 in the app, and the AI chat's stray ** signs. */

const API = 'https://api.example';
const answer = (body: unknown, status = 200) =>
  ({ ok: status < 300, status, headers: { get: () => null }, json: async () => body }) as unknown as Response;
const originalFetch = global.fetch;
const serve = (handler: (url: string, init?: RequestInit) => Response) => {
  const mock = jest.fn(async (url: string, init?: RequestInit) => handler(String(url), init));
  global.fetch = mock as unknown as typeof fetch;
  return mock;
};
const logIn = () => act(() => useSessionStore.getState().setSession({ accessToken: 'tok', userSqno: 7 }));

beforeEach(async () => {
  resetTripsForTest();
  await AsyncStorage.clear();
  await useSessionStore.getState().clearSession();
});
afterEach(async () => {
  global.fetch = originalFetch;
  await act(() => useSessionStore.getState().clearSession());
});

describe('trip pages without a saved trip', () => {
  const home = () => {
    const go = jest.fn();
    render(<HomeNativeScreen apiBase={API} onNavigate={go} />);
    return go;
  };

  it('are closed, and say to save a trip first', async () => {
    serve(() => answer({ data: { totalCount: 1 } }));
    const go = home();
    fireEvent.press(await screen.findByLabelText('여행 중 모드, 저장한 여행이 없어요'));
    expect(go).not.toHaveBeenCalled();
    expect(screen.getByText('먼저 여행을 저장해 주세요')).toBeTruthy();
    expect(screen.getByText(/여행 중 모드를 쓸 수 있어요/)).toBeTruthy();
    fireEvent.press(screen.getByText('닫기'));
    expect(screen.queryByTestId('trip-needed')).toBeNull();

    fireEvent.press(screen.getByLabelText('내 여행 목록, 저장한 여행이 없어요'));
    fireEvent.press(screen.getByText('로그인하고 내 여행 불러오기'));
    fireEvent.press(screen.getByLabelText('내 여행 목록, 저장한 여행이 없어요'));
    fireEvent.press(screen.getByText('코스 만들러 가기'));
    // The travel bot is where a course is made, so it stays open.
    fireEvent.press(screen.getByLabelText('여행봇 열기'));
    expect(go.mock.calls.map(([path]) => path)).toEqual(['/LOGIN_PAGE?returnTo=%2FTRIP_LOG', '/ROUTE_PLANNER', '/KRIDE_FOCUS']);
  });

  it('open once a trip is saved', async () => {
    serve(() => answer({ data: { totalCount: 1 } }));
    const go = home();
    await screen.findByLabelText('여행 중 모드, 저장한 여행이 없어요');
    await act(async () => {
      await startTrip({ title: '서울', travelDate: '2026-12-28', source: 'route', places: [{ id: 'a', title: '첫 집', lat: 37.5, lng: 127 }] });
    });
    fireEvent.press(await screen.findByLabelText('여행 중 모드 열기'));
    fireEvent.press(screen.getByLabelText('내 여행 목록 열기'));
    expect(go.mock.calls.map(([path]) => path)).toEqual(['/TRIP_LIVE', '/TRIP_LOG']);
  });

  it('stay open when the account cannot be read, so nobody is told their trips are gone', async () => {
    serve((url) => (url.includes('/travel/me/') ? answer(null, 500) : answer({ data: { totalCount: 1 } })));
    await logIn();
    const go = home();
    await screen.findByText('1팀');
    fireEvent.press(await screen.findByLabelText('여행 중 모드 열기'));
    expect(go).toHaveBeenCalledWith('/TRIP_LIVE');
  });

  it('has one 내 여행 목록 for both of its ids', () => {
    expect(isTripListScreen('KRIDE_MY_LIST') && isTripListScreen('TRIP_LOG')).toBe(true);
    expect(LOGIN_REQUIRED_SCREENS.KRIDE_MY_LIST).toBeUndefined();
  });
});

describe('BenefitsNativeScreen', () => {
  const benefit = (id: number, over = {}) => ({
    id, kind: 'COUPON', title: `쿠폰 ${id}`, partnerName: '명동 가게', benefit: '10% 할인', howToUse: '계산할 때 보여 주세요.',
    startsAt: '2020-01-01', endsAt: '2099-12-31', remainingQty: 5, ...over,
  });
  const world = (promotions: unknown[]) => {
    const claims: any[] = [];
    const mock = serve((url, init) => {
      const post = init?.method === 'POST';
      if (post && url.endsWith('/claim')) {
        const promotionId = Number(/promotions\/(\d+)/.exec(url)?.[1]);
        if (promotionId === 9) return answer({ message: '이미 받은 혜택이에요.' }, 409);
        claims.push({ claimId: 1, promotionId, status: promotionId === 3 ? 'REQUESTED' : 'ISSUED' });
        return answer({ data: claims[claims.length - 1] });
      }
      if (post && url.endsWith('/use')) {
        claims[0] = { ...claims[0], status: 'USED' };
        return answer({ data: claims[0] });
      }
      return answer({ data: url.endsWith('/promotion-claims') ? [...claims] : promotions });
    });
    return mock;
  };
  const show = () => {
    const go = jest.fn();
    render(<BenefitsNativeScreen apiBase={API} onNavigate={go} />);
    return go;
  };

  it('is an app screen now', () => expect(WEB_ONLY_SCREENS.BENEFITS).toBeUndefined());

  it('shows open benefits to a guest and leads to the login, without asking for an account', async () => {
    const mock = world([benefit(1), benefit(2, { startsAt: '2099-01-01' })]);
    const go = show();
    expect(await screen.findByText('쿠폰 1')).toBeTruthy();
    expect(screen.queryByText('쿠폰 2')).toBeNull();
    fireEvent.press(screen.getByText('로그인하고 받기'));
    expect(go).toHaveBeenCalledWith('/LOGIN_PAGE?returnTo=%2FBENEFITS');
    expect(mock.mock.calls.some(([url]) => String(url).includes('/me/'))).toBe(false);
  });

  it('takes a coupon, and marks it used only after a second press', async () => {
    const mock = world([benefit(1), benefit(3, { kind: 'SAMPLE', title: '샘플 3' })]);
    await logIn();
    show();
    fireEvent.press(await screen.findByText('쿠폰 받기'));
    expect(await screen.findByText('쿠폰을 받았어요. 매장에서 이 화면을 보여 주세요.')).toBeTruthy();
    const claim = mock.mock.calls.find(([, init]) => init?.method === 'POST')!;
    expect(claim[0]).toBe(`${API}/api/v1/travel/promotions/1/claim`);
    expect(new Headers(claim[1]!.headers).get('X-Kride-Travel-Account')).toBe('7');

    fireEvent.press(await screen.findByText('매장에서 사용했어요'));
    expect(mock.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1);
    fireEvent.press(screen.getByText('네, 사용했어요'));
    expect(await screen.findByText('사용 완료로 바꿨어요.')).toBeTruthy();
    await waitFor(() => expect(screen.queryByText('쿠폰 1')).toBeNull());
    fireEvent.press(screen.getAllByText('사용 완료')[0]);
    expect(screen.getByText('쿠폰 1')).toBeTruthy();

    fireEvent.press(screen.getByText('샘플 신청'));
    fireEvent.press(screen.getByLabelText('샘플 3 샘플 신청'));
    expect(await screen.findByText('신청 확인 중')).toBeTruthy();
  });

  it('passes on why the server refused, and closes what has run out', async () => {
    world([benefit(9), benefit(4, { remainingQty: 0 })]);
    await logIn();
    show();
    fireEvent.press(await screen.findByLabelText('쿠폰 9 쿠폰 받기'));
    expect(await screen.findByText('이미 받은 혜택이에요.')).toBeTruthy();
    expect(screen.getByLabelText('쿠폰 4 마감').props.accessibilityState.disabled).toBe(true);
  });

  it('tells an empty list from one that could not be read', async () => {
    serve(() => answer({ data: [] }));
    show();
    expect(await screen.findByText('아직 진행 중인 혜택이 없어요')).toBeTruthy();
    screen.unmount();
    serve(() => answer(null, 500));
    show();
    expect(await screen.findByText('혜택 목록을 불러오지 못했어요')).toBeTruthy();
    world([benefit(1)]);
    fireEvent.press(screen.getByText('다시 시도'));
    expect(await screen.findByText('쿠폰 1')).toBeTruthy();
  });
});

describe('AI chat answers', () => {
  const plain = (text: string) => chatParts(text).map((part) => part.text).join('');

  it('turns the marks into bold words and dots', () => {
    expect(chatParts('저는 **김밥**을 추천해요.')).toEqual([
      { text: '저는 ', bold: false }, { text: '김밥', bold: true }, { text: '을 추천해요.', bold: false },
    ]);
    expect(plain('## 추천\n* **남산**: 야경\n- 명동')).toBe('추천\n• 남산: 야경\n• 명동');
  });

  it('never shows a half-arrived mark, and leaves ordinary signs alone', () => {
    expect(plain('저는 **김')).toBe('저는 김');
    expect(plain('3 * 4 = 12, #1 노래, 9-10시')).toBe('3 * 4 = 12, #1 노래, 9-10시');
  });
});
