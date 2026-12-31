import { useEffect, useRef } from 'react';
import { useRootNavigationState, useRouter } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { useSessionStore } from '@kride/core';
import { sessionOwner } from '../travel/tripStore';
import { refreshBlockAlert } from './blockAlert';
import { BLOCK_ALERT_SCREEN, readAlertBox } from './blockAlertTask';
import { openBlockBook, useBlockBookStore } from './blockBook';

/** 받은 블록이 바뀔 때마다 지켜볼 구역을 다시 맡긴다. 이미 받은 곳에서는 알림이 오지 않게 한다. */
export const followBlockBook = () => {
  let last: string | null = null;
  const look = () => {
    const { ready, owner, blocks } = useBlockBookStore.getState();
    if (!ready) return;
    const keys = blocks.map((block) => block.placeKey);
    const mark = `${owner}:${[...keys].sort().join()}`;
    if (mark === last) return;
    last = mark;
    void refreshBlockAlert(keys);
  };
  look();
  return useBlockBookStore.subscribe(look);
};

/** 앱이 켜져 있는 동안 도착 알림을 돌본다. 알림을 누르면 도감을 열고 위치까지 바로 확인한다. */
export function useBlockAlert() {
  const owner = useSessionStore(sessionOwner);
  const router = useRouter();
  const mounted = Boolean(useRootNavigationState()?.key);
  const pressed = Notifications.useLastNotificationResponse();
  const handled = useRef<string | null>(null);

  useEffect(() => followBlockBook(), []);

  useEffect(() => {
    if (owner === undefined) return;
    // 알림을 켜 둔 사람만 도감을 미리 연다.
    void readAlertBox().then((box) => (box.on ? openBlockBook(owner) : undefined));
  }, [owner]);

  useEffect(() => {
    const request = pressed?.notification.request;
    if (!mounted || !request || request.content.data?.screen !== BLOCK_ALERT_SCREEN) return;
    const id = `${request.identifier}:${pressed.notification.date}`;
    if (handled.current === id) return;
    handled.current = id;
    Notifications.clearLastNotificationResponse();
    router.navigate(`/${BLOCK_ALERT_SCREEN}?near=${encodeURIComponent(id)}` as never);
  }, [mounted, pressed, router]);
}
