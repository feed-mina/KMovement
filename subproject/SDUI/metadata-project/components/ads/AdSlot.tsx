'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { type AdCreative, type AdPlacement, adLabel, pickAd } from '@/lib/ads/placements';
import { seoulToday } from '@/lib/travel/savedCourse';
import { trackEvent } from '@/lib/analytics/dataLayer';

const SESSION_KEY = 'kride:ad-session';
const SEEN_KEY = 'kride:ad-seen';

function sessionKey(): string {
    try {
        let key = window.sessionStorage.getItem(SESSION_KEY);
        if (!key) {
            key = `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
            window.sessionStorage.setItem(SESSION_KEY, key);
        }
        return key;
    } catch {
        return 'no-session';
    }
}

/** 같은 사람 같은 칸 노출은 세션당 1번만 센다 (가이드 2단계). */
function firstImpression(adId: string): boolean {
    try {
        const seen = new Set<string>(JSON.parse(window.sessionStorage.getItem(SEEN_KEY) ?? '[]'));
        if (seen.has(adId)) return false;
        seen.add(adId);
        window.sessionStorage.setItem(SEEN_KEY, JSON.stringify([...seen]));
        return true;
    } catch {
        return true;
    }
}

/** 제휴 광고면 기존 제휴 노출 칸 기록 주소로 노출·클릭을 보낸다. 실패해도 화면은 그대로. */
export function recordAdEvent(ad: AdCreative, eventType: 'IMPRESSION' | 'CLICK'): void {
    const params = { ad_id: ad.id, placement: ad.placement, ad_kind: ad.kind };
    trackEvent(eventType === 'IMPRESSION' ? 'ad_impression' : 'ad_click', params);
    if (ad.kind !== 'PARTNER' || !ad.slotId) return;
    void fetch(`/api/v1/b2b/slots/${ad.slotId}/events`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventType, sessionKey: sessionKey() }),
        keepalive: true,
    }).catch(() => undefined);
}

export function useAd(placement: AdPlacement): AdCreative | undefined {
    const [today, setToday] = useState<string | null>(null);
    useEffect(() => { queueMicrotask(() => setToday(seoulToday())); }, []);
    return useMemo(() => (today ? pickAd(placement, today) : undefined), [placement, today]);
}

function isExternal(href: string): boolean {
    return /^https?:\/\//.test(href);
}

/** 광고·안내 칸 하나. 자리에 켜진 광고가 없으면 아무것도 그리지 않는다. */
export default function AdSlot({ placement, className = '', compact = false }: { placement: AdPlacement; className?: string; compact?: boolean }) {
    const ad = useAd(placement);
    useEffect(() => {
        if (ad && firstImpression(ad.id)) recordAdEvent(ad, 'IMPRESSION');
    }, [ad]);
    if (!ad) return null;
    const content = (
        <>
            <span className="kride-ad__label">{adLabel(ad)}</span>
            {ad.icon && <span className="kride-ad__icon" aria-hidden="true">{ad.icon}</span>}
            <span className="kride-ad__text">
                <strong>{ad.title}</strong>
                {!compact && <span>{ad.body}</span>}
            </span>
            <span className="kride-ad__cta">{ad.cta} →</span>
        </>
    );
    const props = {
        className: `kride-ad kride-ad--${ad.adType.toLowerCase()} kride-ad--${ad.kind.toLowerCase()} ${className}`.trim(),
        'data-placement': placement,
        onClick: () => recordAdEvent(ad, 'CLICK'),
    };
    return isExternal(ad.href)
        ? <a {...props} href={ad.href} target="_blank" rel="noopener noreferrer sponsored">{content}</a>
        : <Link {...props} href={ad.href}>{content}</Link>;
}
