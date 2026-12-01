/**
 * 광고·안내 자리 (여행 운영 가이드 2단계).
 * 자리마다 한 번에 1개만 나온다. 기간(startsAt~endsAt) 밖이거나 enabled=false 면 안 나온다.
 *
 * - kind 'HOUSE'  : KRIDE 자체 기능 안내. 표시 글자 "KRIDE 추천".
 * - kind 'PARTNER': 제휴 광고. 표시 글자 "광고". slotId 가 있으면 노출·클릭을
 *                   기존 제휴 노출 칸 기록 주소(POST /api/v1/b2b/slots/{slotId}/events)로 보낸다.
 *                   그 칸이 관리자 화면에서 '켜짐(ACTIVE)'이고 시작 시각이 지났을 때만 서버가 기록한다.
 *
 * 관리자가 /admin/ads 에서 켠 광고는 서버(GET /api/v1/travel/ads?placement=, V131)에서 받아 아래 안내보다 먼저 보여 준다.
 * 서버 광고가 없거나 서버가 응답하지 않으면 아래 자체 안내(AD_CREATIVES)를 쓴다.
 */
export const AD_PLACEMENTS = ['MAIN_TOP_BANNER', 'MAIN_POPUP', 'EXPLORE_LIST', 'POI_DETAIL_BOTTOM', 'COURSE_NEAR'] as const;
export type AdPlacement = (typeof AD_PLACEMENTS)[number];

export const PLACEMENT_LABEL: Record<AdPlacement, string> = {
    MAIN_TOP_BANNER: '메인 상단 배너',
    MAIN_POPUP: '메인 팝업',
    EXPLORE_LIST: '탐색 목록 칸',
    POI_DETAIL_BOTTOM: '장소 상세 아래',
    COURSE_NEAR: '코스 결과 근처',
};

export type AdKind = 'HOUSE' | 'PARTNER';
export type AdType = 'COURSE' | 'BANNER' | 'POPUP';

export interface AdCreative {
    id: string;
    kind: AdKind;
    adType: AdType;
    placement: AdPlacement;
    title: string;
    body: string;
    href: string;
    cta: string;
    /** ISO 날짜. 없으면 기간 제한 없음. */
    startsAt?: string;
    endsAt?: string;
    enabled: boolean;
    /** 숫자가 클수록 먼저. */
    priority: number;
    /** 제휴 노출 칸 번호 (b2b_exposure_slot.slot_id). */
    slotId?: number;
    icon?: string;
}

export const AD_CREATIVES: AdCreative[] = [
    {
        id: 'house-saved-course', kind: 'HOUSE', adType: 'BANNER', placement: 'MAIN_TOP_BANNER',
        title: '♥ 저장한 장소로 하루 코스 만들기', body: '탐색에서 하트를 누른 곳을 가까운 순서로 잇고, 영업시간과 부딪히면 알려 드려요.',
        href: '/view/TOUR_EXPLORE?category=HOLY', cta: '장소 고르러 가기', enabled: true, priority: 10, icon: '♥',
    },
    {
        id: 'house-trip-live', kind: 'HOUSE', adType: 'POPUP', placement: 'MAIN_POPUP',
        title: '새 기능 · 여행 중 모드', body: '여행 당일 다음 장소와 비·웨이팅·임시 휴무 대체 장소를 한 화면에서 볼 수 있어요.',
        href: '/view/TRIP_LIVE', cta: '자세히 보기', startsAt: '2026-12-01', endsAt: '2026-12-31', enabled: true, priority: 10, icon: '🧭',
    },
    {
        id: 'house-kpop-guide', kind: 'HOUSE', adType: 'COURSE', placement: 'EXPLORE_LIST',
        title: 'K-POP 성지 권역 코스', body: '지역별 성지를 권역으로 묶은 동선과 체크리스트를 확인해 보세요.',
        href: '/travel/kpop', cta: '코스 보기', enabled: true, priority: 10, icon: '🎤',
    },
    {
        id: 'house-ai-course', kind: 'HOUSE', adType: 'COURSE', placement: 'POI_DETAIL_BOTTOM',
        title: '이 근처로 하루 코스 받기', body: '지역·목적·날짜를 고르면 영업시간에 맞춘 코스를 만들어 드려요.',
        href: '/view/ROUTE_PLANNER', cta: '코스 만들기', enabled: true, priority: 10, icon: '🗺',
    },
    {
        id: 'house-food-guide', kind: 'HOUSE', adType: 'COURSE', placement: 'COURSE_NEAR',
        title: '코스 근처 맛집 가이드', body: '17개 시·도의 시장·골목·카페를 지역별로 모았어요.',
        href: '/travel/food', cta: '맛집 가이드', enabled: true, priority: 10, icon: '🍜',
    },
];

export function isAdLive(ad: AdCreative, today: string): boolean {
    if (!ad.enabled) return false;
    if (ad.startsAt && today < ad.startsAt) return false;
    if (ad.endsAt && today > ad.endsAt) return false;
    return true;
}

/** 자리에 지금 나올 광고 1개. 제휴 광고가 안내보다 먼저, 그다음 priority 순. */
export function pickAd(placement: AdPlacement, today: string, creatives: AdCreative[] = AD_CREATIVES): AdCreative | undefined {
    return creatives
        .filter((ad) => ad.placement === placement && isAdLive(ad, today))
        .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'PARTNER' ? -1 : 1) || b.priority - a.priority)[0];
}

/** 서버 광고 한 줄(TravelOpsDtos.LiveAd). */
export interface ServerAd {
    slotId: number; placement: AdPlacement; adType: AdType | null; title: string; body?: string | null; cta?: string | null;
    href: string; imageUrl?: string | null; advertiser?: string | null; priority: number;
}

/** 광고주가 KRIDE 이면 자체 안내("KRIDE 추천"), 아니면 제휴 광고("광고")로 표시한다. */
export function fromServerAd(ad: ServerAd): AdCreative {
    return {
        id: `slot-${ad.slotId}`,
        kind: (ad.advertiser ?? '').trim().toUpperCase() === 'KRIDE' ? 'HOUSE' : 'PARTNER',
        adType: ad.adType ?? (ad.placement === 'MAIN_POPUP' ? 'POPUP' : 'BANNER'),
        placement: ad.placement,
        title: ad.title,
        body: ad.body ?? '',
        href: ad.href,
        cta: ad.cta ?? '자세히 보기',
        enabled: true,
        priority: ad.priority,
        slotId: ad.slotId,
    };
}

export function adLabel(ad: AdCreative): string {
    return ad.kind === 'PARTNER' ? '광고' : 'KRIDE 추천';
}
