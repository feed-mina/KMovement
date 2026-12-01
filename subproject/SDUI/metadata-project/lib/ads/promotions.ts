/**
 * 쿠폰·샘플 프로모션 (여행 운영 가이드 5단계). 서버 표 promotion·promotion_claim(V131).
 * - 목록: GET /api/v1/travel/promotions (공개, 켜짐·기간 안)
 * - 받기: POST /api/v1/travel/promotions/{id}/claim (로그인). 한 사람 1번, 남은 수량 > 0 일 때만 서버가 1 뺀다.
 *   쿠폰은 바로 ISSUED, 샘플은 REQUESTED → 관리자가 승인·발송·반려.
 * - 내 내역: GET /api/v1/travel/me/promotion-claims, 쿠폰 사용 표시: POST /api/v1/travel/me/promotion-claims/{id}/use
 * 실제 제휴 혜택은 관리자가 /admin/ads 프로모션 탭에서 등록한다. 등록 전에는 목록이 비어 있다(가짜 혜택 금지).
 */
export type PromotionKind = 'COUPON' | 'SAMPLE';
export type ClaimStatus = 'ISSUED' | 'USED' | 'REQUESTED' | 'APPROVED' | 'SHIPPED' | 'REJECTED';

export interface Promotion {
    id: number;
    kind: PromotionKind;
    title: string;
    partnerName: string;
    benefit: string;
    howToUse: string;
    startsAt: string;
    endsAt: string;
    totalQty: number;
    remainingQty: number;
    status: 'ACTIVE' | 'PAUSED';
}

export interface PromotionClaim {
    claimId: number;
    promotionId: number;
    status: ClaimStatus;
    claimedAt: string;
    processedAt?: string | null;
}

export const CLAIM_STATUS_LABEL: Record<ClaimStatus, string> = {
    ISSUED: '사용 가능',
    USED: '사용 완료',
    REQUESTED: '신청 확인 중',
    APPROVED: '발송 준비',
    SHIPPED: '발송 완료',
    REJECTED: '반려',
};

export function isPromotionLive(p: Pick<Promotion, 'startsAt' | 'endsAt'>, today: string): boolean {
    return p.startsAt <= today && today <= p.endsAt;
}

export function remainingLabel(p: Promotion): string {
    return p.remainingQty <= 0 ? '마감' : `남은 ${p.remainingQty.toLocaleString('ko-KR')}개`;
}
