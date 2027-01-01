import { renderHook } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';
import { useShowAlertPress } from '../concerts/useShowAlertPress';

const mockNavigate = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ navigate: mockNavigate }), useRootNavigationState: () => ({ key: 'root' }) }));
jest.mock('expo-notifications', () => ({ useLastNotificationResponse: jest.fn(), clearLastNotificationResponse: jest.fn() }));
const pressed = Notifications.useLastNotificationResponse as jest.Mock;
const answer = (data: unknown) => ({ notification: { date: 1, request: { identifier: 'n1', content: { data } } } });

beforeEach(() => mockNavigate.mockClear());

it('opens the show whose ticket alert was pressed, once', () => {
  pressed.mockReturnValue(answer({ screen: 'KPOP_EVENT_DETAIL', eventId: 7 }));
  const view = renderHook(() => useShowAlertPress());
  view.rerender({});
  expect(mockNavigate.mock.calls).toEqual([['/KPOP_EVENT_DETAIL?eventId=7']]);
});

it.each([[{ screen: 'BLOCK_BOOK' }], [{ screen: 'KPOP_EVENT_DETAIL', eventId: 'x' }], [undefined]])('leaves other alerts alone: %p', (data) => {
  pressed.mockReturnValue(answer(data));
  renderHook(() => useShowAlertPress());
  expect(mockNavigate).not.toHaveBeenCalled();
});
