'use client';

import Link from 'next/link';
import { useCallback, useContext, useEffect, useState } from 'react';
import type { ScreenControllerProps } from '@/components/screens/types';
import { MotionButton } from '@/components/motion/KrideMotion';
import { AuthContext } from '@/context/AuthContext';
import { useTravelIdentity } from '@/lib/travel/useTravelAccountSync';
import { CLAIM_STATUS_LABEL, isPromotionLive, remainingLabel, type Promotion, type PromotionClaim } from '@/lib/ads/promotions';
import { seoulToday } from '@/lib/travel/savedCourse';
import { TravelApiError, travelRequest } from '@/lib/travel/travelApi';
import { trackEvent } from '@/lib/analytics/dataLayer';

type Tab = 'available' | 'used' | 'samples';
const TABS: { id: Tab; label: string }[] = [
    { id: 'available', label: '사용 가능' }, { id: 'used', label: '사용 완료' }, { id: 'samples', label: '샘플 신청' },
];

/** 혜택함 (프로토타입 05, /view/BENEFITS). 혜택 목록·남은 수량·받은 내역은 서버(V131)에서 읽는다. */
export default function BenefitsScreen(_props: ScreenControllerProps) {
    const identity = useTravelIdentity();
    if (identity === 'loading') return <p role="status">로그인 상태를 확인하는 중…</p>;
    return <BenefitsScreenContent key={identity} {..._props} />;
}
function BenefitsScreenContent(_props: ScreenControllerProps) {
    const auth = useContext(AuthContext);
    const signedIn = Boolean(auth?.isLoggedIn && !auth.isLoading);
    const account = signedIn ? String(auth?.user?.userSqno ?? '') : '';
    const [privateReady, setPrivateReady] = useState(false);
    const [tab, setTab] = useState<Tab>('available');
    const [promotions, setPromotions] = useState<Promotion[] | null>(null);
    const [claims, setClaims] = useState<PromotionClaim[]>([]);
    const [loadError, setLoadError] = useState(false);
    const [notice, setNotice] = useState<string | null>(null);
    const [busy, setBusy] = useState<number | null>(null);
    const [today, setToday] = useState('');

    const load = useCallback(async () => {
        try {
            const list = await travelRequest<Promotion[]>('/api/v1/travel/promotions');
            setPromotions(list ?? []);
            if (signedIn) {
                const headers = { 'X-Kride-Travel-Account': account };
                if (!account) throw new Error('Account identity unavailable');
                const status = await travelRequest<{ protocol: number }>('/api/v1/travel/me/sync-status', { headers });
                if (status?.protocol !== 2) throw new Error('Travel server upgrade required');
                const mine = await travelRequest<PromotionClaim[]>('/api/v1/travel/me/promotion-claims', { headers });
                setClaims(mine ?? []);
                setPrivateReady(true);
            } else { setClaims([]); setPrivateReady(false); }
            setLoadError(false);
        } catch {
            setPrivateReady(false); setClaims([]);
            setPromotions((current) => current ?? []);
            setLoadError(true);
        }
    }, [signedIn, account]);

    useEffect(() => {
        queueMicrotask(() => setToday(seoulToday()));
        if (auth?.isLoading) return;
        queueMicrotask(() => { void load(); });
    }, [auth?.isLoading, load]);

    const all = promotions ?? [];
    const claimOf = (p: Promotion) => claims.find((c) => c.promotionId === p.id);
    const coupons = all.filter((p) => p.kind === 'COUPON');
    const samples = all.filter((p) => p.kind === 'SAMPLE');
    const couponCount = coupons.filter((p) => claimOf(p)?.status === 'ISSUED').length;
    const sampleCount = samples.filter((p) => claimOf(p)).length;

    const list = tab === 'available'
        ? coupons.filter((p) => (!today || isPromotionLive(p, today)) && claimOf(p)?.status !== 'USED')
        : tab === 'used'
            ? coupons.filter((p) => claimOf(p)?.status === 'USED')
            : samples;

    const claim = async (p: Promotion) => {
        if (!signedIn) { setNotice('혜택을 받으려면 로그인해 주세요.'); return; }
        if (!privateReady) { setNotice('계정 혜택 연결을 확인할 수 없어요. 다시 접속해 주세요.'); return; }
        setBusy(p.id);
        setNotice(null);
        try {
            await travelRequest<PromotionClaim>(`/api/v1/travel/promotions/${p.id}/claim`, { method: 'POST', headers: { 'X-Kride-Travel-Account': account } });
            trackEvent('promotion_claim', { promotion_id: String(p.id), kind: p.kind });
            setNotice(p.kind === 'COUPON' ? '쿠폰을 받았어요. 매장에서 이 화면을 보여 주세요.' : '샘플을 신청했어요. 확인되면 상태가 바뀌어요.');
        } catch (error) {
            setNotice(error instanceof TravelApiError && error.status === 409
                ? (error.message && error.message !== '409' ? error.message : '이미 받았거나 수량이 모두 나갔어요.')
                : '지금은 받을 수 없어요. 잠시 뒤 다시 시도해 주세요.');
        } finally {
            setBusy(null);
            await load();
        }
    };

    const markUsed = async (p: Promotion) => {
        if (!privateReady) return;
        setBusy(p.id);
        try {
            await travelRequest<PromotionClaim>(`/api/v1/travel/me/promotion-claims/${p.id}/use`, { method: 'POST', headers: { 'X-Kride-Travel-Account': account } });
        } catch {
            setNotice('사용 표시를 못 했어요. 잠시 뒤 다시 시도해 주세요.');
        } finally {
            setBusy(null);
            await load();
        }
    };

    const returnTo = encodeURIComponent('/view/BENEFITS');

    return (
        <div className="page-wrap benefits">
            <header className="trip-live__head">
                <div>
                    <span className="trip-live__eyebrow">혜택함</span>
                    <h1>혜택함</h1>
                    <p>{signedIn ? `쿠폰 ${couponCount} · 샘플 ${sampleCount}` : '로그인하면 받은 혜택이 여기에 모여요'}</p>
                </div>
            </header>
            <div className="trip-filters" role="group" aria-label="혜택 종류">
                {TABS.map((t) => (
                    <MotionButton key={t.id} type="button" className="route-chip" aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>{t.label}</MotionButton>
                ))}
            </div>

            {notice && (
                <p className="benefits__notice" role="status">
                    {notice}
                    {!signedIn && <> <Link href={`/view/LOGIN_PAGE?returnTo=${returnTo}`}>로그인하고 돌아오기</Link></>}
                </p>
            )}

            {promotions === null ? (
                <p role="status">혜택을 불러오는 중…</p>
            ) : list.length === 0 ? (
                <div className="benefits__empty" role="status">
                    <strong>{loadError ? '혜택 목록을 불러오지 못했어요' : all.length === 0 ? '아직 진행 중인 혜택이 없어요' : '이 칸에 표시할 혜택이 없어요'}</strong>
                    <p>제휴 매장의 쿠폰과 여행 샘플이 열리면 여기에 모여요. 받은 쿠폰은 매장에서 이 화면을 보여 주면 돼요.</p>
                </div>
            ) : (
                <ul className="benefits__list">
                    {list.map((p) => {
                        const c = claimOf(p);
                        const soldOut = p.remainingQty <= 0;
                        return (
                            <li key={p.id} className={`benefit-card${c?.status === 'USED' ? ' benefit-card--used' : ''}`}>
                                <span className="benefit-card__value">{p.benefit}</span>
                                <div>
                                    <strong>{p.title}</strong>
                                    <small>{p.partnerName} · ~{p.endsAt.slice(5)} · {remainingLabel(p)}{p.howToUse ? ` · ${p.howToUse}` : ''}</small>
                                </div>
                                {c ? <span className="benefit-card__state">{CLAIM_STATUS_LABEL[c.status]}</span> : (
                                    <MotionButton type="button" className="trip-btn trip-btn--primary" disabled={soldOut || busy === p.id} onClick={() => void claim(p)}>
                                        {soldOut ? '마감' : p.kind === 'COUPON' ? '쿠폰 받기' : '샘플 신청'}
                                    </MotionButton>
                                )}
                                {c?.status === 'ISSUED' && (
                                    <MotionButton type="button" className="trip-btn" disabled={busy === p.id} onClick={() => void markUsed(p)}>매장에서 사용했어요</MotionButton>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}
            <p className="trip-live__note">받은 쿠폰과 신청 내역은 내 계정에 저장돼요. 한 사람이 혜택마다 한 번 받을 수 있어요.</p>
        </div>
    );
}
