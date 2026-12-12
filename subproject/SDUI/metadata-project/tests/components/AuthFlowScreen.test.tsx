import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import AuthFlowScreen from '@/components/screens/AuthFlowScreen';

const replace = jest.fn();
const push = jest.fn();
const login = jest.fn();
const logout = jest.fn().mockResolvedValue(undefined);
const apiPost = jest.fn();
const apiGet = jest.fn();
let query = '';

let authState: any = {
    user: null,
    isLoggedIn: false,
    isLoading: false,
    login,
    logout,
};

jest.mock('next/navigation', () => ({
    useRouter: () => ({ replace, push }),
    useSearchParams: () => new URLSearchParams(query),
}));

jest.mock('@/context/AuthContext', () => ({
    useAuth: () => authState,
}));

jest.mock('@/services/axios', () => ({
    __esModule: true,
    default: {
        post: (...args: any[]) => apiPost(...args),
        get: (...args: any[]) => apiGet(...args),
    },
}));

describe('F7 auth flow screen', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        query = '';
        sessionStorage.clear();
        global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ data: { totalCount: 3 } }) }) as any;
        authState = {
            user: null,
            isLoggedIn: false,
            isLoading: false,
            login,
            logout,
        };
    });

    it('logs in with a full email, refreshes /me, and opens the profile', async () => {
        const currentUser = {
            isLoggedIn: true,
            email: 'mina@example.com',
            userId: 'mina',
            socialType: 'N',
            role: 'ROLE_USER',
        };
        apiPost.mockResolvedValueOnce({ status: 200 });
        apiGet.mockResolvedValueOnce({ data: currentUser });

        render(<AuthFlowScreen screenId="LOGIN_PAGE" refId={null} />);
        // 벤치마킹 H8: 이메일 폼은 "또는" 아래에 접혀 있다
        expect(screen.queryByLabelText('이메일')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: '이메일로 로그인' }));
        fireEvent.change(screen.getByLabelText('이메일'), { target: { value: 'mina@example.com' } });
        fireEvent.change(screen.getByLabelText('비밀번호'), { target: { value: 'safe-password' } });
        fireEvent.click(screen.getByRole('button', { name: '로그인' }));

        await waitFor(() => expect(apiPost).toHaveBeenCalledWith(
            '/api/auth/login',
            { user_email: 'mina@example.com', user_pw: 'safe-password' },
            { headers: { 'X-Platform': 'web' } },
        ));
        expect(apiGet).toHaveBeenCalledWith('/api/auth/me');
        expect(login).toHaveBeenCalledWith(currentUser);
        expect(replace).toHaveBeenCalledWith('/view/MY_PAGE');
    });

    it('shows profile data and clears the session through logout', async () => {
        authState = {
            user: {
                isLoggedIn: true,
                email: 'mina@example.com',
                userId: 'mina',
                socialType: 'K',
                role: 'ROLE_USER',
            },
            isLoggedIn: true,
            isLoading: false,
            login,
            logout,
        };

        render(<AuthFlowScreen screenId="MY_PAGE" refId={null} />);
        expect(screen.getByText('mina@example.com')).toBeVisible();
        expect(screen.getByText('카카오')).toBeVisible();
        fireEvent.click(screen.getByRole('button', { name: '내 목록 보기' }));
        expect(push).toHaveBeenCalledWith('/view/KPOP_SAVED_ITEMS');

        // 벤치마킹 G5: 파괴적 행동은 확인 1단계를 거친다
        fireEvent.click(screen.getByRole('button', { name: '로그아웃' }));
        expect(logout).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: '네, 로그아웃' }));
        await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
    });
});

describe('MY_PAGE hierarchy (benchmark G5)', () => {
    it('shows avatar header, saved-count tiles and keeps logout out of the primary colour', async () => {
        authState = {
            user: { isLoggedIn: true, email: 'mina@example.com', userId: 'mina', socialType: 'K', role: 'ROLE_USER' },
            isLoggedIn: true, isLoading: false, login, logout,
        };
        render(<AuthFlowScreen screenId="MY_PAGE" refId={null} />);
        expect(screen.getByRole('heading', { name: 'mina' })).toBeInTheDocument();
        expect(await screen.findByRole('button', { name: '저장한 아티스트 3개 보기' })).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: '저장한 이벤트 3개 보기' }));
        expect(push).toHaveBeenCalledWith('/view/KPOP_SAVED_ITEMS?kind=events&page=1');
        expect(screen.getByRole('button', { name: '로그아웃' })).not.toHaveClass('primary');
    });

    it('hides the 오늘의 약속 시간 menu row for now (display:none)', async () => {
        authState = {
            user: { isLoggedIn: true, email: 'mina@example.com', userId: 'mina', socialType: 'K', role: 'ROLE_USER' },
            isLoggedIn: true, isLoading: false, login, logout,
        };
        render(<AuthFlowScreen screenId="MY_PAGE" refId={null} />);
        const menu = screen.getByRole('navigation', { name: '설정' });
        expect(within(menu).queryByRole('button', { name: /오늘의 약속 시간/ })).toBeNull();
        expect(within(menu).getByRole('button', { name: /내 목록 보기/ })).toBeInTheDocument();
        expect(within(menu).getByRole('button', { name: /홈으로/ })).toBeInTheDocument();
        const hiddenRow = menu.querySelector('button[hidden].kride-entry-hidden');
        expect(hiddenRow).toHaveTextContent('오늘의 약속 시간');
    });

    it('explains a failed logout and lets the user retry', async () => {
        logout.mockRejectedValueOnce(new Error('network'));
        authState = {
            user: { isLoggedIn: true, email: 'mina@example.com', userId: 'mina', socialType: 'N', role: 'ROLE_USER' },
            isLoggedIn: true, isLoading: false, login, logout,
        };
        render(<AuthFlowScreen screenId="MY_PAGE" refId={null} />);
        fireEvent.click(screen.getByRole('button', { name: '로그아웃' }));
        fireEvent.click(screen.getByRole('button', { name: '네, 로그아웃' }));
        expect(await screen.findByRole('alert')).toHaveTextContent('로그아웃하지 못했어요');
        expect(screen.getByRole('button', { name: '다시 시도' })).toBeEnabled();
    });
});

