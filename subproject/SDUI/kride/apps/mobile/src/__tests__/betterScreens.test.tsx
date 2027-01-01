import React from 'react';
import { Linking } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useOnboardingStore, useSessionStore } from '@kride/core';
import { DualRangeSliderLeaf } from '../composites';
import { ProductSearchLeaf } from '../kpopProductLeaves';
import { translateClassName } from '../primitives';
import { kpopTabOf } from '../screenPolicy';
import { findArea, resolveArea, resolveHomeSearch } from '../travelAreas';
import HomeNativeScreen from '../screens/HomeNativeScreen';
import KpopEventsNativeScreen, { periodRange } from '../screens/KpopEventsNativeScreen';
import KpopExploreNativeScreen from '../screens/KpopExploreNativeScreen';
import TourExploreNativeScreen, { mapLink, placesUrl, resolveCategory, secureImage } from '../screens/TourExploreNativeScreen';

/** 0.3.11 (2026-12-28): home, 탐색, K-POP and budget screens brought up to the web's. */

const API = 'https://api.example';
jest.setTimeout(30000);

const answer = (data: unknown, { status = 200, headers = {} as Record<string, string> } = {}) =>
  ({
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name: string) => headers[name] ?? null },
    json: async () => ({ data }),
  }) as unknown as Response;

const originalFetch = global.fetch;
const serve = (handler: (url: string, init?: RequestInit) => Response) => {
  const mock = jest.fn(async (url: string, init?: RequestInit) => handler(String(url), init));
  global.fetch = mock as unknown as typeof fetch;
  return mock;
};
const urls = (mock: jest.Mock) => mock.mock.calls.map((call) => String(call[0]));

afterEach(async () => {
  global.fetch = originalFetch;
  await act(async () => {
    await useSessionStore.getState().clearSession();
  });
});

describe('home search', () => {
  it('sends provinces to 탐색 and everything else to the artist search, like the web', () => {
    expect(resolveHomeSearch('')).toBe('/TOUR_EXPLORE');
    expect(resolveHomeSearch(' 부산 ')).toBe('/TOUR_EXPLORE?area=6');
    expect(resolveHomeSearch('제주특별자치도')).toBe('/TOUR_EXPLORE?area=39');
    expect(resolveHomeSearch('전라남도')).toBe('/TOUR_EXPLORE?area=38');
    expect(resolveHomeSearch('Red Velvet')).toBe('/KPOP_EXPLORE?q=Red%20Velvet');
    expect(findArea('도')).toBeUndefined();
    expect(resolveArea('999')).toBe('1');
  });
});

describe('HomeNativeScreen', () => {
  it('shows real counts, searches, and keeps every page the old home led to', async () => {
    serve((url) => answer({ totalCount: url.includes('artists') ? 1234 : 56 }));
    const go = jest.fn();
    render(<HomeNativeScreen apiBase={API} onNavigate={go} />);
    expect(await screen.findByText('1,234팀')).toBeTruthy();
    expect(await screen.findByText('다가오는 56건')).toBeTruthy();
    fireEvent.changeText(screen.getByLabelText('어디로 떠날까요? 지역이나 아티스트 이름'), 'IVE');
    fireEvent.press(screen.getByLabelText('검색'));
    fireEvent.press(screen.getByText('조건만 고르고 코스 받기'));
    fireEvent.press(screen.getByLabelText('커뮤니티 열기'));
    fireEvent.press(screen.getByLabelText('AI 언어 채팅 열기'));
    expect(go.mock.calls.map((call) => call[0])).toEqual(['/KPOP_EXPLORE?q=IVE', '/ROUTE_PLANNER', '/COMMUNITY_LIST', '/AI_ENGLISH_CHAT_PAGE']);
  });

  it('leaves the plain note in place when a count cannot be read', async () => {
    const mock = serve(() => answer(null, { status: 500 }));
    render(<HomeNativeScreen apiBase={API} onNavigate={jest.fn()} />);
    // 공연 티켓 한 번, 타일의 수 두 번
    await waitFor(() => expect(mock).toHaveBeenCalledTimes(3));
    expect(screen.getByText('공식 채널 모음')).toBeTruthy();
  });
});

