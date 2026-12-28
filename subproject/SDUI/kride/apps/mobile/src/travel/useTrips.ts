import { useCallback, useEffect } from 'react';
import { AppState } from 'react-native';
import { useSessionStore } from '@kride/core';
import { openTrips, sessionOwner, syncTrips, useTripStore } from './tripStore';

/** guest: this phone only · saving: on its way · saved · waiting: not in the account yet (offline or refused) */
export type TripSaveState = 'guest' | 'saving' | 'saved' | 'waiting';

/** Opens the trips of whoever is logged in and keeps them in step with the account while a trip screen is open. */
export function useTrips(apiBase: string) {
  const owner = useSessionStore(sessionOwner);
  const state = useTripStore();
  const refresh = useCallback(async () => {
    if (owner === undefined) return;
    await openTrips(owner);
    await syncTrips({ apiBase, pull: true });
  }, [apiBase, owner]);

  useEffect(() => {
    void refresh();
    // Coming back to the app is when the network is usually back too.
    const listener = AppState.addEventListener('change', (next) => {
      if (next === 'active') void refresh();
    });
    return () => listener.remove();
  }, [refresh]);

  const waiting = state.trips.some((t) => t.pendingSync) || state.deletes.length > 0;
  const save: TripSaveState = !state.owner
    ? 'guest'
    : state.sync === 'failed'
      ? 'waiting'
      : state.sync === 'done'
        ? waiting ? 'waiting' : 'saved'
        : 'saving';
  return { ready: state.ready && state.owner === owner, unreadable: state.unreadable, trips: state.trips, activeId: state.activeId, guestCanMove: state.guestCanMove, save, refresh };
}

export const saveNote = (save: TripSaveState, guestCanMove: boolean) =>
  ({
    saved: '여행 기록은 내 계정에 저장돼요.',
    saving: '계정과 맞추는 중이에요.',
    waiting: '아직 계정에 올리지 못한 기록이 있어요. 이 휴대폰에는 저장돼 있어요.',
    guest: guestCanMove
      ? '여행 기록은 이 휴대폰에 저장돼요. 로그인하면 계정에도 저장돼요.'
      : '로그인하지 않고 만든 여행은 이 휴대폰에만 저장돼요.',
  })[save];
