import React from 'react';
import { render, waitFor } from '@testing-library/react-native';
import KakaoCallback from '../../app/kakao-callback';

// The Kakao return path a development build must complete:
//   server 302 → kride://kakao-callback?accessToken=…&refreshToken=…&role=…
//   → expo-router route app/kakao-callback.tsx → session stored → MAIN_PAGE.
// Expo Go cannot receive kride:// at all (it only registers exp://), so these
// tests pin the app-side half; the dev build supplies the OS scheme half.

const mockSetSession = jest.fn<Promise<void>, [unknown]>(() => Promise.resolve());
let mockParams: Record<string, string | string[] | undefined> = {};

jest.mock('expo-router', () => {
  const { Text } = require('react-native');
  return {
    useLocalSearchParams: () => mockParams,
    Redirect: ({ href }: { href: string }) => <Text testID="redirect">{href}</Text>,
  };
});

jest.mock('@kride/core', () => ({
  useSessionStore: { getState: () => ({ setSession: mockSetSession }) },
}));

const appJson = require('../../app.json');
const easJson = require('../../eas.json');

describe('Kakao deep-link return (app/kakao-callback)', () => {
  beforeEach(() => {
    mockSetSession.mockClear();
    mockParams = {};
  });

  it('stores the tokens from the deep link and continues to MAIN_PAGE', async () => {
    mockParams = { accessToken: 'access-1', refreshToken: 'refresh-1', role: 'ROLE_USER' };

    const screen = render(<KakaoCallback />);

    expect(screen.getByText('카카오 로그인 처리 중…')).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('redirect').props.children).toBe('/MAIN_PAGE'));
    expect(mockSetSession).toHaveBeenCalledWith({
      accessToken: 'access-1',
      refreshToken: 'refresh-1',
      role: 'ROLE_USER',
    });
  });

  it('takes the first value when the router hands over repeated query keys', async () => {
    mockParams = { accessToken: ['access-a', 'access-b'], refreshToken: undefined, role: [''] };

    const screen = render(<KakaoCallback />);

    await waitFor(() => expect(screen.getByTestId('redirect').props.children).toBe('/MAIN_PAGE'));
    expect(mockSetSession).toHaveBeenCalledWith({ accessToken: 'access-a', refreshToken: null, role: null });
  });

  it('sends the user back to LOGIN_PAGE without storing anything when the token is missing', () => {
    const screen = render(<KakaoCallback />);

    expect(screen.getByTestId('redirect').props.children).toBe('/LOGIN_PAGE');
    expect(mockSetSession).not.toHaveBeenCalled();
  });

  it('registers the kride scheme the server redirects to (KakaoController app-deeplink default)', () => {
    // SDUI-server defaults app.url.app-deeplink to kride://kakao-callback.
    expect(appJson.expo.scheme).toBe('kride');
  });

  it('ships a development build profile with the dev client that can receive kride://', () => {
    const plugins: Array<string | [string, Record<string, unknown>]> = appJson.expo.plugins;
    const devClient = plugins.find((p) => (Array.isArray(p) ? p[0] : p) === 'expo-dev-client');
    expect(devClient).toEqual(['expo-dev-client', { launchMode: 'most-recent' }]);

    expect(easJson.build.development).toMatchObject({
      developmentClient: true,
      distribution: 'internal',
      android: { buildType: 'apk' },
    });
    expect(easJson.build.development.env).toEqual(easJson.build.preview.env);
  });
});
