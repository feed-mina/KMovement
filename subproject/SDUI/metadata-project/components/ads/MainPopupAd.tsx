'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { adLabel } from '@/lib/ads/placements';
import { seoulToday } from '@/lib/travel/savedCourse';
import { recordAdEvent, useAd } from './AdSlot';

const HIDE_KEY = 'kride:main-popup-hidden';

/** 메인 팝업 (가이드 06). "오늘 하루 안 보기"는 서울 날짜 기준으로 그날만 숨긴다. */
export default function MainPopupAd() {
    const ad = useAd('MAIN_POPUP');
    const [open, setOpen] = useState(false);
    const titleId = useId();
    const closeRef = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        if (!ad) return;
        let hiddenUntil: string | null = null;
        try { hiddenUntil = window.localStorage.getItem(HIDE_KEY); } catch { /* noop */ }
        if (hiddenUntil === `${ad.id}:${seoulToday()}`) return;
        try { if (window.sessionStorage.getItem(`${HIDE_KEY}:${ad.id}`)) return; } catch { /* noop */ }
        queueMicrotask(() => setOpen(true));
        recordAdEvent(ad, 'IMPRESSION');
    }, [ad]);

    useEffect(() => {
        if (!open) return;
        closeRef.current?.focus();
        const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [open]);

    if (!ad || !open) return null;
    const close = () => {
        try { window.sessionStorage.setItem(`${HIDE_KEY}:${ad.id}`, '1'); } catch { /* noop */ }
        setOpen(false);
    };
    const hideToday = () => {
        try { window.localStorage.setItem(HIDE_KEY, `${ad.id}:${seoulToday()}`); } catch { /* noop */ }
        setOpen(false);
    };
    return (
        <div className="kride-popup" role="dialog" aria-modal="true" aria-labelledby={titleId} onClick={close}>
            <div className="kride-popup__card" onClick={(event) => event.stopPropagation()}>
                <span className="kride-ad__label">{adLabel(ad)}</span>
                {ad.icon && <div className="kride-popup__icon" aria-hidden="true">{ad.icon}</div>}
                <h2 id={titleId}>{ad.title}</h2>
                <p>{ad.body}</p>
                {ad.endsAt && <p className="kride-popup__period">{ad.startsAt ?? ''}{ad.startsAt ? ' ~ ' : '~ '}{ad.endsAt}</p>}
                <div className="kride-popup__actions">
                    <button type="button" onClick={hideToday}>오늘 하루 안 보기</button>
                    <Link href={ad.href} onClick={() => { recordAdEvent(ad, 'CLICK'); close(); }}>{ad.cta}</Link>
                </div>
                <button ref={closeRef} type="button" className="kride-popup__close" aria-label="닫기" onClick={close}>✕</button>
            </div>
        </div>
    );
}
