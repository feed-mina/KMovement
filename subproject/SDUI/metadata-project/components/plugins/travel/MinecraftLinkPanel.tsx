'use client';

import { useEffect, useRef, useState } from 'react';
import { fetchMinecraftLink, issueMinecraftCode, unlinkMinecraft, type MinecraftLinkStatus } from '@/lib/blocks/minecraftLink';

const TIME = new Intl.DateTimeFormat('ko-KR', { hour: 'numeric', minute: '2-digit' });

/**
 * 도감 화면의 "마인크래프트 연결" 칸 (마인크래프트 연결 M2). 로그인한 사람에게만 그린다.
 * 서버가 아직 열지 않았다고 답하거나(open=false) 상태를 못 읽으면 아무것도 그리지 않는다.
 */
export default function MinecraftLinkPanel() {
    const [status, setStatus] = useState<MinecraftLinkStatus | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const alive = useRef(true);

    useEffect(() => {
        alive.current = true;
        fetchMinecraftLink().then((next) => { if (alive.current) setStatus(next); }, () => undefined);
        return () => { alive.current = false; };
    }, []);

    if (!status?.open) return null;

    const run = async (action: () => Promise<MinecraftLinkStatus>, failed: string) => {
        if (busy) return;
        setBusy(true); setError('');
        try {
            const next = await action();
            if (alive.current) setStatus(next);
        } catch {
            if (alive.current) setError(failed);
        } finally {
            if (alive.current) setBusy(false);
        }
    };
    const refresh = () => run(fetchMinecraftLink, '상태를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.');
    const issue = () => run(issueMinecraftCode, '연결 코드를 받지 못했어요. 잠시 후 다시 시도해 주세요.');
    const unlink = () => run(unlinkMinecraft, '연결을 끊지 못했어요. 잠시 후 다시 시도해 주세요.');

    return (
        <section className="block-book__set minecraft-link" aria-labelledby="minecraft-link-title">
            <div className="block-book__set-head">
                <div>
                    <h2 id="minecraft-link-title">마인크래프트 연결</h2>
                    <p>KRIDE 마인크래프트 서버(자바 에디션)에서 내 블록을 세울 수 있어요. 마인크래프트 공식 서비스가 아니에요.</p>
                </div>
                {status.linked && <strong>연결됨</strong>}
            </div>

            {status.linked && <p role="status">게임 계정 <b>{status.playerName}</b> 에 연결돼 있어요. 서버에 접속하면 받은 블록과 사진 블록이 내 자리에 세워져요.</p>}

            {status.code ? (
                <div className="minecraft-link__code">
                    <p>게임에서 아래 코드를 입력하세요. {status.codeExpiresAtMs ? `${TIME.format(status.codeExpiresAtMs)}까지 쓸 수 있어요.` : ''}</p>
                    <output aria-label="연결 코드">{status.code}</output>
                    <ol>
                        <li>마인크래프트 자바 에디션으로 {status.serverAddress ? <b>{status.serverAddress}</b> : 'KRIDE 서버'}에 접속해요.</li>
                        <li>채팅 창에 <code>/kride {status.code}</code> 를 입력해요.</li>
                        <li>아래 &quot;연결됐는지 확인&quot;을 눌러요.</li>
                    </ol>
                </div>
            ) : !status.linked && <p>연결 코드를 받아 게임에서 입력하면 이 계정과 게임 계정이 이어져요. 코드는 10분 동안 한 번만 쓸 수 있어요.</p>}

            {error && <p className="block-photo__error" role="alert">{error}</p>}

            <div className="block-book__actions">
                <button type="button" className="trip-btn trip-btn--primary" disabled={busy} onClick={issue}>
                    {status.code ? '코드 새로 받기' : status.linked ? '다른 게임 계정으로 바꾸기' : '연결 코드 받기'}
                </button>
                {status.code && <button type="button" className="trip-btn" disabled={busy} onClick={refresh}>연결됐는지 확인</button>}
                {(status.linked || status.code) && <button type="button" className="trip-btn" disabled={busy} onClick={unlink}>연결 끊기</button>}
            </div>
        </section>
    );
}
