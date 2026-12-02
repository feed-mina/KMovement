'use client';

import { createContext, useContext, useEffect, useState, useCallback, type ContextType } from 'react';
import * as Auth from '@/context/AuthContext';
import { hasPendingTravelWrites, stopAccountSync, syncAccount } from './accountSync';

/** 로그인 정보가 없는 곳(일부 테스트처럼 AuthContext 를 바꿔 끼운 곳)에서는 손님으로 본다. */
const NO_AUTH = createContext<ContextType<typeof Auth.AuthContext>>(undefined);

export type AccountSyncState = 'guest' | 'syncing' | 'synced' | 'pending' | 'error';

/**
 * 로그인 상태면 저장 장소·여행 기록을 계정과 한 번 맞추고, 끝나면 version 을 올린다.
 * 화면은 version 이 바뀔 때 브라우저 목록을 다시 읽으면 된다.
 */
export function useTravelIdentity(): string {
    const auth = useContext(Auth.AuthContext ?? NO_AUTH);
    if (auth?.isLoading) return 'loading';
    return auth?.isLoggedIn ? 'account:' + String(auth.user?.userSqno ?? auth.user?.userId ?? '') : 'guest';
}
export function useTravelAccountSync(): { state: AccountSyncState; version: number; retry: () => void } {
    const auth = useContext(Auth.AuthContext ?? NO_AUTH);
    const account = auth?.isLoggedIn && !auth.isLoading ? String(auth.user?.userSqno ?? auth.user?.userId ?? '') : '';
    const [result, setResult] = useState<{ account: string; state: AccountSyncState; version: number; attempt: number }>({ account: '', state: 'guest', version: 0, attempt: 0 });

    const [pending, setPending] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const retry = useCallback(() => setAttempt(n => n + 1), []);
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
            queueMicrotask(() => setResult((r) => ({ account: '', state: 'guest', version: r.version + 1, attempt })));
            return;
        }
        let alive = true;
        syncAccount(account, attempt > 0)
            .then(() => { if (alive) setResult((r) => ({ account, state: 'synced', version: r.version + 1, attempt })); })
            .catch(() => { if (alive) setResult((r) => ({ account, state: 'error', version: r.version + 1, attempt })); });
        return () => { alive = false; };
    }, [account, auth?.isLoading, attempt]);

    useEffect(() => {
        if (!account) return;
        const online = () => { if (pending || result.state === 'error') retry(); };
        window.addEventListener('online', online);
        return () => window.removeEventListener('online', online);
    }, [account, pending, result.state, retry]);

    if (auth?.isLoading || result.account !== account || (account && result.attempt !== attempt)) return { state: 'syncing', version: result.version, retry };
    if (!account) return { state: 'guest', version: result.version, retry };
    return { state: result.state === 'synced' && pending ? 'pending' : result.state, version: result.version, retry };
}
