// context/AuthContext.tsx
'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import api, { refreshSession } from '@/services/axios';
import { useRouter } from "next/navigation";
import { requestForToken, onMessageListener } from '@/lib/firebase';
import { trackEvent } from '@/lib/analytics/dataLayer';
import { clearLoginReturn, consumeLoginReturn, rememberLoginReturn } from '@/lib/kride/loginReturn';
import { clearPhotoVideoContext, safeVideoReturn } from '@/lib/kride/personalLibrary';
import { prepareTravelAccount } from '@/lib/travel/accountSync';

interface User {
    userId?: string;
    userSqno?: number;
    email?: string;
    socialType?: string;
    isLoggedIn: boolean;
    role?: string; // RBAC 구분값 (예: 'ADMIN', 'USER', 'GUEST')
}
interface AuthContextType {
    user: User | null;
    isLoggedIn: boolean;
    isLoading: boolean;
    updateUser: (userData: User | null) => void;
    markSessionExpired?: () => void;
    login: (userData: any) => void;
    logout: () => Promise<void>;
    checkAccess: (allowedRoles?: string | string[]) => boolean;
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
    const [user, setUser] = useState<User | null>(null);
    const [isLoggedIn, setIsLoggedIn] = useState<boolean>(false);
    const [isLoading, setIsLoading] = useState(true);
    const router = useRouter();
    const previousIdentity = useRef<string | null>(null);
    const identity = isLoggedIn ? String(user?.userSqno ?? user?.userId ?? '') : '';
    useEffect(() => {
        if (isLoading) return;
        if (!identity || (previousIdentity.current !== null && previousIdentity.current !== identity)) clearPhotoVideoContext();
        previousIdentity.current = identity;
    }, [identity, isLoading]);
    const markSessionExpired = useCallback(() => {
        clearPhotoVideoContext(); prepareTravelAccount(null); setUser(null); setIsLoggedIn(false);
    }, []);
    // 로그인 성공 시 호출할 함수
    const login = useCallback((userData: any) => {
        prepareTravelAccount(String(userData?.userSqno ?? userData?.userId ?? '') || null);
        setUser(userData);
        setIsLoggedIn(true);
        const socialType = String(userData?.socialType || '').toLowerCase();
        const method = ['kakao', 'google', 'naver'].includes(socialType) ? socialType : 'email';
        trackEvent('login', { method });
    }, []);