describe('KpopEventsNativeScreen', () => {
  const headers = { 'X-Event-Feed-Policy': 'fan-events-v1' };
  const feed = (ids: number[], totalCount = ids.length) => ({
    items: ids.map((id) => ({ id, artistNameKo: 'BTS', titleKo: `일정 ${id}`, date: '2027-01-02', region: '서울', venue: '고척돔' })),
    totalCount,
    artists: [{ id: 7, name: 'BTS' }],
    counts: { all: totalCount, domestic: 1 },
  });

  it('works out the period by the Korean calendar', () => {
    // 2027-01-31 00:30 in Korea is still the 30th in UTC.
    const now = new Date('2027-01-30T15:30:00Z');
    expect(periodRange('year', now)).toEqual({ from: '2027-01-31', to: '2028-01-31' });
    expect(periodRange('month', now)).toEqual({ from: '2027-01-31', to: '2027-01-31' });
    expect(periodRange('next', now)).toEqual({ from: '2027-02-01', to: '2027-02-28' });
    expect(periodRange('quarter', now)).toEqual({ from: '2027-01-31', to: '2027-04-30' });
  });

  it('lists events, filters by place and artist, and loads the next page', async () => {
    const mock = serve((url) => answer(feed(url.includes('page=2') ? [2] : [1], 2), { headers }));
    const go = jest.fn();
    render(<KpopEventsNativeScreen apiBase={API} onNavigate={go} />);
    expect(await screen.findByText('다가오는 팬 일정 2건')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('일정 1 상세 보기'));
    expect(go).toHaveBeenCalledWith('/KPOP_EVENT_DETAIL?eventId=1');
    fireEvent.press(screen.getByText('더 보기 · 1건 남음'));
    expect(await screen.findByText('일정 2')).toBeTruthy();
    fireEvent.press(screen.getByText('국내 1'));
    await waitFor(() => expect(urls(mock).some((u) => u.includes('geography=domestic&page=1'))).toBe(true));
    fireEvent.press(await screen.findByLabelText('BTS 일정만 보기'));
    await waitFor(() => expect(urls(mock).some((u) => u.includes('geography=domestic&page=1&artistId=7'))).toBe(true));
    fireEvent.press(await screen.findByText('조건 초기화'));
    expect(await screen.findByText('다가오는 팬 일정 2건')).toBeTruthy();
  });

  it('asks for a login before showing my artists', async () => {
    serve((url) => (url.includes('/me/') ? answer(null, { status: 401 }) : answer(feed([1]), { headers })));
    const go = jest.fn();
    render(<KpopEventsNativeScreen apiBase={API} onNavigate={go} />);
    fireEvent.press(await screen.findByText('내 아티스트'));
    fireEvent.press(await screen.findByText('로그인하기'));
    expect(go).toHaveBeenCalledWith('/LOGIN_PAGE?returnTo=%2FKPOP_EVENTS');
  });

  it('calls a broken answer an error, not an empty list', async () => {
    serve(() => answer(feed([])));
    render(<KpopEventsNativeScreen apiBase={API} onNavigate={jest.fn()} />);
    expect(await screen.findByText('다시 시도')).toBeTruthy();
  });
});

describe('TourExploreNativeScreen', () => {
  const base = { area: '1', district: { code: '3', name: '강북구' }, sort: 'A' as const };

  it('asks the same addresses as the web', () => {
    expect(placesUrl(API, { ...base, category: '39' }, 2)).toBe(`${API}/api/v1/tour/restaurants?areaCode=1&sigunguCode=3&arrange=A&numOfRows=24&pageNo=2`);
    expect(placesUrl(API, { ...base, category: '12', district: null }, 1)).toBe(`${API}/api/v1/tour/poi?contentTypeId=12&areaCode=1&arrange=A&numOfRows=24&pageNo=1`);
    expect(placesUrl(API, { ...base, category: 'HOLY_FOOD' }, 1)).toBe(`${API}/api/v1/tour/holy?areaCode=1&sigunguName=${encodeURIComponent('강북구')}&kind=FOOD`);
    expect(resolveCategory('HOLY')).toBe('HOLY');
    expect(resolveCategory('nope')).toBe('39');
  });

  it('only shows pictures Android will load, and only maps real coordinates', () => {
    expect(secureImage('http://tong.visitkorea.or.kr/a.jpg')).toBe('https://tong.visitkorea.or.kr/a.jpg');
    expect(secureImage('javascript:alert(1)')).toBe('');
    expect(mapLink({ title: '가문', mapX: 127, mapY: 37.6 })).toBe(`https://map.kakao.com/link/map/${encodeURIComponent('가문')},37.6,127`);
    expect(mapLink({ title: '가문', addr: '서울특별시 강북구 1' })).toContain('/link/search/');
  });

  it('lists places, opens one, and shows them on a map', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as never);
    const mock = serve((url) =>
      url.includes('/areas')
        ? answer([{ code: '3', name: '강북구' }])
        : answer([
            { contentId: 'a', title: '가문', addr: '서울특별시 강북구 도봉로', mapX: 127.02, mapY: 37.63, tel: '02-123-4567', verificationStatus: 'PENDING' },
            { contentId: 'b', title: '좌표 없는 집', addr: '서울특별시 중구' },
          ]),
    );
    render(<TourExploreNativeScreen apiBase={API} initialCategory="HOLY" onNavigate={jest.fn()} />);
    expect(await screen.findByText('서울 성지 2곳')).toBeTruthy();
    expect(urls(mock)).toContain(`${API}/api/v1/tour/holy?areaCode=1`);

    fireEvent.press(screen.getByLabelText('가문 상세 보기'));
    fireEvent.press(screen.getByText('카카오맵에서 보기'));
    expect(openURL).toHaveBeenCalledWith(expect.stringContaining('map.kakao.com/link/map/'));
    fireEvent.press(screen.getByLabelText('닫기'));

    fireEvent.changeText(screen.getByLabelText('이 목록에서 찾기'), '없는 이름');
    expect(screen.getByText('불러온 목록에는 그 이름이 없어요. 다른 말로 찾아보세요.')).toBeTruthy();
    fireEvent.press(screen.getByText('지우기'));

    fireEvent.press(screen.getByText('지도'));
    expect(screen.getByTestId('kride-tile-map')).toBeTruthy();
    expect(screen.queryByText('좌표 없는 집')).toBeNull();

    fireEvent.press(screen.getByText('강북구'));
    await waitFor(() => expect(urls(mock).some((u) => u.includes('sigunguName='))).toBe(true));
    openURL.mockRestore();
  });

  it('offers a retry when places cannot be read', async () => {
    serve(() => answer(null, { status: 500 }));
    render(<TourExploreNativeScreen apiBase={API} onNavigate={jest.fn()} />);
    expect(await screen.findByText('다시 시도')).toBeTruthy();
  });
});

