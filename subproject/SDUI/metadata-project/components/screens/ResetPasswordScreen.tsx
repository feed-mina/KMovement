'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import api from '@/services/axios';

type Phase = 'checking' | 'form' | 'done' | 'expired';

export function passwordChecks(value: string, confirm: string) {
    return {
        length: value.length >= 8,
        mix: /[A-Za-z]/.test(value) && /\d/.test(value),
        same: value.length > 0 && value === confirm,
    };
}

/**
 * 메일 링크로 들어오는 새 비밀번호 설정 화면 (2026-11-29).
 * 처음 열 때 링크가 살아 있는지 확인하고, 주소창의 token 은 바로 지운다.
 */
export default function ResetPasswordScreen() {
    const search = useSearchParams();
    const tokenRef = useRef<string>(search.get('token') || '');
    const [phase, setPhase] = useState<Phase>('checking');
    const [maskedEmail, setMaskedEmail] = useState('');
    const [password, setPassword] = useState('');
    const [confirm, setConfirm] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        const token = tokenRef.current;
        if (typeof window !== 'undefined' && window.location.search.includes('token=')) {
            window.history.replaceState(null, '', window.location.pathname);
        }
        if (!token) {
            setPhase('expired');
            return;
        }
        let alive = true;
        api.get('/api/auth/password-reset/validate', { params: { token } })
            .then((response) => {
                if (!alive) return;
                setMaskedEmail(response.data?.maskedEmail || '');
                setPhase('form');
            })
            .catch(() => alive && setPhase('expired'));
        return () => { alive = false; };
    }, []);

    const checks = passwordChecks(password, confirm);
    const ready = checks.length && checks.mix && checks.same;

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!ready || busy) return;
        setBusy(true);
        setError('');
        try {
            await api.post('/api/auth/password-reset/confirm', {
                token: tokenRef.current,
                newPassword: password,
                checkNewPassword: confirm,
            });
            setPhase('done');
        } catch (requestError: any) {
            const status = requestError?.response?.status;
            if (status === 410) {
                setPhase('expired');
            } else {
                setError(requestError?.response?.data?.message || '비밀번호를 바꾸지 못했어요. 잠시 뒤 다시 시도해 주세요.');
            }
        } finally {
            setBusy(false);
        }
    }

    return (
        <main className="auth-flow-page" aria-labelledby="reset-title">
            <section className="auth-flow-card auth-find">
                {phase === 'checking' && <p role="status">링크를 확인하는 중…</p>}

                {phase === 'form' && (
                    <>
                        <header className="auth-flow-heading">
                            <h1 id="reset-title">새 비밀번호 만들기</h1>
                            {maskedEmail && <p>{maskedEmail} 계정</p>}
                        </header>
                        <form className="auth-flow-form" onSubmit={submit} aria-label="새 비밀번호 설정">
                            <label className="auth-flow-field">
                                새 비밀번호
                                <input type="password" autoComplete="new-password" value={password}
                                    onChange={(event) => setPassword(event.target.value)} required />
                            </label>
                            <ul className="auth-find-rules" aria-label="비밀번호 규칙">
                                <li className={checks.length ? 'is-ok' : ''}>8자 이상</li>
                                <li className={checks.mix ? 'is-ok' : ''}>영문과 숫자 섞기</li>
                            </ul>
                            <label className="auth-flow-field">
                                새 비밀번호 확인
                                <input type="password" autoComplete="new-password" value={confirm}
                                    onChange={(event) => setConfirm(event.target.value)} required />
                            </label>
                            <ul className="auth-find-rules">
                                <li className={checks.same ? 'is-ok' : ''}>두 칸이 같아요</li>
                            </ul>
                            {error && <p className="auth-flow-error" role="alert">{error}</p>}
                            <button className="auth-flow-button primary" type="submit" disabled={!ready || busy}>
                                {busy ? '바꾸는 중…' : '비밀번호 바꾸기'}
                            </button>
                        </form>
                    </>
                )}

                {phase === 'done' && (
                    <>
                        <div className="auth-find-icon is-ok" aria-hidden="true">✓</div>
                        <header className="auth-flow-heading auth-find-center">
                            <h1 id="reset-title">비밀번호를 바꿨어요</h1>
                            <p role="status">보안을 위해 다른 기기에서는 모두 로그아웃됐어요. 새 비밀번호로 로그인해 주세요.</p>
                        </header>
                        <Link className="auth-flow-button primary" href="/view/LOGIN_PAGE">로그인하러 가기</Link>
                    </>
                )}

                {phase === 'expired' && (
                    <>
                        <div className="auth-find-icon is-bad" aria-hidden="true">!</div>
                        <header className="auth-flow-heading auth-find-center">
                            <h1 id="reset-title">링크가 만료됐어요</h1>
                            <p>30분이 지났거나 이미 쓴 링크예요. 다시 받아 주세요.</p>
                        </header>
                        <Link className="auth-flow-button primary" href="/view/FIND_ACCOUNT_PAGE">재설정 링크 다시 받기</Link>
                    </>
                )}
            </section>
        </main>
    );
}
