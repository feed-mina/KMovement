'use client';

import { createContext, useContext, useEffect, useState, type ContextType } from 'react';
import * as Auth from '@/context/AuthContext';
import { hasPendingTravelWrites, stopAccountSync, syncAccount } from './accountSync';

/** 로그인 정보가 없는 곳(일부 테스트처럼 AuthContext 를 바꿔 끼운 곳)에서는 손님으로 본다. */
const NO_AUTH = createContext<ContextType<typeof Auth.AuthContext>>(undefined);

export type AccountSyncState = 'guest' | 'syncing' | 'synced' | 'pending' | 'error';

/**
 * 로그인 상태면 저장 장소·여행 기록을 계정과 한 번 맞추고, 끝나면 version 을 올린다.
 * 화면은 version 이 바뀔 때 브라우저 목록을 다시 읽으면 된다.
 */
export function useTravelAccountSync(): { state: AccountSyncState; version: number } {
    const auth = useContext(Auth.AuthContext ?? NO_AUTH);
    const account = auth?.isLoggedIn && !auth.isLoading ? String(auth.user?.userSqno ?? auth.user?.userId ?? '') : '';
    const [result, setResult] = useState<{ account: string; state: AccountSyncState; version: number }>({ account: '', state: 'guest', version: 0 });

    const [pending, setPending] = useState(false);
    useEffect(() => {
        const refresh = () => setPending(hasPendingTravelWrites());
        window.addEventListener('kride:travel-sync-state', refresh);
        queueMicrotask(refresh);
        return () => window.removeEventListener('kride:travel-sync-state', refresh);
    }, [account]);

    useEffect(() => {
        if (auth?.isLoading) return;
        if (!account) {
            stopAccountSync();
            queueMicrotask(() => setResult((r) => ({ account: '', state: 'guest', version: r.version + 1 })));
            return;
        }
        let alive = true;
        syncAccount(account)
            .then(() => { if (alive) setResult((r) => ({ account, state: 'synced', version: r.version + 1 })); })
            .catch(() => { if (alive) setResult((r) => ({ account, state: 'error', version: r.version + 1 })); });
        return () => { alive = false; };
    }, [account, auth?.isLoading]);

    if (auth?.isLoading || result.account !== account) return { state: 'syncing', version: result.version };
    if (!account) return { state: 'guest', version: result.version };
    return { state: result.state === 'synced' && pending ? 'pending' : result.state, version: result.version };
}
