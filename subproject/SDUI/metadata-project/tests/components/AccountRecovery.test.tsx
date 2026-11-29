import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import FindAccountScreen from '@/components/screens/FindAccountScreen';
import ResetPasswordScreen, { passwordChecks } from '@/components/screens/ResetPasswordScreen';

const apiPost = jest.fn();
const apiGet = jest.fn();
let query = '';

jest.mock('next/navigation', () => ({
    useRouter: () => ({ replace: jest.fn(), push: jest.fn() }),
    useSearchParams: () => new URLSearchParams(query),
}));

jest.mock('@/services/axios', () => ({
    __esModule: true,
    default: {
        post: (...args: any[]) => apiPost(...args),
        get: (...args: any[]) => apiGet(...args),
    },
}));

describe('account recovery', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        query = '';
    });

    it('starts with the two choices and the Kakao hint', () => {
        render(<FindAccountScreen />);
        expect(screen.getByRole('heading', { name: '로그인 정보를 잊으셨나요?' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /비밀번호를 잊었어요/ })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /어떤 이메일로 가입했는지/ })).toBeInTheDocument();
        expect(screen.getByText(/카카오로 가입했다면/)).toBeInTheDocument();
    });

    it('prefills the email from the login screen and always shows the same sent message', async () => {
        query = 'email=mina%40example.com';
        apiPost.mockResolvedValue({ status: 202 });
        render(<FindAccountScreen />);
        expect(screen.getByLabelText('이메일')).toHaveValue('mina@example.com');
        fireEvent.click(screen.getByRole('button', { name: '재설정 링크 받기' }));
        await waitFor(() => expect(screen.getByRole('heading', { name: '메일함을 확인해 주세요' })).toBeInTheDocument());
        expect(apiPost).toHaveBeenCalledWith('/api/auth/password-reset/request', { email: 'mina@example.com' });
        expect(screen.getByRole('status')).toHaveTextContent('가입된 이메일이라면');
        expect(screen.getByRole('button', { name: /다시 보내기/ })).toBeDisabled();
    });

    it('explains rate limiting', async () => {
        query = 'email=mina%40example.com';
        apiPost.mockRejectedValue({ response: { status: 429 } });
        render(<FindAccountScreen />);
        fireEvent.click(screen.getByRole('button', { name: '재설정 링크 받기' }));
        expect(await screen.findByRole('alert')).toHaveTextContent('요청이 너무 많아요');
    });

    it('checks password rules', () => {
        expect(passwordChecks('short1', 'short1')).toEqual({ length: false, mix: true, same: true });
        expect(passwordChecks('kride2026', 'kride2026')).toEqual({ length: true, mix: true, same: true });
        expect(passwordChecks('kride2026', 'kride2027').same).toBe(false);
    });

    it('sets a new password with a valid link', async () => {
        query = 'token=abc';
        apiGet.mockResolvedValue({ data: { maskedEmail: 'mi**@example.com' } });
        apiPost.mockResolvedValue({ status: 204 });
        render(<ResetPasswordScreen />);
        expect(await screen.findByText('mi**@example.com 계정')).toBeInTheDocument();
        expect(apiGet).toHaveBeenCalledWith('/api/auth/password-reset/validate', { params: { token: 'abc' } });
        const button = screen.getByRole('button', { name: '비밀번호 바꾸기' });
        expect(button).toBeDisabled();
        fireEvent.change(screen.getByLabelText('새 비밀번호'), { target: { value: 'kride2026' } });
        fireEvent.change(screen.getByLabelText('새 비밀번호 확인'), { target: { value: 'kride2026' } });
        expect(button).toBeEnabled();
        await act(async () => { fireEvent.click(button); });
        expect(apiPost).toHaveBeenCalledWith('/api/auth/password-reset/confirm', {
            token: 'abc', newPassword: 'kride2026', checkNewPassword: 'kride2026',
        });
        expect(screen.getByRole('heading', { name: '비밀번호를 바꿨어요' })).toBeInTheDocument();
        expect(screen.getByRole('link', { name: '로그인하러 가기' })).toHaveAttribute('href', '/view/LOGIN_PAGE');
    });

    it('shows the expired screen for a dead link', async () => {
        query = 'token=old';
        apiGet.mockRejectedValue({ response: { status: 410 } });
        render(<ResetPasswordScreen />);
        expect(await screen.findByRole('heading', { name: '링크가 만료됐어요' })).toBeInTheDocument();
        expect(screen.getByRole('link', { name: '재설정 링크 다시 받기' })).toHaveAttribute('href', '/view/FIND_ACCOUNT_PAGE');
    });

    it('shows the expired screen without a token', async () => {
        render(<ResetPasswordScreen />);
        expect(await screen.findByRole('heading', { name: '링크가 만료됐어요' })).toBeInTheDocument();
        expect(apiGet).not.toHaveBeenCalled();
    });
});
