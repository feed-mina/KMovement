'use client';

import { useEffect, useState } from 'react';
import type { ScreenControllerProps } from '@/components/screens/types';
import { MotionButton } from '@/components/motion/KrideMotion';
import { CLAIM_STATUS_LABEL, claimPromotion, isPromotionLive, markClaimUsed, PROMOTIONS, readClaims, type Promotion, type PromotionClaim } from '@/lib/ads/promotions';
import { seoulToday } from '@/lib/travel/savedCourse';
import { trackEvent } from '@/lib/analytics/dataLayer';

type Tab = 'available' | 'used' | 'samples';
const TABS: { id: Tab; label: string }[] = [
    { id: 'available', label: '사용 가능' }, { id: 'used', label: '사용 완료' }, { id: 'samples', label: '샘플 신청' },
];

/** 혜택함 (프로토타입 05, 새 화면 /view/BENEFITS). */
export default function BenefitsScreen(_props: ScreenControllerProps) {
    const [tab, setTab] = useState<Tab>('available');
    const [claims, setClaims] = useState<PromotionClaim[]>([]);
    const [today, setToday] = useState('');
    useEffect(() => { queueMicrotask(() => { setClaims(readClaims()); setToday(seoulToday()); }); }, []);

    const claimOf = (p: Promotion) => claims.find((c) => c.promotionId === p.id);
    const coupons = PROMOTIONS.filter((p) => p.kind === 'COUPON');
    const samples = PROMOTIONS.filter((p) => p.kind === 'SAMPLE');
    const couponCount = coupons.filter((p) => claimOf(p)?.status === 'ISSUED').length;
    const sampleCount = samples.filter((p) => claimOf(p)).length;

    const list = tab === 'available'
        ? coupons.filter((p) => isPromotionLive(p, today) && claimOf(p)?.status !== 'USED')
        : tab === 'used'
            ? coupons.filter((p) => claimOf(p)?.status === 'USED')
            : samples.filter((p) => isPromotionLive(p, today) || claimOf(p));

    const claim = (p: Promotion) => {
        const c = claimPromotion(p);
        setClaims(readClaims());
        trackEvent('promotion_claim', { promotion_id: p.id, kind: p.kind });
        return c;
    };

    return (
        <div className="page-wrap benefits">
            <header className="trip-live__head">
                <div>
                    <span className="trip-live__eyebrow">혜택함</span>
                    <h1>혜택함</h1>
                    <p>쿠폰 {couponCount} · 샘플 {sampleCount}</p>
                </div>
            </header>
            <div className="trip-filters" role="group" aria-label="혜택 종류">
                {TABS.map((t) => (
                    <MotionButton key={t.id} type="button" className="route-chip" aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>{t.label}</MotionButton>
                ))}
            </div>

            {list.length === 0 ? (
                <div className="benefits__empty" role="status">
                    <strong>{PROMOTIONS.length === 0 ? '아직 진행 중인 혜택이 없어요' : '이 칸에 표시할 혜택이 없어요'}</strong>
                    <p>제휴 매장의 쿠폰과 여행 샘플이 열리면 여기에 모여요. 받은 쿠폰은 매장에서 이 화면을 보여 주면 돼요.</p>
                </div>
            ) : (
                <ul className="benefits__list">
                    {list.map((p) => {
                        const c = claimOf(p);
                        return (
                            <li key={p.id} className={`benefit-card${c?.status === 'USED' ? ' benefit-card--used' : ''}`}>
                                <span className="benefit-card__value">{p.benefit}</span>
                                <div>
                                    <strong>{p.title}</strong>
                                    <small>{p.partnerName} · ~{p.endsAt.slice(5)} · {p.howToUse}</small>
                                </div>
                                {c ? <span className="benefit-card__state">{CLAIM_STATUS_LABEL[c.status]}</span> : (
                                    <MotionButton type="button" className="trip-btn trip-btn--primary" onClick={() => claim(p)}>{p.kind === 'COUPON' ? '쿠폰 받기' : '샘플 신청'}</MotionButton>
                                )}
                                {c?.status === 'ISSUED' && (
                                    <MotionButton type="button" className="trip-btn" onClick={() => setClaims(markClaimUsed(p.id))}>매장에서 사용했어요</MotionButton>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}
            <p className="trip-live__note">받은 쿠폰과 신청 내역은 지금 이 브라우저에만 보관돼요. 남은 수량은 혜택 서버가 열리면 함께 보여 드려요.</p>
        </div>
    );
}