    //  로그아웃
    const logout = useCallback(async () => {
        try {
            // 1. 서버에 로그아웃 알림 (세션/쿠키 만료 처리 요청)
            await api.post('/api/auth/logout');
        } catch (err) {
            // console.error("Logout API error:", err);
            // 서버 에러가 나더라도 클라이언트 상태는 지우는 게 사용자 입장에서 안전해
        } finally {
            clearLoginReturn();
            clearPhotoVideoContext();
            prepareTravelAccount(null);
            //  클라이언트 상태 초기화
            setUser(null);
            setIsLoggedIn(false);
            // 브라우저 저장소나 쿠키 수동 삭제
            document.cookie = "loginType=; path=/; max-age=0; SameSite=Lax";
            document.cookie = "role=; path=/; max-age=0; SameSite=Lax";
            document.cookie = "isLoggedIn=; path=/; max-age=0; SameSite=Lax";
            // 로그인 페이지로 강제 이동 (필요시)
            router.push('/view/LOGIN_PAGE');
        }
    }, [router]);
    // * 권한 체크 함수
    const checkAccess = useCallback((allowedRoles?: string | string[]) => {
        // 제한이 없으면 누구나 접근 가능
        if (!allowedRoles || (Array.isArray(allowedRoles) && allowedRoles.length === 0)) return true;

        //  현재 유저의 역할 확인 (없으면 GUEST)
        const userRole = user?.role || 'GUEST';

        //  배열로 변환해서 포함 여부 확인
        const rolesArray = Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles];
        return rolesArray.includes(userRole);
    }, [user]);

    const checkLoginStatus = async () => {
        try {
            let res = await api.get('/api/auth/me');

            // The browser removes an expired access cookie. In that case /me
            // looks anonymous even when a valid HttpOnly refresh cookie exists.
            if (!res.data.isLoggedIn) {
                try {
                    await refreshSession();
                    res = await api.get('/api/auth/me');
                } catch {
                    // A real guest has no refresh cookie.
                }
            }

            prepareTravelAccount(res.data.isLoggedIn ? String(res.data.userSqno ?? res.data.userId ?? '') || null : null);
            setUser(res.data);
            setIsLoggedIn(res.data.isLoggedIn);
        } catch (err) {
            prepareTravelAccount(null);
            setUser(null);
            setIsLoggedIn(false);

        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => {
        checkLoginStatus();
    }, []);

    // OAuth returns to My or Main. Resume the selected screen after /me proves
    // the session is ready; incomplete registration keeps its existing flow.
    useEffect(() => {
        if (isLoading || !isLoggedIn || !user?.role || user.role === 'ROLE_GUEST') return;
        if (!['/', '/view/MY_PAGE', '/view/MAIN_PAGE'].includes(window.location.pathname)) return;
        const destination = consumeLoginReturn();
        if (destination && destination !== window.location.pathname) router.replace(destination);
    }, [isLoading, isLoggedIn, user?.role, router]);

    useEffect(() => {
        if (!isLoggedIn) return;

        // Refresh before the one-hour access token expires. The backend also
        // rotates the refresh token, extending an active session.
        const intervalId = window.setInterval(() => {
            void refreshSession().catch(() => undefined);
        }, 50 * 60 * 1000);

        return () => window.clearInterval(intervalId);
    }, [isLoggedIn]);

    // RBAC: 카카오 로그인 후 ROLE_GUEST이면 추가 정보 입력 페이지로 리다이렉트 (2026-03-01 추가)
    useEffect(() => {
        if (!isLoading && user?.role === 'ROLE_GUEST') {
            const currentPath = window.location.pathname;
            // 이미 추가 정보 입력 페이지에 있으면 리다이렉트하지 않음 (무한 루프 방지)
            if (currentPath !== '/view/ADDITIONAL_INFO_PAGE') {
                const videoReturn = safeVideoReturn(currentPath + window.location.search);
                if (videoReturn) rememberLoginReturn(videoReturn);
                // console.log('ROLE_GUEST 감지: 추가 정보 입력 페이지로 리다이렉트');
                router.push('/view/ADDITIONAL_INFO_PAGE');
            }
        }
    }, [isLoading, user, router]);

    // FCM 푸시 알림 설정 (로그인 되었을 때만)
    useEffect(() => {
        if (!isLoggedIn) return;

        let cancelled = false;

        const setupMessaging = async () => {
            const token = await requestForToken();
            if (!token || cancelled) return;

            // Never print push/auth tokens. The future API call may send it over
            // HTTPS, but browser and server logs must remain token-free.
            // TODO: 백엔드 API 연동 시 주석 해제
            // api.post('/api/users/fcm-token', { token }).catch(console.error);

            // 화면을 보고 있을 때(Foreground) 알림 수신
            const setupMessageListener = async () => {
                try {
                    const payload: any = await onMessageListener();
                    if (cancelled) return;
                    console.log("포그라운드 알림 수신: ", payload);
                    // 브라우저 알림이나 Toast UI로 대체 가능
                    alert(`[새 알림] ${payload?.notification?.title}\n${payload?.notification?.body}`);
                    // 리스너 재귀 등록 (한 번 받으면 끝나는 Promise 구조이므로)
                    void setupMessageListener();
                } catch (err) {
                    if (!cancelled) console.warn('Foreground 메시지 리스너 오류: ', err);
                }
            };
            void setupMessageListener();
        };

        void setupMessaging();
        return () => {
            cancelled = true;
        };
    }, [isLoggedIn]);

    return (

        <AuthContext.Provider value={{
            user, isLoggedIn, isLoading, updateUser: setUser, markSessionExpired, login, logout,
            checkAccess
        }}>
            {children}
        </AuthContext.Provider>
    );
}

export const useAuth = () => {
    const context = useContext(AuthContext);
    if (!context) throw new Error("useAuth는 AuthProvider 안에서 사용.");
    return context;
};
