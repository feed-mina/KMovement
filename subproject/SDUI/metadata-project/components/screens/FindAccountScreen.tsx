'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import api from '@/services/axios';

type Step = 'choose' | 'request' | 'sent' | 'email-help';

const RESEND_SECONDS = 60;

/**
 * 계정 찾기 (2026-11-29).
 * 아이디가 곧 이메일이라 핵심은 비밀번호 재설정이다. 가입 여부를 캐 볼 수 없도록
 * 메일을 보낸 뒤 화면은 언제나 같은 문구를 보여 준다.
 */
export default function FindAccountScreen() {
    const search = useSearchParams();
    const initialEmail = search.get('email') || '';
    const [step, setStep] = useState<Step>(initialEmail ? 'request' : 'choose');
    const [email, setEmail] = useState(initialEmail);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [wait, setWait] = useState(0);
    const pending = useRef(false);

    useEffect(() => {
        if (wait <= 0) return;
        const timer = setTimeout(() => setWait((value) => value - 1), 1000);
        return () => clearTimeout(timer);
    }, [wait]);

    async function send() {
        if (pending.current) return;
        const trimmed = email.trim();
        if (!trimmed) return;
        pending.current = true;
        setBusy(true);
        setError('');
        try {
            await api.post('/api/auth/password-reset/request', { email: trimmed });
            setStep('sent');
            setWait(RESEND_SECONDS);
        } catch (requestError: any) {
            setError(requestError?.response?.status === 429
                ? '요청이 너무 많아요. 잠시 뒤 다시 시도해 주세요.'
                : '메일을 보내지 못했어요. 잠시 뒤 다시 시도해 주세요.');
        } finally {
            pending.current = false;
            setBusy(false);
        }
    }

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        void send();
    }

    return (
        <main className="auth-flow-page" aria-labelledby="find-account-title">
            <section className="auth-flow-card auth-find">
                {step === 'choose' && (
                    <>
                        <header className="auth-flow-heading">
                            <h1 id="find-account-title">로그인 정보를 잊으셨나요?</h1>
                            <p>어떤 걸 찾을지 골라 주세요.</p>
                        </header>
                        <button type="button" className="auth-find-choice" onClick={() => setStep('request')}>
                            <b>비밀번호를 잊었어요</b>
                            <span>가입한 이메일로 재설정 링크를 보내 드려요</span>
                        </button>
                        <button type="button" className="auth-find-choice" onClick={() => setStep('email-help')}>
                            <b>어떤 이메일로 가입했는지 모르겠어요</b>
                            <span>가입 이메일을 찾는 방법을 알려 드려요</span>
                        </button>
                        <p className="auth-find-hint">카카오로 가입했다면 비밀번호가 없어요. 로그인 화면에서 <b>카카오로 시작하기</b>를 눌러 주세요.</p>
                        <Link className="auth-flow-textlink" href="/view/LOGIN_PAGE">← 로그인으로</Link>
                    </>
                )}

                {step === 'request' && (
                    <>
                        <header className="auth-flow-heading">
                            <h1 id="find-account-title">비밀번호 재설정</h1>
                            <p>가입한 이메일을 적어 주세요. 재설정 링크를 보내 드려요.</p>
                        </header>
                        <form className="auth-flow-form" onSubmit={submit} aria-label="비밀번호 재설정 요청">
                            <label className="auth-flow-field">
                                이메일
                                <input type="email" name="email" autoComplete="username" value={email}
                                    onChange={(event) => setEmail(event.target.value)} required />
                            </label>
                            {error && <p className="auth-flow-error" role="alert">{error}</p>}
                            <button className="auth-flow-button primary" type="submit" disabled={busy || !email.trim()}>
                                {busy ? '보내는 중…' : '재설정 링크 받기'}
                            </button>
                        </form>
                        <button type="button" className="auth-flow-textlink" onClick={() => setStep('choose')}>← 뒤로</button>
                    </>
                )}

                {step === 'sent' && (
                    <>
                        <div className="auth-find-icon" aria-hidden="true">✉️</div>
                        <header className="auth-flow-heading auth-find-center">
                            <h1 id="find-account-title">메일함을 확인해 주세요</h1>
                            <p role="status">
                                가입된 이메일이라면 <b>{email.trim()}</b>으로 재설정 링크를 보냈어요.
                                링크는 <b>30분</b> 동안 한 번만 쓸 수 있어요.
                            </p>
                        </header>
                        <p className="auth-find-hint">메일이 안 보이면 스팸함도 확인해 주세요. 카카오로 가입한 계정이면 &quot;카카오로 로그인하세요&quot; 안내 메일이 가요.</p>
                        {error && <p className="auth-flow-error" role="alert">{error}</p>}
                        <button type="button" className="auth-flow-button ghost" disabled={busy || wait > 0} onClick={() => void send()}>
                            {wait > 0 ? `다시 보내기 (${wait}초 뒤)` : '다시 보내기'}
                        </button>
                        <Link className="auth-flow-button secondary" href="/view/LOGIN_PAGE">로그인으로</Link>
                    </>
                )}

                {step === 'email-help' && (
                    <>
                        <header className="auth-flow-heading">
                            <h1 id="find-account-title">가입한 이메일 찾기</h1>
                            <p>이렇게 찾아 보세요.</p>
                        </header>
                        <ol className="auth-find-steps">
                            <li>자주 쓰는 메일함에서 <b>K-Ride</b> 또는 <b>이메일 인증 코드</b>를 검색해 보세요. 가입할 때 인증 메일이 간 주소가 가입 이메일이에요.</li>
                            <li>카카오로 가입했다면 이메일 없이 <b>카카오로 시작하기</b>로 들어갈 수 있어요.</li>
                            <li>그래도 모르겠다면 생각나는 이메일로 비밀번호 재설정을 요청해 보세요. 가입된 주소에만 메일이 가요.</li>
                        </ol>
                        <button type="button" className="auth-flow-button primary" onClick={() => setStep('request')}>비밀번호 재설정 요청하기</button>
                        <button type="button" className="auth-flow-textlink" onClick={() => setStep('choose')}>← 뒤로</button>
                    </>
                )}
            </section>
        </main>
    );
}
