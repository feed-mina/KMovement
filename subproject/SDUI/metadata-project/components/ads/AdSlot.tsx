'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { type AdCreative, type AdPlacement, adLabel, fromServerAd, pickAd, type ServerAd } from '@/lib/ads/placements';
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

/** 서버 광고 칸(slotId)이면 제휴 노출 칸 기록 주소로 노출·클릭을 보낸다. 실패해도 화면은 그대로. */
export function recordAdEvent(ad: AdCreative, eventType: 'IMPRESSION' | 'CLICK'): void {
    const params = { ad_id: ad.id, placement: ad.placement, ad_kind: ad.kind };
    trackEvent(eventType === 'IMPRESSION' ? 'ad_impression' : 'ad_click', params);
    if (!ad.slotId) return;
    void fetch(`/api/v1/b2b/slots/${ad.slotId}/events`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventType, sessionKey: sessionKey() }),
        keepalive: true,
    }).catch(() => undefined);
}

const SERVER_TTL_MS = 60_000;

/** 서버 답이 광고 모양이 아니면(빈 자리·다른 응답) 자체 안내로 넘긴다. */
function isServerAd(value: Partial<ServerAd> | null | undefined): value is ServerAd {
    return Boolean(value && typeof value.slotId === 'number' && typeof value.title === 'string' && typeof value.href === 'string'
        && typeof value.placement === 'string');
}
const serverAds = new Map<AdPlacement, { at: number; ad: Promise<AdCreative | null> }>();

/** 자리에 관리자가 켠 서버 광고. 1분 동안은 같은 답을 다시 쓴다. 실패하면 null(자체 안내로). */
export function fetchServerAd(placement: AdPlacement): Promise<AdCreative | null> {
    const cached = serverAds.get(placement);
    if (cached && Date.now() - cached.at < SERVER_TTL_MS) return cached.ad;
    const ad = Promise.resolve()
        .then(() => fetch(`/api/v1/travel/ads?placement=${placement}`, { cache: 'no-store' }))
        .then((res) => (res?.ok ? res.json() : null))
        .then((body: { data?: Partial<ServerAd> | null } | null) => (isServerAd(body?.data) ? fromServerAd(body.data) : null))
        .catch(() => null);
    serverAds.set(placement, { at: Date.now(), ad });
    return ad;
}

export function clearServerAdCache(): void { serverAds.clear(); }

export function useAd(placement: AdPlacement): AdCreative | undefined {
    const [today, setToday] = useState<string | null>(null);
    const [server, setServer] = useState<{ placement: AdPlacement; ad: AdCreative | null } | null>(null);
    useEffect(() => { queueMicrotask(() => setToday(seoulToday())); }, []);
    useEffect(() => {
        let alive = true;
        void fetchServerAd(placement).then((ad) => { if (alive) setServer({ placement, ad }); });
        return () => { alive = false; };
    }, [placement]);
    return useMemo(() => {
        // 서버 답을 받기 전에는 아무것도 그리지 않는다(자체 안내가 잠깐 보였다 바뀌며 노출이 두 번 세지지 않게).
        if (!today || server?.placement !== placement) return undefined;
        return server.ad ?? pickAd(placement, today);
    }, [placement, today, server]);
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
