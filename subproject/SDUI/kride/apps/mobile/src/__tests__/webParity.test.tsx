import React from 'react';
import { Text } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useSessionStore } from '@kride/core';
import { LightSurfaceContext, lightenClassName, useToned } from '../tone';
import {
  LOGIN_REQUIRED_SCREENS,
  TABS,
  WEB_ONLY_SCREENS,
  hasDrawableNode,
  introStep,
  isTravelBotScreen,
  needsWebLogin,
  screenFromPath,
  showsTabBar,
  webScreenUrl,
} from '../screenPolicy';
import { EmptyScreenNotice, LoginRequiredScreen, WebOnlyScreen, withTopic } from '../screens/NoticeScreens';
import LoginNativeScreen, { kakaoAuthorizeUrl, safeReturnTo } from '../screens/LoginNativeScreen';
import KpopExploreNativeScreen from '../screens/KpopExploreNativeScreen';
import { koreanLabel } from '../formLeaves';

const API = 'https://api.example';

const jsonResponse = (status: number, body: unknown) =>
  ({ ok: status >= 200 && status < 300, status, json: async () => body }) as unknown as Response;

describe('screen policy (2026-12-14 app/web diff guide)', () => {
  it('keeps the AI find page out of the login-only list for now', () => {
    expect(Object.keys(LOGIN_REQUIRED_SCREENS)).toEqual(['KRIDE_MY_LIST', 'MY_PAGE', 'KPOP_SAVED_ITEMS']);
    expect(LOGIN_REQUIRED_SCREENS.KPOP_AI_FIND).toBeUndefined();
  });

  it('lists the web-only screens and builds their web address', () => {
    expect(Object.keys(WEB_ONLY_SCREENS)).toEqual([
      'TOUR_EXPLORE',
      'ROUTE_PLANNER',
      'TRIP_LIVE',
      'TRIP_LOG',
      'BENEFITS',
      'BLOCK_BOOK',
      'BLOCK_PHOTO',
      'AI_ENGLISH_CHAT_PAGE',
      'AI_JAPANESE_CHAT_PAGE',
      'AI_KOREAN_CHAT_PAGE',
    ]);
    expect(needsWebLogin('AI_ENGLISH_CHAT_PAGE')).toBe(true);
    expect(needsWebLogin('BLOCK_BOOK')).toBe(false);
    expect(webScreenUrl('TRIP_LOG', 'https://api.example/')).toBe('https://api.example/view/TRIP_LOG');
    expect(webScreenUrl('TRIP_LOG', 'not a url')).toBe('');
  });

  it('has the web tab order and hides the bar on onboarding steps only', () => {
    expect(TABS.map((t) => t.label)).toEqual(['홈', '탐색', '코스 만들기', 'K-POP', '마이']);
    expect(showsTabBar('KRIDE_INTRO3')).toBe(false);
    expect(showsTabBar('MAIN_PAGE')).toBe(true);
    expect(showsTabBar('LOGIN_PAGE')).toBe(true);
    expect(introStep('KRIDE_INTRO4')).toBe(4);
    expect(introStep('MAIN_PAGE')).toBe(0);
    expect(screenFromPath('/KPOP_EVENTS?artistId=1')).toBe('KPOP_EVENTS');
    expect(screenFromPath('/')).toBe('MAIN_PAGE');
  });
});