// 벤치마킹 H8: 카카오 최상단 · 돌아갈 곳 한 줄 · 회원가입 링크 · 개발 문구 없음
describe('LOGIN_PAGE hierarchy (benchmark H8)', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        sessionStorage.clear();
        authState = { user: null, isLoggedIn: false, isLoading: false, login, logout };
    });

    it('puts the Kakao button first, remembers the return address and starts the Kakao flow', () => {
        query = 'returnTo=' + encodeURIComponent('/view/KPOP_EVENTS?scope=mine');
        const { container } = render(<AuthFlowScreen screenId="LOGIN_PAGE" refId={null} />);
        const buttons = container.querySelectorAll('button');
        expect(buttons[0]).toHaveTextContent('카카오로 시작하기');
        expect(buttons[0].querySelector('svg')).not.toBeNull();
        expect(container.querySelector('.auth-flow-button.primary')).toBeNull();
        expect(screen.getByText(/로그인하면/)).toHaveTextContent('팬 일정으로 돌아가고');
        expect(screen.getByRole('link', { name: '회원가입' })).toHaveAttribute('href', '/view/REGISTER_PAGE?returnTo=' + encodeURIComponent('/view/KPOP_EVENTS?scope=mine'));
        expect(screen.queryByText(/인증 토큰/)).toBeNull();

        fireEvent.click(buttons[0]);
        expect(window.location.assign).toHaveBeenCalledWith('/api/kakao/authorize?state=web');
        expect(JSON.parse(sessionStorage.getItem('kride.login-return') || '{}').path).toBe('/view/KPOP_EVENTS?scope=mine');
    });

    it('falls back to generic copy for an unknown return screen and keeps the form open after an error', async () => {
        query = 'returnTo=' + encodeURIComponent('/view/SOMETHING_NEW');
        apiPost.mockRejectedValueOnce({ response: { status: 401 } });
        render(<AuthFlowScreen screenId="LOGIN_PAGE" refId={null} />);
        expect(screen.getByText(/로그인하면/)).toHaveTextContent('보던 화면으로 돌아가고');
        fireEvent.click(screen.getByRole('button', { name: '이메일로 로그인' }));
        expect(screen.getByLabelText('이메일')).toHaveFocus();
        fireEvent.change(screen.getByLabelText('이메일'), { target: { value: 'mina@example.com' } });
        fireEvent.change(screen.getByLabelText('비밀번호'), { target: { value: 'wrong' } });
        fireEvent.click(screen.getByRole('button', { name: '로그인' }));
        expect(await screen.findByRole('alert')).toHaveTextContent('이메일 또는 비밀번호');
        expect(screen.getByLabelText('이메일')).toBeInTheDocument();
    });

    it('links to account recovery under the login button and inside the failed-login message', async () => {
        apiPost.mockRejectedValue({ response: { status: 400 } });
        render(<AuthFlowScreen screenId="LOGIN_PAGE" refId={null} />);
        expect(screen.getByRole('link', { name: '비밀번호를 잊으셨나요?' })).toHaveAttribute('href', '/view/FIND_ACCOUNT_PAGE');
        fireEvent.click(screen.getByRole('button', { name: '이메일로 로그인' }));
        fireEvent.change(screen.getByLabelText('이메일'), { target: { value: 'mina@example.com' } });
        fireEvent.change(screen.getByLabelText('비밀번호'), { target: { value: 'wrong-password' } });
        fireEvent.click(screen.getByRole('button', { name: '로그인' }));
        const alert = await screen.findByRole('alert');
        expect(alert).toHaveTextContent('이메일 또는 비밀번호를 다시 확인해 주세요.');
        expect(screen.getByRole('link', { name: '비밀번호 재설정' }))
            .toHaveAttribute('href', '/view/FIND_ACCOUNT_PAGE?email=mina%40example.com');
    });
});
