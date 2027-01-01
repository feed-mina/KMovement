import { useEffect, useRef } from 'react';
import { useRootNavigationState, useRouter } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { SHOW_ALERT_SCREEN } from './showAlert';

/** 예매 시작 알림을 누르면 그 공연을 연다. */
export function useShowAlertPress() {
  const router = useRouter();
  const mounted = Boolean(useRootNavigationState()?.key);
  const pressed = Notifications.useLastNotificationResponse();
  const handled = useRef<string | null>(null);
  useEffect(() => {
    const request = pressed?.notification.request;
    const eventId = Number(request?.content.data?.eventId);
    if (!mounted || !request || request.content.data?.screen !== SHOW_ALERT_SCREEN || !Number.isSafeInteger(eventId) || eventId <= 0) return;
    const id = `${request.identifier}:${pressed?.notification.date}`;
    if (handled.current === id) return;
    handled.current = id;
    Notifications.clearLastNotificationResponse();
    router.navigate(`/${SHOW_ALERT_SCREEN}?eventId=${eventId}` as never);
  }, [mounted, pressed, router]);
}
