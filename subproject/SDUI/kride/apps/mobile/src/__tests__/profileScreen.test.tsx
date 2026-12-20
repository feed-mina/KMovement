import React from 'react';
import { Text } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { createBaseComponentMap, fillTextTemplate, useSessionStore } from '@kride/core';
import ProfileNativeScreen, { initialsOf } from '../screens/ProfileNativeScreen';

/**
 * 0.3.7 (2026-12-20): after Kakao login, MY_PAGE showed the old English V72
 * metadata with {display_name}, {joined_at}, {post_count}… left unfilled.
 * The app now draws the web's Korean ProfileScreen, and TEXT rows fill {key}.
 */

const API = 'https://api.example';

const jsonResponse = (status: number, body: unknown) =>
  ({ ok: status >= 200 && status < 300, status, json: async () => body }) as unknown as Response;

describe('TEXT {key} blanks', () => {
  it('fills blanks from the record and keeps unknown ones', () => {
    expect(fillTextTemplate('Welcome, {display_name} - Joined {joined_at}', { display_name: '민아', joined_at: '2026.12.20' }))
      .toBe('Welcome, 민아 - Joined 2026.12.20');
    expect(fillTextTemplate('Posts {post_count}', { post_count: 0 })).toBe('Posts 0');
    expect(fillTextTemplate('Fans {follower_count}', {})).toBe('Fans {follower_count}');
    expect(fillTextTemplate('그대로', null)).toBe('그대로');
  });

  it('reads a SINGLE source kept under its ref_data_id', () => {
    const { TEXT } = createBaseComponentMap({
      Box: ({ children }: any) => children,
      Txt: ({ children }: any) => <Text>{children}</Text>,
      Btn: ({ children }: any) => <Text>{children}</Text>,
    } as any);
    render(
      <TEXT
        meta={{ componentId: 'mypage_subtitle', refDataId: 'mypage_profile_source', labelText: 'Welcome, {display_name}' }}
        data={{ mypage_profile_source: { display_name: 'kride_user' } }}
      />,
    );
    expect(screen.getByText('Welcome, kride_user')).toBeTruthy();
  });
});

describe('ProfileNativeScreen (web ProfileScreen)', () => {
  const realFetch = global.fetch;

  beforeEach(async () => {
    await useSessionStore.getState().setSession({ accessToken: 'token-1', userId: 'kride_user', userSqno: 7, email: 'a@b.c', role: 'ROLE_USER' });
  });

  afterEach(async () => {
    global.fetch = realFetch;
    await useSessionStore.getState().clearSession();
  });

  it('shows the Korean profile, login type and saved counts with no {…} blanks', async () => {
    const fetchMock = jest.fn(async (url: string) => {
      if (url.endsWith('/api/auth/me')) {
        return jsonResponse(200, { isLoggedIn: true, userId: 'kride_user', email: 'a@b.c', socialType: 'K', role: 'ROLE_USER' });
      }
      if (url.includes('/saved/artists')) return jsonResponse(200, { data: { totalCount: 3 } });
      if (url.includes('/saved/events')) return jsonResponse(200, { data: { totalCount: 0 } });
      return jsonResponse(500, {});
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    render(<ProfileNativeScreen apiBase={API} onNavigate={jest.fn()} />);

    expect(await screen.findByText('카카오 로그인')).toBeTruthy();
    expect(screen.getAllByText('kride_user').length).toBeGreaterThan(0);
    await waitFor(() => expect(screen.getByLabelText('저장한 아티스트 3개 보기')).toBeTruthy());
    expect(screen.getByLabelText('저장한 이벤트 0개 보기')).toBeTruthy();
    expect(screen.getByLabelText('저장한 상품 –개 보기')).toBeTruthy();
    expect(screen.queryByText(/\{[a-z_]+\}/)).toBeNull();
    expect(screen.queryByText('My Page')).toBeNull();

    const meCall = fetchMock.mock.calls.find(([u]) => String(u).endsWith('/api/auth/me')) as unknown as [string, RequestInit];
    expect((meCall[1].headers as Record<string, string>).Authorization).toBe('Bearer token-1');
  });

  it('logs out after one confirmation and goes home', async () => {
    const fetchMock = jest.fn(async () => jsonResponse(200, {}));
    global.fetch = fetchMock as unknown as typeof fetch;
    const onNavigate = jest.fn();

    render(<ProfileNativeScreen apiBase={API} onNavigate={onNavigate} />);
    fireEvent.press(screen.getByText('로그아웃'));
    fireEvent.press(screen.getByText('네, 로그아웃'));

    await waitFor(() => expect(onNavigate).toHaveBeenCalledWith('/MAIN_PAGE', true));
    expect(useSessionStore.getState().isLoggedIn).toBe(false);
    expect(fetchMock).toHaveBeenCalledWith(`${API}/api/auth/logout`, expect.objectContaining({ method: 'POST' }));
  });

  it('makes avatar letters from the name', () => {
    expect(initialsOf('kride_user')).toBe('KR');
    expect(initialsOf('a@b.c')).toBe('A');
    expect(initialsOf('')).toBe('?');
  });
});