describe('screens that used to come out blank (2026-12-27 screen guide)', () => {
  const known = { INPUT: () => null };

  it('opens the travel bot of the course screen for the web chat id, and never calls it web-only', () => {
    expect(isTravelBotScreen('KRIDE_CHAT')).toBe(true);
    expect(isTravelBotScreen('KRIDE_FOCUS')).toBe(true);
    expect(isTravelBotScreen('AI_ENGLISH_CHAT_PAGE')).toBe(false);
    expect(WEB_ONLY_SCREENS.KRIDE_CHAT).toBeUndefined();
    expect(TABS.find((t) => t.matches('KRIDE_CHAT'))?.key).toBe('course');
  });

  it('sees when a screen has nothing the app can draw', () => {
    expect(hasDrawableNode([], known)).toBe(false);
    expect(hasDrawableNode(undefined, known)).toBe(false);
    // AI_INTERVIEW_PAGE for a signed-in user: a group holding a data source and a part the app lacks.
    expect(
      hasDrawableNode(
        [{ component_type: 'GROUP', children: [{ component_type: 'DATA_SOURCE' }, { component_type: 'AI_INTERVIEW' }] }],
        known,
      ),
    ).toBe(false);
    expect(hasDrawableNode([{ componentType: 'TEXT', isVisible: 'false' }], known)).toBe(false);
  });

  it('leaves screens with any drawable part alone', () => {
    expect(hasDrawableNode([{ componentType: 'GROUP', children: [{ componentType: 'text' }] }], known)).toBe(true);
    expect(hasDrawableNode([{ component_type: 'AI_INTERVIEW' }, { component_type: 'INPUT' }], known)).toBe(true);
  });

  it('says so instead of leaving the page blank, with a way home', () => {
    const onHome = jest.fn();
    render(<EmptyScreenNotice onHome={onHome} />);
    expect(screen.getByText('아직 볼 수 없는 화면이에요')).toBeTruthy();
    fireEvent.press(screen.getByText('홈으로'));
    expect(onHome).toHaveBeenCalled();
  });

  it('tells about the web login before opening the browser', () => {
    render(<WebOnlyScreen title="AI 영어 채팅" webUrl="https://web.example/view/AI_ENGLISH_CHAT_PAGE" webLogin onHome={jest.fn()} />);
    expect(screen.getByText('AI 영어 채팅은 앱에서 준비 중이에요')).toBeTruthy();
    expect(screen.getByText('지금은 웹에서 로그인한 뒤에 쓸 수 있어요.')).toBeTruthy();
  });
});

describe('light repaint of the onboarding steps', () => {
  it('swaps dark-design utilities for light ones and leaves the rest alone', () => {
    expect(lightenClassName('text-white text-2xl font-bold mb-2')).toBe('text-gray-900 text-2xl font-bold mb-2');
    expect(lightenClassName('min-h-screen bg-black flex flex-col px-6')).toBe('bg-white flex flex-col px-6');
    expect(lightenClassName('text-gray-400 text-sm')).toBe('text-gray-500 text-sm');
  });

  it('applies only inside a light screen', () => {
    const Probe = () => <Text>{useToned('text-white')}</Text>;
    const dark = render(<Probe />);
    expect(dark.getByText('text-white')).toBeTruthy();
    dark.unmount();
    const light = render(
      <LightSurfaceContext.Provider value>
        <Probe />
      </LightSurfaceContext.Provider>,
    );
    expect(light.getByText('text-gray-900')).toBeTruthy();
  });
});

describe('Korean labels', () => {
  it('translates the old English seed words', () => {
    expect(koreanLabel('Password')).toBe('비밀번호');
    expect(koreanLabel('Login with Kakao')).toBe('카카오로 시작하기');
    expect(koreanLabel('이메일')).toBe('이메일');
    expect(withTopic('내 여행 목록')).toBe('내 여행 목록은');
    expect(withTopic('내 정보')).toBe('내 정보는');
  });
});

describe('notice screens', () => {
  it('asks for login on a login-only page and offers home', () => {
    const onLogin = jest.fn();
    const onHome = jest.fn();
    render(<LoginRequiredScreen title="내 정보" apiBase="https://api.example" onLogin={onLogin} onHome={onHome} />);
    expect(screen.getByText('로그인이 필요해요')).toBeTruthy();
    fireEvent.press(screen.getByText('이메일로 로그인하기'));
    fireEvent.press(screen.getByText('홈으로'));
    expect(onLogin).toHaveBeenCalled();
    expect(onHome).toHaveBeenCalled();
  });

  it('explains a web-only page and offers the web version', () => {
    render(<WebOnlyScreen title="혜택함" webUrl="https://web.example/view/BENEFITS" onHome={jest.fn()} />);
    expect(screen.getByText('혜택함은 앱에서 준비 중이에요')).toBeTruthy();
    expect(screen.getByText('웹에서 열기')).toBeTruthy();
  });
});