describe('K-POP pages', () => {
  it('uses no black box any more and keeps the way back readable', () => {
    expect(translateClassName('kpop-screen')).not.toContain('bg-');
    expect(translateClassName('kpop-title')).toContain('text-gray-900');
    expect(translateClassName('kpop-back-btn')).toContain('bg-white');
    expect(kpopTabOf('KPOP_EVENT_DETAIL')).toBe('events');
    expect(kpopTabOf('MAIN_PAGE')).toBeUndefined();
  });

  it('starts the artist list with the name searched on the home screen', async () => {
    const mock = serve(() => answer({ items: [{ id: 1, nameKo: 'IVE' }], totalCount: 1 }));
    render(<KpopExploreNativeScreen apiBase={API} initialQuery="IVE" onNavigate={jest.fn()} />);
    expect(await screen.findByText('“IVE” 검색 · 1명의 아티스트')).toBeTruthy();
    expect(urls(mock)[0]).toContain('q=IVE&page=1');
    expect(screen.getByTestId('artist-photo').props.source.uri).toContain('/_next/image?url=');
  });

  it('does not search products until there is a word to look for', async () => {
    const mock = serve((url) =>
      url.includes('view=public')
        ? answer([{ id: 5, name: '응원봉' }], { headers: { 'X-Candidate-Policy': 'public-evidence-v1' } })
        : answer(null, { status: 401 }),
    );
    render(<ProductSearchLeaf apiBase={API} data={{}} />);
    expect(mock).not.toHaveBeenCalled();
    fireEvent.changeText(screen.getByLabelText('상품 키워드'), '응원봉');
    fireEvent.press(screen.getByLabelText('후보 검색'));
    // The full list is refused without a login, so the public list answers.
    expect(await screen.findByText('1개의 후보를 찾았습니다.')).toBeTruthy();
  });
});

describe('budget bars (INTRO5)', () => {
  it('uses won up to 2,000,000 and stores what it shows', () => {
    act(() => useOnboardingStore.getState().setBudget({ min: 30000, max: 2000000 }));
    render(<DualRangeSliderLeaf id="intro5_slider" meta={{}} />);
    expect(screen.getByText('₩30,000 ~ ₩2,000,000')).toBeTruthy();
    fireEvent(screen.getByTestId('budget-max'), 'slidingComplete', 500000);
    expect(screen.getByText('₩30,000 ~ ₩500,000')).toBeTruthy();
    expect(useOnboardingStore.getState().budget).toEqual({ min: 30000, max: 500000 });
    // The lower bar cannot pass the upper one.
    fireEvent(screen.getByTestId('budget-min'), 'slidingComplete', 900000);
    expect(useOnboardingStore.getState().budget).toEqual({ min: 500000, max: 500000 });
  });
});
