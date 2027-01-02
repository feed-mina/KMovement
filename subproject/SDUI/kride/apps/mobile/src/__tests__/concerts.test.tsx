import React from 'react';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useSessionStore } from '@kride/core';
import { COVERS } from '../concerts/concerts';
import { COVER_COLORS } from '../concerts/covers';
import HomeShows from '../concerts/HomeShows';
import { artistPlaceStatus, shortAddress, sidoOf } from '../concerts/places';
import { KOPIS_SOURCE } from '../concerts/showText';
import ArtistNativeScreen from '../screens/ArtistNativeScreen';
import ConcertListNativeScreen from '../screens/ConcertListNativeScreen';

/** 2027-01-01 가이드 4단계: 홈 · 공연 목록 · 아티스트 화면. 웹 tests/components/Concerts.test.tsx 와 같은 약속을 지킨다. */
const API = 'https://api.example';
const about = '시작 19:00 / 가격 121,000~165,000원 / 확인처 공식 공지 / 확인한 날 2027-01-01';
const ROWS = [
  { id: 1, artistId: 10, artistNameKo: '태연(Taeyeon)', titleKo: 'TAEYEON CONCERT', date: '2027-01-15', region: '서울', venue: 'KSPO DOME', officialUrl: 'https://weverse.io/a', description: about },
  { id: 2, artistId: 10, artistNameKo: '태연(Taeyeon)', titleKo: 'TAEYEON CONCERT', date: '2027-01-16', region: '서울', venue: 'KSPO DOME', officialUrl: 'https://weverse.io/a', description: about },
  { id: 3, artistId: 20, artistNameKo: '세븐틴(SEVENTEEN)', titleKo: 'JOURNEY', date: '2027-01-30', region: '부산', venue: '벡스코', officialUrl: 'https://nol.yanolja.com/a', description: '무대 정한 × 조슈아 (세븐틴 유닛)' },
];
const PLACES = [
  { contentId: 'a', title: '평창 송어축제', addr: '강원특별자치도 평창군 진부면', verificationStatus: null },
  { contentId: 'b', title: '포동푸딩', addr: '서울특별시 성동구', verificationStatus: 'UNOFFICIAL' },
];
const originalFetch = global.fetch;
const serve = (answer: (url: string) => unknown, status = 200) => {
  const mock = jest.fn(async (url: string) => ({ ok: status === 200, status, headers: { get: () => null }, json: async () => ({ data: answer(String(url)) }) }));
  global.fetch = mock as unknown as typeof fetch;
  return mock;
};
const feed = (items: unknown[]) => ({ items, totalCount: items.length, artists: [] });

beforeEach(() => { jest.useFakeTimers({ now: new Date('2027-01-01T03:00:00Z'), doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'queueMicrotask', 'nextTick'] }); });
afterEach(async () => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  global.fetch = originalFetch;
  await act(async () => { await useSessionStore.getState().clearSession(); });
});

it('keeps the eight cover colours the same as the web', () => {
  const css = readFileSync(resolve(__dirname, '../../../../../metadata-project/app/styles/tokens.css'), 'utf8');
  for (const name of COVERS) expect(css).toContain(`--cover-${name}: ${COVER_COLORS[name].bg};`);
});

it('reads provinces and place marks the way the web does', () => {
  expect([sidoOf('전라남도 여수시'), sidoOf('강원특별자치도 평창군'), sidoOf('')]).toEqual(['전남', '강원', '']);
  expect(shortAddress('서울특별시 성동구 성수동')).toBe('서울 성동구');
  expect(artistPlaceStatus({ title: 'a', verificationStatus: null })).toBe('verified');
  expect(artistPlaceStatus({ title: 'a', verificationStatus: 'PENDING' })).toBe('pending');
});