describe('LoginNativeScreen', () => {
  const originalFetch = global.fetch;
  afterEach(async () => {
    global.fetch = originalFetch;
    await act(async () => {
      await useSessionStore.getState().clearSession();
    });
  });

  it('only returns to in-app screens', () => {
    expect(safeReturnTo('/MY_PAGE')).toBe('/MY_PAGE');
    expect(safeReturnTo('https://evil.example')).toBe('/MAIN_PAGE');
    expect(safeReturnTo('/LOGIN_PAGE')).toBe('/MAIN_PAGE');
    expect(safeReturnTo(undefined)).toBe('/MAIN_PAGE');
  });

  it('always signs in to Kakao through the server authorize endpoint, not the stale metadata URL', () => {
    expect(kakaoAuthorizeUrl(API, 'https://kauth.kakao.com/oauth/authorize?client_id=x')).toBe(
      'https://api.example/api/kakao/authorize?state=app',
    );
    expect(kakaoAuthorizeUrl(API)).toBe('https://api.example/api/kakao/authorize?state=app');
  });

  it('puts Kakao first and folds the email form, like the web', () => {
    render(<LoginNativeScreen apiBase={API} onNavigate={jest.fn()} />);
    expect(screen.getByText('3초 만에 시작하기')).toBeTruthy();
    expect(screen.getByText('카카오로 시작하기')).toBeTruthy();
    expect(screen.queryByTestId('email-login-form')).toBeNull();
    fireEvent.press(screen.getByText('이메일로 로그인'));
    expect(screen.getByTestId('email-login-form')).toBeTruthy();
  });

  it('logs in with the full email address and returns to the asked screen', async () => {
    const fetchMock = jest.fn(async () => jsonResponse(200, { accessToken: 'tok', role: 'ROLE_USER' }));
    global.fetch = fetchMock as unknown as typeof fetch;
    const onNavigate = jest.fn();
    render(<LoginNativeScreen apiBase={API} returnTo="/MY_PAGE" onNavigate={onNavigate} />);
    fireEvent.press(screen.getByText('이메일로 로그인'));
    fireEvent.changeText(screen.getByLabelText('이메일'), ' fan@naver.com ');
    fireEvent.changeText(screen.getByLabelText('비밀번호'), 'pw1234');
    await act(async () => {
      fireEvent.press(screen.getByText('로그인'));
    });
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.example/api/auth/login',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ 'X-Platform': 'app' }),
        body: JSON.stringify({ user_email: 'fan@naver.com', user_pw: 'pw1234' }),
      }),
    );
    await waitFor(() => expect(onNavigate).toHaveBeenCalledWith('/MY_PAGE', true));
    expect(useSessionStore.getState().isLoggedIn).toBe(true);
  });

  it('says what to fix on a wrong password', async () => {
    global.fetch = jest.fn(async () => jsonResponse(401, {})) as unknown as typeof fetch;
    render(<LoginNativeScreen apiBase={API} onNavigate={jest.fn()} />);
    fireEvent.press(screen.getByText('이메일로 로그인'));
    fireEvent.changeText(screen.getByLabelText('이메일'), 'fan@naver.com');
    fireEvent.changeText(screen.getByLabelText('비밀번호'), 'wrong');
    await act(async () => {
      fireEvent.press(screen.getByText('로그인'));
    });
    expect(await screen.findByText('이메일 또는 비밀번호를 다시 확인해 주세요.')).toBeTruthy();
  });
});

describe('KpopExploreNativeScreen', () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('shows the tabs, the search box and the artist list from the catalog API', async () => {
    const fetchMock = jest.fn(async () =>
      jsonResponse(200, { data: { items: [{ id: 1, nameKo: '방탄소년단' }, { id: 2, nameEn: 'aespa' }], totalCount: 10 } }),
    );
    global.fetch = fetchMock as unknown as typeof fetch;
    const onNavigate = jest.fn();
    render(<KpopExploreNativeScreen apiBase={API} onNavigate={onNavigate} />);
    expect(screen.getByText('좋아하는 아티스트를 만나보세요')).toBeTruthy();
    expect(await screen.findByText('10명의 아티스트')).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith('https://api.example/api/v1/kpop/artists?q=&page=1&pageSize=8');
    expect(screen.getByText('더 보기 · 8명 남음')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('aespa 상세 보기'));
    expect(onNavigate).toHaveBeenCalledWith('/KPOP_ARTIST_DETAIL?artistId=2');
    fireEvent.press(screen.getByText('이벤트'));
    expect(onNavigate).toHaveBeenCalledWith('/KPOP_EVENTS');
  });

  it('offers a retry when the catalog cannot be read', async () => {
    global.fetch = jest.fn(async () => jsonResponse(500, {})) as unknown as typeof fetch;
    render(<KpopExploreNativeScreen apiBase={API} onNavigate={jest.fn()} />);
    expect(await screen.findByText('다시 시도')).toBeTruthy();
  });
});
