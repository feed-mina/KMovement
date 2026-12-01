/**
 * 쿠폰·샘플 프로모션 (여행 운영 가이드 5단계).
 * 서버 표(promotion, promotion_claim)가 아직 없다. 실제 제휴 혜택이 정해지기 전에는 목록을 비워 둔다
 * — 없는 혜택을 화면에 띄우지 않기 위해서다.
 * 남은 수량은 여러 사람이 함께 받는 값이라 브라우저에서 셀 수 없다. 서버 표가 생기면
 * "남은 수량 > 0 일 때만 1 빼기"를 한 문장으로 처리하는 주소에서 받는다.
 */
export type PromotionKind = 'COUPON' | 'SAMPLE';
export type ClaimStatus = 'ISSUED' | 'USED' | 'REQUESTED' | 'APPROVED' | 'SHIPPED' | 'REJECTED';

export interface Promotion {
    id: string;
    kind: PromotionKind;
    title: string;
    partnerName: string;
    benefit: string;
    startsAt: string;
    endsAt: string;
    totalQty: number;
    howToUse: string;
}

export interface PromotionClaim {
    promotionId: string;
    status: ClaimStatus;
    claimedAt: number;
    usedAt?: number;
}

export const PROMOTIONS: Promotion[] = [];

export const CLAIMS_KEY = 'kride:promotion-claims.v1';

export const CLAIM_STATUS_LABEL: Record<ClaimStatus, string> = {
    ISSUED: '사용 가능',
    USED: '사용 완료',
    REQUESTED: '처리 중',
    APPROVED: '발송 준비',
    SHIPPED: '발송 완료',
    REJECTED: '반려',
};

export function readClaims(): PromotionClaim[] {
    try {
        const raw = window.localStorage.getItem(CLAIMS_KEY);
        const claims = raw ? JSON.parse(raw) : [];
        return Array.isArray(claims) ? claims : [];
    } catch {
        return [];
    }
}

function writeClaims(claims: PromotionClaim[]): void {
    try { window.localStorage.setItem(CLAIMS_KEY, JSON.stringify(claims)); } catch { /* noop */ }
}

/** 한 사람 한 프로모션 1번. 이미 받았으면 기존 내역을 돌려준다. */
export function claimPromotion(promotion: Promotion, now = Date.now()): PromotionClaim {
    const claims = readClaims();
    const existing = claims.find((c) => c.promotionId === promotion.id);
    if (existing) return existing;
    const claim: PromotionClaim = { promotionId: promotion.id, status: promotion.kind === 'COUPON' ? 'ISSUED' : 'REQUESTED', claimedAt: now };
    writeClaims([...claims, claim]);
    return claim;
}

export function markClaimUsed(promotionId: string, now = Date.now()): PromotionClaim[] {
    const claims = readClaims().map((c) => (c.promotionId === promotionId && c.status === 'ISSUED' ? { ...c, status: 'USED' as const, usedAt: now } : c));
    writeClaims(claims);
    return claims;
}

export function isPromotionLive(p: Promotion, today: string): boolean {
    return p.startsAt <= today && today <= p.endsAt;
}