describe('home', () => {
  it('leads with the next show and switches by artist', async () => {
    serve(() => feed(ROWS));
    const go = jest.fn();
    render(<HomeShows apiBase={API} onNavigate={go} />);
    expect(await screen.findByText('D-14')).toBeTruthy();
    expect(screen.getByText('15–16')).toBeTruthy();
    expect(screen.getByText('금 19:00, 토 19:00')).toBeTruthy();
    fireEvent.press(screen.getByText('세븐틴'));
    expect(screen.getByLabelText('정한 × 조슈아')).toBeTruthy();
    fireEvent.press(screen.getByText('공연 자세히 보기'));
    expect(go).toHaveBeenCalledWith('/KPOP_EVENT_DETAIL?eventId=3');
  });

  it.each([['no shows', 200], ['a failed read', 500]])('draws nothing on %s, so the old home stays first', async (_name, status) => {
    serve(() => feed([]), status as number);
    render(<HomeShows apiBase={API} onNavigate={jest.fn()} />);
    await waitFor(() => expect(screen.toJSON()).toBeNull());
  });
});

describe('show list', () => {
  it('groups by week, filters by area, and leads on to overseas dates', async () => {
    const mock = serve(() => feed(ROWS));
    const go = jest.fn();
    render(<ConcertListNativeScreen apiBase={API} onNavigate={go} />);
    expect(await screen.findByText('1월 11일부터 17일')).toBeTruthy();
    expect(String(mock.mock.calls[0][0])).toBe('https://api.example/api/v1/kpop/event-feed?geography=domestic&from=2027-01-01&to=2028-01-01&size=60&page=1');
    expect(screen.getByText('121,000원부터')).toBeTruthy();
    expect(screen.getByText('✓ 공식 공지')).toBeTruthy();
    expect(screen.getByText('가격 확인 중')).toBeTruthy();
    expect(screen.queryByText(KOPIS_SOURCE)).toBeNull();
    fireEvent.press(screen.getByText('부산'));
    expect(screen.queryByText('태연')).toBeNull();
    fireEvent.press(screen.getByText('해외·온라인 일정까지 보기'));
    expect(go).toHaveBeenCalledWith('/KPOP_EVENTS?scope=all');
  });

  it('names KOPIS at the bottom when one of the shown concerts came from it', async () => {
    serve(() => feed([ROWS[0], { ...ROWS[2], kopisId: 'PF1' }]));
    render(<ConcertListNativeScreen apiBase={API} onNavigate={jest.fn()} />);
    expect(await screen.findByText(KOPIS_SOURCE)).toBeTruthy();
    fireEvent.press(screen.getByText('서울'));
    expect(screen.queryByText(KOPIS_SOURCE)).toBeNull();
  });

  it('asks for a login before reading my artists, and says an error is not an empty list', async () => {
    const mock = serve(() => feed([]), 500);
    render(<ConcertListNativeScreen apiBase={API} onNavigate={jest.fn()} />);
    expect(await screen.findByText(/연결이 안 된/)).toBeTruthy();
    mock.mockClear();
    fireEvent.press(screen.getByText('내 아티스트'));
    expect(await screen.findByText('로그인하기')).toBeTruthy();
    expect(mock).not.toHaveBeenCalled();
  });
});

describe('artist', () => {
  it('finds the artist by slug, then shows shows and places side by side', async () => {
    const mock = serve((url) => (url.includes('tour/holy') ? PLACES : url.includes('event-feed') ? feed([ROWS[2]]) : { id: 20, nameKo: '세븐틴(SEVENTEEN)', events: [] }));
    render(<ArtistNativeScreen apiBase={API} artistRef="seventeen" onNavigate={jest.fn()} />);
    expect(await screen.findByText('장소 2')).toBeTruthy();
    expect(await screen.findByText('공연 1')).toBeTruthy();
    expect(mock.mock.calls.map((call) => String(call[0]))).toEqual(expect.arrayContaining([
      'https://api.example/api/v1/kpop/artists/seventeen', 'https://api.example/api/v1/tour/holy?artistId=20',
    ]));
    expect(screen.getByText('확인된 장소')).toBeTruthy();
    fireEvent.press(screen.getByText('장소 2'));
    fireEvent.press(screen.getByText('서울 1'));
    expect(screen.queryByText('평창 송어축제')).toBeNull();
    fireEvent.press(screen.getByText('소식'));
    expect(screen.getByText('공식 채널')).toBeTruthy();
  });

  it('tells a missing artist from a failed read', async () => {
    serve(() => null, 404);
    render(<ArtistNativeScreen apiBase={API} artistRef="nobody" onNavigate={jest.fn()} />);
    expect(await screen.findByText('아티스트를 찾을 수 없어요.')).toBeTruthy();
  });
});
