import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import RootLayout from '../../app/_layout';

const mockNavigate = jest.fn();
let mockPath = '/MAIN_PAGE';

jest.mock('expo-router', () => ({
  Stack: () => require('react').createElement(require('react-native').Text, null, 'navigation'),
  ErrorBoundary: () => null,
  usePathname: () => mockPath,
  useRouter: () => ({ navigate: mockNavigate }),
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('@kride/core', () => ({
  hydrateSession: jest.fn(() => new Promise(() => undefined)),
  setSessionStorage: jest.fn(),
}));

jest.mock('../../src/sessionStorage', () => ({
  secureSessionStorage: {},
}));

jest.mock('../../src/blocks/useBlockAlert', () => ({ useBlockAlert: jest.fn() }));

jest.mock('../../global.css', () => ({}));

describe('RootLayout', () => {
  beforeEach(() => {
    mockNavigate.mockClear();
    mockPath = '/MAIN_PAGE';
  });

  it('mounts navigation while session hydration is pending', () => {
    expect(render(<RootLayout />).getByText('navigation')).toBeTruthy();
  });

  it('shows the same five tabs as the web and opens a tab screen', () => {
    const screen = render(<RootLayout />);
    for (const label of ['홈', '탐색', '코스 만들기', 'K-POP', '마이']) {
      expect(screen.getByLabelText(label)).toBeTruthy();
    }
    expect(screen.getByLabelText('홈').props.accessibilityState).toEqual({ selected: true });
    fireEvent.press(screen.getByLabelText('K-POP'));
    expect(mockNavigate).toHaveBeenCalledWith('/KPOP_EXPLORE');
  });

  it('marks the K-POP tab on K-POP screens', () => {
    mockPath = '/KPOP_EVENTS';
    const screen = render(<RootLayout />);
    expect(screen.getByLabelText('K-POP').props.accessibilityState).toEqual({ selected: true });
  });

  it('hides the tab bar on the onboarding steps', () => {
    mockPath = '/KRIDE_INTRO2';
    expect(render(<RootLayout />).queryByTestId('bottom-tab-bar')).toBeNull();
  });
});
