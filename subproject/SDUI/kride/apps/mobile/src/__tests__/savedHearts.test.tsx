import React from 'react';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { useSessionStore } from '@kride/core';
import TourExploreNativeScreen from '../screens/TourExploreNativeScreen';
import { resetSavedPlacesForTest } from '../travel/savedPlaces';

/** 0.3.14 (2026-12-28): the ♡ on 탐색 cards and place pages. */
const API = 'https://api.example';
jest.setTimeout(30000);

const PLACES = [
  { contentId: 'a', title: '가문', addr: '서울특별시 강북구', mapX: 127.02, mapY: 37.63 },
  { contentId: 'b', title: '좌표 없는 집', addr: '서울특별시 중구' },
];
const reply = (data: unknown, status = 200) =>
  ({ ok: status < 300, status, json: async () => ({ data }) }) as unknown as Response;

const realFetch = global.fetch;
let account: unknown[];
let accountDown: boolean;
let sent: string[];

beforeEach(async () => {
  account = [];
  accountDown = false;
  sent = [];
  global.fetch = jest.fn(async (address: string, init: RequestInit = {}) => {
    const url = String(address);
    if (!url.includes('/travel/me/')) return reply(url.includes('/areas') ? [] : PLACES);
    sent.push(`${init.method ?? 'GET'} ${url.split('/travel/me/')[1]}`);
    if (accountDown) return reply(null, 503);
    if (url.endsWith('/sync-status')) return reply({ protocol: 2 });
    if (init.method === 'POST') account = [...account, ...JSON.parse(String(init.body)).places];
    if (init.method === 'DELETE') account = [];
    return reply(account);
  }) as unknown as typeof fetch;
  await resetSavedPlacesForTest();
  await AsyncStorage.clear();
  await useSessionStore.getState().clearSession();
});

afterEach(async () => {
  global.fetch = realFetch;
  await act(async () => {
    await useSessionStore.getState().clearSession();
  });
});

const login = () => useSessionStore.getState().setSession({ accessToken: 't7', refreshToken: 'r', userSqno: 7 });

describe('♡ on the 탐색 screen', () => {
  it('saves as a guest, says where it is kept, and leads to the course and the login', async () => {
    const go = jest.fn();
    render(<TourExploreNativeScreen apiBase={API} onNavigate={go} />);
    const heart = await screen.findByLabelText('가문 저장');
    expect(within(heart).getByText('♡')).toBeTruthy();
    expect(screen.queryByTestId('saved-note')).toBeNull();
    fireEvent.press(heart);

    const pressed = await screen.findByLabelText('가문 저장 취소');
    expect(pressed.props.accessibilityState).toEqual({ selected: true });
    expect(screen.getByText('♥ 저장 1곳 · 이 휴대폰에 보관 중이에요. 로그인하면 계정으로 옮겨요.')).toBeTruthy();
    fireEvent.press(screen.getByText('♥ 저장한 1곳으로 코스 만들기'));
    fireEvent.press(screen.getByText('로그인하기'));
    expect(go.mock.calls.map((call) => call[0])).toEqual(['/ROUTE_PLANNER?from=saved', '/LOGIN_PAGE?returnTo=%2FTOUR_EXPLORE']);
    expect(sent).toEqual([]);

    fireEvent.press(screen.getByLabelText('가문 저장 취소'));
    expect(await screen.findByLabelText('가문 저장')).toBeTruthy();
    expect(screen.queryByText(/으로 코스 만들기/)).toBeNull();
  });

  it('saves to the account from the place page and takes it back', async () => {
    await login();
    render(<TourExploreNativeScreen apiBase={API} onNavigate={jest.fn()} />);
    fireEvent.press(await screen.findByLabelText('가문 상세 보기'));
    await waitFor(() => expect(sent).toEqual(['GET sync-status', 'GET saved-places']));
    // The card behind the page has the same heart; the page's own is the last one.
    const last = (label: string) => screen.getAllByLabelText(label, { includeHiddenElements: true }).slice(-1)[0];
    fireEvent.press(last('가문 저장'));
    expect(await screen.findByText('♥ 저장 1곳 · 내 계정에 저장됨', { includeHiddenElements: true })).toBeTruthy();
    expect(account).toEqual([{ id: 'a', title: '가문', addr: '서울특별시 강북구', lat: 37.63, lng: 127.02 }]);
    fireEvent.press(last('가문 저장 취소'));
    await waitFor(() => expect(sent.slice(-1)).toEqual(['DELETE saved-places?placeKey=a']));
    await waitFor(() => expect(screen.queryByTestId('saved-note', { includeHiddenElements: true })).toBeNull());
  });

  it('keeps a heart the server did not take and offers to try again', async () => {
    await login();
    accountDown = true;
    render(<TourExploreNativeScreen apiBase={API} onNavigate={jest.fn()} />);
    fireEvent.press(await screen.findByLabelText('가문 저장'));
    expect(await screen.findByText(/아직 계정에 올리지 못한 것이 1개 있어요/)).toBeTruthy();
    accountDown = false;
    fireEvent.press(screen.getByText('계정 저장 다시 시도'));
    expect(await screen.findByText('♥ 저장 1곳 · 내 계정에 저장됨')).toBeTruthy();
  });

  it('explains why a place without a position cannot be saved', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    render(<TourExploreNativeScreen apiBase={API} onNavigate={jest.fn()} />);
    fireEvent.press(await screen.findByLabelText('좌표 없는 집 저장'));
    expect(alert).toHaveBeenCalledWith('저장할 수 없는 장소예요', expect.any(String));
    expect(screen.queryByTestId('saved-note')).toBeNull();
    alert.mockRestore();
  });
});
