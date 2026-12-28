import { authFetch } from '@kride/core';

/**
 * 혜택함의 서버 호출. 웹 metadata-project/lib/ads/promotions.ts + BenefitsScreen.tsx 와 같은 주소, 같은 규칙이다.
 * 혜택은 관리자가 등록한 것만 나온다. 한 사람이 혜택마다 한 번 받는다(서버가 지킨다).
 */
export type Promotion = {
  id: number;
  kind: 'COUPON' | 'SAMPLE';
  title: string;
  partnerName: string;
  benefit: string;
  howToUse?: string | null;
  startsAt: string;
  endsAt: string;
  remainingQty: number;
};
export type ClaimStatus = 'ISSUED' | 'USED' | 'REQUESTED' | 'APPROVED' | 'SHIPPED' | 'REJECTED';
export type Claim = { claimId: number; promotionId: number; status: ClaimStatus };

export const CLAIM_LABEL: Record<ClaimStatus, string> = {
  ISSUED: '사용 가능',
  USED: '사용 완료',
  REQUESTED: '신청 확인 중',
  APPROVED: '발송 준비',
  SHIPPED: '발송 완료',
  REJECTED: '반려',
};

export type BenefitTab = 'available' | 'used' | 'samples';

/** What each tab lists, as on the web. */
export const benefitsOf = (tab: BenefitTab, promotions: Promotion[], claims: Claim[], today: string): Promotion[] => {
  const statusOf = (p: Promotion) => claims.find((c) => c.promotionId === p.id)?.status;
  if (tab === 'samples') return promotions.filter((p) => p.kind === 'SAMPLE');
  const coupons = promotions.filter((p) => p.kind === 'COUPON');
  if (tab === 'used') return coupons.filter((p) => statusOf(p) === 'USED');
  return coupons.filter((p) => p.startsAt <= today && today <= p.endsAt && statusOf(p) !== 'USED');
};

export const remainingLabel = (p: Promotion) => (p.remainingQty <= 0 ? '마감' : `남은 ${p.remainingQty.toLocaleString('ko-KR')}개`);

export class BenefitRefused extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const TIMEOUT_MS = 15_000;

const call = async <T,>(url: string, account: string | null, method = 'GET'): Promise<T> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await (account ? authFetch : fetch)(url, {
      method,
      signal: controller.signal,
      // The server refuses the call when the login belongs to another member.
      ...(account ? { headers: { 'X-Kride-Travel-Account': account } } : {}),
    });
    const body = await response.json().catch(() => null);
    if (!response.ok) throw new BenefitRefused(response.status, String(body?.message ?? ''));
    return body?.data as T;
  } finally {
    clearTimeout(timer);
  }
};

const list = async <T,>(url: string, account: string | null): Promise<T[]> => {
  const data = await call<T[]>(url, account);
  if (!Array.isArray(data)) throw new Error('invalid list');
  return data;
};

const base = (apiBase: string) => `${apiBase}/api/v1/travel`;

/** Public: benefits open today. */
export const fetchPromotions = (apiBase: string) => list<Promotion>(`${base(apiBase)}/promotions`, null);

export const fetchClaims = (apiBase: string, account: string) => list<Claim>(`${base(apiBase)}/me/promotion-claims`, account);

export const claimBenefit = (apiBase: string, account: string, id: number) =>
  call<Claim>(`${base(apiBase)}/promotions/${id}/claim`, account, 'POST');

export const markCouponUsed = (apiBase: string, account: string, id: number) =>
  call<Claim>(`${base(apiBase)}/me/promotion-claims/${id}/use`, account, 'POST');
