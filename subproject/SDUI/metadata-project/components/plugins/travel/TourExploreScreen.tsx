'use client';

import { Fragment, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {AnimatePresence, motion, useAnimate} from 'framer-motion';
import {MotionButton, PastelBackdrop, useKrideReducedMotion} from '@/components/motion/KrideMotion';
import { useSearchParams } from 'next/navigation';
import type { ScreenControllerProps } from '@/components/screens/types';
import {
    fetchHolyContents,
    fetchHolyPois,
    fetchRestaurants,
    fetchTourAreas,
    fetchTourDistricts,
    fetchTourPois,
    HolyContentOption,
    TourPoi,
    TourRegion,
} from '@/services/tourApi';
import KakaoShareButton from '@/components/fields/kride/KakaoShareButton';
import PoiImage from '@/components/plugins/travel/PoiImage';
import TourPoiCard from '@/components/plugins/travel/TourPoiCard';
import VerificationBadge from '@/components/plugins/travel/VerificationBadge';
import TourExploreMap, {hasTourCoordinates, tourPoiKey} from '@/components/plugins/travel/TourExploreMap';
import Skeleton from '@/components/utils/Skeleton';
import KrideStatePanel from '@/components/fields/kride/atoms/KrideStatePanel';
import { trackEvent } from '@/lib/analytics/dataLayer';
import Link from 'next/link';
import AdSlot from '@/components/ads/AdSlot';
import { backfillSavedPlaces, forgetSavedPlace, readSavedPlaces, rememberSavedPlace, readSavedIds, writeSavedIds } from '@/lib/travel/savedPlaces';
import { pullSavedPlace, pushSavedPlace } from '@/lib/travel/accountSync';
import { useTravelAccountSync, useTravelIdentity } from '@/lib/travel/useTravelAccountSync';
import { BOOKING_LABEL, bookingLinks, recordBookingClick } from '@/lib/travel/booking';

// [탐색] 화면 컨트롤러 (여행 플러그인). TourAPI POI를 지역·카테고리·정렬로 탐색.
// Epic #74 · #85 · 성지 #78.

const CATEGORIES = [
    { id: 'HOLY', label: '성지' },
    // 성지 맛집(V92): 방영 씬 설명이 있는 식당·카페 촬영지 부분집합.
    // 일반 '맛집'(TourAPI 실시간)과 다른 큐레이션이다.
    { id: 'HOLY_FOOD', label: '성지 맛집' },
    { id: '39', label: '맛집' },
    { id: '12', label: '관광지' },
    { id: '14', label: '문화시설' },
] as const;
const DEFAULT_CATEGORY = '39';

/** 외부 랜딩이 넘긴 카테고리를 공개 칩 범위로 제한한다. */
export function resolveCategoryParam(value?: string | null): string {
    const category = value?.trim();
    if (!category) return DEFAULT_CATEGORY;
    return CATEGORIES.some((item) => item.id === category) ? category : DEFAULT_CATEGORY;
}

/** 성지 계열(공용 tour_poi 데이터) 카테고리 여부 — 작품 필터를 공유한다. */
const isHolyCategory = (category: string) => category === 'HOLY' || category === 'HOLY_FOOD';

/** 한 번에 그리는 카드 수. TourAPI 조회의 numOfRows(24)와 맞춘다. */
const PAGE_SIZE = 24;
/** lazy 를 끄고 우선순위를 올릴 카드 수 — 첫 화면에 실제로 보이는 만큼만. */
const EAGER_CARD_COUNT = 6;

// 서버(TourService.NATIONWIDE_AREAS)와 동일한 TourAPI 시/도 코드 체계.
// /areas 응답 실패 시에도 전국 성지(V90 시드)를 탐색할 수 있어야 한다.
const FALLBACK_AREAS: TourRegion[] = [
    { code: '1', name: '서울' }, { code: '2', name: '인천' },
    { code: '3', name: '대전' }, { code: '4', name: '대구' },
    { code: '5', name: '광주' }, { code: '6', name: '부산' },
    { code: '7', name: '울산' }, { code: '8', name: '세종' },
    { code: '31', name: '경기' }, { code: '32', name: '강원' },
    { code: '33', name: '충북' }, { code: '34', name: '충남' },
    { code: '35', name: '경북' }, { code: '36', name: '경남' },
    { code: '37', name: '전북' }, { code: '38', name: '전남' },
    { code: '39', name: '제주' },
];
const FALLBACK_SEOUL_DISTRICTS: TourRegion[] = [
    { code: '1', name: '강남구' }, { code: '2', name: '강동구' },
    { code: '3', name: '강북구' }, { code: '4', name: '강서구' },
    { code: '5', name: '관악구' }, { code: '6', name: '광진구' },
    { code: '7', name: '구로구' }, { code: '8', name: '금천구' },
    { code: '9', name: '노원구' }, { code: '10', name: '도봉구' },
    { code: '11', name: '동대문구' }, { code: '12', name: '동작구' },
    { code: '13', name: '마포구' }, { code: '14', name: '서대문구' },
    { code: '15', name: '서초구' }, { code: '16', name: '성동구' },
    { code: '17', name: '성북구' }, { code: '18', name: '송파구' },
    { code: '19', name: '양천구' }, { code: '20', name: '영등포구' },
    { code: '21', name: '용산구' }, { code: '22', name: '은평구' },
    { code: '23', name: '종로구' }, { code: '24', name: '중구' },
    { code: '25', name: '중랑구' },
];

const DEFAULT_AREA_CODE = '1';

/**
 * ?area= 로 들어온 시·도 코드를 검증한다.
 * 맛집 랜딩(/travel/food/{area})에서 지역을 물고 넘어올 때 쓴다.
 * 모르는 값·빈 값은 기본 지역으로 둔다 — 잘못된 코드로 빈 목록을 보여주지 않기 위해서다.
 */
export function resolveAreaParam(value?: string | null): string {
    const code = value?.trim();
    if (!code) return DEFAULT_AREA_CODE;
    return FALLBACK_AREAS.some((area) => area.code === code) ? code : DEFAULT_AREA_CODE;
}

const SORTS = [
    { code: 'A', label: '이름순' },
    { code: 'C', label: '최신순' },
] as const;

const CONTENT_CATEGORY_LABELS: Record<string, string> = {
    kpop: 'K-POP', drama: '드라마', movie: '영화', show: '예능',
};


function safeExternalUrl(url?: string): string | undefined {
    if (!url) return undefined;
    try {
        const parsed = new URL(url.trim());
        return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : undefined;
    } catch {
        return undefined;
    }
}

const RED = 'var(--semantic-accent, #E50914)';

function HorizontalFilterRail({
    label,
    busy,
    children,
}: {
    label: string;
    busy?: boolean;
    children: React.ReactNode;
}) {
    const reducedMotion = useKrideReducedMotion();
    const scrollRef = useRef<HTMLDivElement>(null);
    const [scrollState, setScrollState] = useState({ left: false, right: false });

    const updateScrollState = useCallback(() => {
        const rail = scrollRef.current;
        if (!rail) return;
        const maxScrollLeft = rail.scrollWidth - rail.clientWidth;
        setScrollState({
            left: rail.scrollLeft > 2,
            right: maxScrollLeft - rail.scrollLeft > 2,
        });
    }, []);

    useEffect(() => {
        const rail = scrollRef.current;
        if (!rail) return;
        const frame = requestAnimationFrame(updateScrollState);
        const resizeObserver = typeof ResizeObserver === 'undefined'
            ? null
            : new ResizeObserver(updateScrollState);
        resizeObserver?.observe(rail);
        rail.addEventListener('scroll', updateScrollState, { passive: true });
        return () => {
            cancelAnimationFrame(frame);
            resizeObserver?.disconnect();
            rail.removeEventListener('scroll', updateScrollState);
        };
    }, [children, updateScrollState]);

    const move = (direction: -1 | 1) => {
        const rail = scrollRef.current;
        if (!rail) return;
        rail.scrollBy({
            left: direction * Math.max(rail.clientWidth * 0.72, 220),
            behavior: reducedMotion ? 'auto' : 'smooth',
        });
    };

    return (
        <div className="tour-filter-rail">
            <MotionButton
                type="button"
                className="tour-filter-rail__control"
                aria-label={`${label} 이전 항목`}
                disabled={!scrollState.left}
                onClick={() => move(-1)}
            >
                <span aria-hidden="true">‹</span>
            </MotionButton>
            <div
                ref={scrollRef}
                role="group"
                aria-label={label}
                aria-busy={busy}
                className="tour-filter-rail__scroll"
            >
                {children}
            </div>
            <MotionButton
                type="button"
                className="tour-filter-rail__control"
                aria-label={`${label} 다음 항목`}
                disabled={!scrollState.right}
                onClick={() => move(1)}
            >
                <span aria-hidden="true">›</span>
            </MotionButton>
        </div>
    );
}

export default function TourExploreScreen(_props: ScreenControllerProps) {
    const identity = useTravelIdentity();
    if (identity === 'loading') return <p role="status">로그인 상태를 확인하는 중…</p>;
    return <TourExploreScreenContent key={identity} {..._props} />;
}
function TourExploreScreenContent(_props: ScreenControllerProps) {
    const reducedMotion = useKrideReducedMotion();
    const categoryIndicatorId = useId();
    const searchParams = useSearchParams();
    const [category, setCategory] = useState(() => resolveCategoryParam(searchParams?.get('category')));
    // 진입 시점의 URL 조건을 읽고, 이후 변경은 아래 history 동기화 effect 가 URL 에 다시 쓴다 (벤치마킹 H4).
    const [areaCode, setAreaCode] = useState(() => resolveAreaParam(searchParams?.get('area')));
    const [sigungu, setSigungu] = useState(() => searchParams?.get('sigungu')?.trim() ?? '');
    const [areas, setAreas] = useState<TourRegion[]>(FALLBACK_AREAS);
    const [districts, setDistricts] = useState<TourRegion[]>(FALLBACK_SEOUL_DISTRICTS);
    const [regionsLoading, setRegionsLoading] = useState(true);
    const [regionError, setRegionError] = useState<string | null>(null);
    const [areaError, setAreaError] = useState<string | null>(null);
    const [regionAttempt, setRegionAttempt] = useState(0);
    const [placesAttempt, setPlacesAttempt] = useState(0);
    const [contentAttempt, setContentAttempt] = useState(0);
    const resultEpoch = useRef(0);
    const [arrange, setArrange] = useState(() => (searchParams?.get('arrange') === 'C' ? 'C' : 'A'));
    const [placeQuery, setPlaceQuery] = useState(() => searchParams?.get('q') ?? '');
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [selectedMapId, setSelectedMapId] = useState<string | null>(null);
    const [mobileView, setMobileView] = useState<'list' | 'map'>('list');
    // 휴대폰에서 목록 ↔ 지도를 바꾸면 새로 보이는 쪽이 옆에서 미끄러져 들어온다 (지도는 오른쪽, 목록은 왼쪽).
    const [resultsScope, animateResults] = useAnimate<HTMLDivElement>();
    const previousMobileView = useRef(mobileView);
    useEffect(() => {
        if (previousMobileView.current === mobileView) return;
        previousMobileView.current = mobileView;
        if (reducedMotion || !resultsScope.current || !window.matchMedia?.('(max-width: 767px)').matches) return;
        const pane = resultsScope.current.querySelector(mobileView === 'map' ? '.tour-results-map' : '.tour-results-list');
        if (!pane) return;
        const controls = animateResults(pane, {x: [mobileView === 'map' ? 28 : -28, 0], opacity: [0, 1]}, {duration: 0.22, ease: 'easeOut'});
        return () => controls.stop();
    }, [mobileView, reducedMotion, animateResults, resultsScope]);
    const selectFromMap = useCallback((id: string) => {
        setSelectedMapId(id);
        setMobileView('list');
        requestAnimationFrame(() => {
            const card = document.getElementById(`tour-card-${encodeURIComponent(id)}`);
            card?.scrollIntoView?.({block: 'nearest', behavior: reducedMotion ? 'auto' : 'smooth'});
            card?.focus({preventScroll: true});
        });
    }, [reducedMotion]);
    const filtersId = useId();
    const [pois, setPois] = useState<TourPoi[]>([]);
    // 성지는 서버가 최대 300건(TourService.HOLY_MAX_RESULTS)을 한 번에 내려준다.
    // 전부 펼치면 카드 300장과 사진 300장이 한꺼번에 붙는다. 화면에는 끊어서 그린다.
    const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
    const [restaurantPage, setRestaurantPage] = useState(1);
    const [restaurantHasMore, setRestaurantHasMore] = useState(false);
    const [loadingMore, setLoadingMore] = useState(false);
    const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    // 작품/아티스트 성지 필터 (V91): 검색어 → 자동완성 → 선택 칩.
    const [contentQuery, setContentQuery] = useState('');
    const [contentOptions, setContentOptions] = useState<HolyContentOption[]>([]);
    const [contentError, setContentError] = useState<string | null>(null);
    const [selectedContent, setSelectedContent] = useState<HolyContentOption | null>(null);
    const [selected, setSelected] = useState<TourPoi | null>(null);
    const [saved, setSaved] = useState<Set<string>>(new Set());
    /** ♥ 중 이름·좌표가 있어 코스로 보낼 수 있는 장소 수. */
    const [courseReadyCount, setCourseReadyCount] = useState(0);
    const accountSync = useTravelAccountSync();
    const dialogTitleId = useId();
    const dialogRef = useRef<HTMLDivElement>(null);
    const closeButtonRef = useRef<HTMLButtonElement>(null);
    const returnFocusRef = useRef<HTMLElement | null>(null);
    const selectedAreaName = areas.find((area) => area.code === areaCode)?.name ?? '선택 지역';
    // 전국 성지 시드(V90)는 시·군·구 코드가 없어 이름(주소 매칭)으로 거른다.
    const selectedSigunguName = sigungu
        ? districts.find((district) => district.code === sigungu)?.name ?? ''
        : '';

    const closePlace = useCallback(() => {
        const returnFocusTarget = returnFocusRef.current;
        setSelected(null);
        queueMicrotask(() => {
            if (returnFocusTarget?.isConnected) returnFocusTarget.focus();
        });
    }, []);

    useEffect(() => {
        let alive = true;
        queueMicrotask(() => {
            if (!alive) return;
            try {
                setSaved(new Set<string>(readSavedIds()));
            } catch { /* noop */ }
            setCourseReadyCount(readSavedPlaces().length);
        });
        return () => { alive = false; };
        // 계정과 맞춘 뒤(version 증가) 하트 목록을 다시 읽는다.
    }, [accountSync.version]);

    useEffect(() => {
        let alive = true;
        const loadAreas = async () => {
            setAreaError(null);
            try {
                const list = await fetchTourAreas();
                if (alive && list.length > 0) setAreas(list);
            } catch {
                if (alive) setAreaError('지역 목록을 새로 불러오지 못해 기본 지역을 표시해요.');
            }
        };
        void loadAreas();
        return () => { alive = false; };
    }, [regionAttempt]);

    useEffect(() => {
        let alive = true;
        const loadDistricts = async () => {
            setRegionsLoading(true);
            setRegionError(null);
            try {
                const list = await fetchTourDistricts(areaCode);
                if (alive) setDistricts(list);
            } catch {
                if (!alive) return;
                setDistricts(areaCode === '1' ? FALLBACK_SEOUL_DISTRICTS : []);
                setRegionError('시·군·구 목록을 불러오지 못했어요. 지역 전체로 탐색할 수 있어요.');
            } finally {
                if (alive) setRegionsLoading(false);
            }
        };
        void loadDistricts();
        return () => { alive = false; };
    }, [areaCode, regionAttempt]);

    useEffect(() => {
        let alive = true;
        const epoch = ++resultEpoch.current;
        const loadPois = async () => {
            await Promise.resolve();
            if (!alive) return;
            setLoading(true);
            setError(null);
            setLoadMoreError(null);
            setLoadingMore(false);
            setSelectedMapId(null);
            // 조건이 바뀌면 목록도 처음부터다. 이전 페이지 수를 물려받으면 안 된다.
            setVisibleCount(PAGE_SIZE);
            setRestaurantPage(1);
            setRestaurantHasMore(false);
            try {
                if (isHolyCategory(category)) {
                    const list = await fetchHolyPois({
                        areaCode, sigunguCode: sigungu, sigunguName: selectedSigunguName,
                        contentSqno: selectedContent?.contentSqno,
                        kind: category === 'HOLY_FOOD' ? 'FOOD' : undefined,
                    });
                    if (alive) setPois(list);
                } else if (category === '39') {
                    const list = await fetchRestaurants({
                        areaCode, sigunguCode: sigungu, arrange,
                        numOfRows: PAGE_SIZE, pageNo: 1,
                    });
                    if (alive) {
                        setPois(list);
                        setRestaurantHasMore(list.length === PAGE_SIZE);
                    }
                } else {
                    const list = await fetchTourPois({ areaCode, sigunguCode: sigungu, contentTypeId: category, arrange, numOfRows: 24 });
                    if (alive) setPois(list);
                }
            } catch {
                if (alive) {
                    setPois([]);
                    setError(isHolyCategory(category)
                        ? '성지 목록을 불러오지 못했어요. 다시 시도하거나 일반 장소를 탐색해 주세요.'
                        : '일반 장소를 불러오지 못했어요. 다시 시도하거나 성지를 탐색해 주세요.');
                }
            } finally {
                if (alive) setLoading(false);
            }
        };
        void loadPois();
        return () => { alive = false; if (resultEpoch.current === epoch) resultEpoch.current++; };
    }, [areaCode, category, sigungu, arrange, selectedSigunguName, selectedContent?.contentSqno, placesAttempt]);

    const loadMoreRestaurants = async () => {
        if (category !== '39' || loadingMore || !restaurantHasMore) return;
        const nextPage = restaurantPage + 1;
        const epoch = resultEpoch.current;
        setLoadingMore(true);
        setLoadMoreError(null);
        try {
            const nextPois = await fetchRestaurants({
                areaCode, sigunguCode: sigungu, arrange,
                numOfRows: PAGE_SIZE, pageNo: nextPage,
            });
            if (epoch !== resultEpoch.current) return;
            setPois((current) => {
                const seen = new Set(current.map((poi) => poi.contentId).filter(Boolean));
                const unique = nextPois.filter((poi) => !poi.contentId || !seen.has(poi.contentId));
                return [...current, ...unique];
            });
            setRestaurantPage(nextPage);
            setRestaurantHasMore(nextPois.length === PAGE_SIZE);
        } catch {
            if (epoch === resultEpoch.current) setLoadMoreError('다음 맛집을 불러오지 못했어요. 다시 시도해 주세요.');
        } finally {
            if (epoch === resultEpoch.current) setLoadingMore(false);
        }
    };

    // 작품/아티스트 자동완성 — 성지 계열 카테고리에서 2자 이상 입력 시 300ms 디바운스 조회.
    useEffect(() => {
        if (!isHolyCategory(category) || contentQuery.trim().length < 2) {
            setContentOptions([]);
            setContentError(null);
            return;
        }
        let alive = true;
        const timer = setTimeout(async () => {
            try {
                const options = await fetchHolyContents({ q: contentQuery.trim(), limit: 8 });
                if (alive) {
                    setContentOptions(options);
                    setContentError(null);
                }
            } catch {
                if (alive) {
                    setContentOptions([]);
                    setContentError('작품·아티스트 검색을 불러오지 못했어요.');
                }
            }
        }, 300);
        return () => { alive = false; clearTimeout(timer); };
    }, [category, contentQuery, contentAttempt]);

    useEffect(() => {
        if (loading || error || pois.length === 0) return;
        trackEvent('view_item_list', {
            item_list_name: 'tour_explore',
            item_count: pois.length,
            category,
            region: `${areaCode}:${sigungu || 'all'}`,
        });
    }, [areaCode, category, error, loading, pois.length, sigungu]);

    useEffect(() => {
        if (!selected) return;

        closeButtonRef.current?.focus();
        const handleDialogKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                closePlace();
                return;
            }

            if (event.key !== 'Tab') return;
            const focusableElements = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>(
                'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
            ) ?? []);
            const first = focusableElements[0];
            const last = focusableElements[focusableElements.length - 1];
            if (!first || !last) return;

            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
            }
        };

        document.addEventListener('keydown', handleDialogKeyDown);
        return () => document.removeEventListener('keydown', handleDialogKeyDown);
    }, [closePlace, selected]);

    // 예전에 하트만 눌러 둔 장소는 목록에 다시 보일 때 이름·좌표를 채워 코스로 보낼 수 있게 한다.
    useEffect(() => {
        if (accountSync.state === 'syncing' || saved.size === 0 || pois.length === 0) return;
        const existing = new Set(readSavedPlaces().map(p => p.id));
        backfillSavedPlaces(pois, new Set(readSavedIds()));
        for (const place of readSavedPlaces()) if (!existing.has(place.id)) pushSavedPlace(place);
        queueMicrotask(() => setCourseReadyCount(readSavedPlaces().length));
    }, [pois, saved, accountSync.state]);

    const toggleSave = (id?: string) => {
        if (!id || accountSync.state === 'syncing') return;
        const isAdding = !readSavedIds().includes(id);
        const poi = pois.find((item) => item.contentId === id) ?? (selected?.contentId === id ? selected : undefined);
        if (isAdding && poi) pushSavedPlace(rememberSavedPlace(poi));
        if (!isAdding) { forgetSavedPlace(id); pullSavedPlace(id); }
        const next = new Set(readSavedIds());
        if (next.has(id)) next.delete(id); else next.add(id);
        writeSavedIds(next);
        setSaved(next);
        queueMicrotask(() => setCourseReadyCount(readSavedPlaces().length));
        if (isAdding) trackEvent('save_place', { item_id: id, item_category: category });
    };

    const openPlace = (place: TourPoi, trigger?: HTMLElement) => {
        returnFocusRef.current = trigger
            ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
        setSelected(place);
        trackEvent('select_item', {
            item_id: place.contentId || 'unknown',
            category,
            item_list_name: 'tour_explore',
        });
    };

    const mapsUrl = (p: TourPoi) =>
        p.mapY != null && p.mapX != null
            ? `https://www.google.com/maps/search/?api=1&query=${p.mapY},${p.mapX}`
            : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.title)}`;
    const selectedSourceUrl = safeExternalUrl(selected?.sourceUrl);
    const filteredPois = useMemo(() => {
        const query = placeQuery.trim().toLocaleLowerCase();
        return query ? pois.filter((poi) => `${poi.title} ${poi.addr ?? ''}`.toLocaleLowerCase().includes(query)) : pois;
    }, [pois, placeQuery]);
    const displayedPois = useMemo(() => category === '39' ? filteredPois : filteredPois.slice(0, visibleCount), [category, filteredPois, visibleCount]);
    const activeMapId = displayedPois.some((poi) => tourPoiKey(poi) === selectedMapId) ? selectedMapId : null;
    const resetFilters = () => {
        setPlaceQuery(''); setSigungu(''); setAreaCode(DEFAULT_AREA_CODE);
        setCategory(DEFAULT_CATEGORY); setArrange('A'); setSelectedContent(null); setContentQuery('');
        setSelectedMapId(null); setMobileView('list');
    };
    const categoryLabel = CATEGORIES.find((item) => item.id === category)?.label ?? '';

    // 벤치마킹 H4: 조건을 URL 에 남겨 뒤로가기·공유가 되게 한다. 라우터를 거치지 않고 history 만 바꾸므로 재조회는 없다.
    const syncedUrl = useRef<string | null>(null);
    useEffect(() => {
        if (typeof window === 'undefined') return;
        if (syncedUrl.current === null) syncedUrl.current = `${window.location.pathname}${window.location.search}`;
        const params = new URLSearchParams();
        if (areaCode !== DEFAULT_AREA_CODE) params.set('area', areaCode);
        if (category !== DEFAULT_CATEGORY) params.set('category', category);
        if (sigungu) params.set('sigungu', sigungu);
        if (arrange !== 'A') params.set('arrange', arrange);
        if (placeQuery.trim()) params.set('q', placeQuery.trim());
        const query = params.toString();
        const next = `${window.location.pathname}${query ? `?${query}` : ''}`;
        if (next !== syncedUrl.current) {
            window.history.replaceState(window.history.state, '', next);
            syncedUrl.current = next;
        }
    }, [areaCode, category, sigungu, arrange, placeQuery]);

    if (accountSync.state === 'syncing') return <p role="status">계정의 저장 장소를 확인하는 중…</p>;

    return (
        <div className="page-wrap TOUR_EXPLORE tour-explore">
            <div className="tour-filter-bar">
                <header className="tour-explore__header">
                    <PastelBackdrop />
                    <span className="tour-explore__heading">
                        <span className="tour-explore__title">탐색</span>
                        <span className="tour-explore__subtitle">오늘 어디로 덕질 갈까요?</span>
                    </span>
                    <KakaoShareButton text="Kride에서 K-컬처 여행지·맛집을 찾아보세요!" path="/view/TOUR_EXPLORE" />
                </header>
                <HorizontalFilterRail label="장소 카테고리">
                    {CATEGORIES.map((c) => (
                        <MotionButton key={c.id} type="button" className="tour-chip tour-chip--fixed" onClick={() => setCategory(c.id)} aria-pressed={category === c.id}>
                            {category === c.id && <motion.span aria-hidden="true" className="kride-selection-indicator" layoutId={categoryIndicatorId} transition={{duration: 0.2}} />}
                            <span className="tour-chip__text">{c.label}</span>
                        </MotionButton>
                    ))}
                </HorizontalFilterRail>
                <div className="tour-filter-summary">
                    <p aria-label="선택한 필터">{selectedAreaName} · {selectedSigunguName || '전체'}{selectedContent ? ` · ${selectedContent.name}` : ''}</p>
                    <MotionButton type="button" aria-expanded={filtersOpen} aria-controls={filtersId} onClick={() => setFiltersOpen((open) => !open)}>세부 필터</MotionButton>
                    <MotionButton type="button" onClick={resetFilters}>필터 초기화</MotionButton>
                </div>
            </div>
            <div className="tour-search">
                <label htmlFor="tour-place-search">이 목록에서 찾기</label>
                <input id="tour-place-search" type="search" value={placeQuery}
                    onChange={(event) => setPlaceQuery(event.target.value)} placeholder="불러온 장소 이름 또는 주소" />
            </div>
            <div id={filtersId} hidden={!filtersOpen} className="tour-filter-details">
            <section aria-label="지역 필터" style={{ marginBottom: 10 }}>
                <HorizontalFilterRail label="시·도 선택">
                    {areas.map((area) => (
                        <MotionButton
                            key={area.code}
                            type="button"
                            onClick={() => {
                                if (area.code === areaCode) return;
                                setSigungu('');
                                setAreaCode(area.code);
                            }}
                            aria-pressed={areaCode === area.code}
                            className="tour-chip tour-chip--fixed"
                        >
                            {area.name}
                        </MotionButton>
                    ))}
                </HorizontalFilterRail>

                <HorizontalFilterRail
                    label={`${selectedAreaName} 시·군·구 선택`}
                    busy={regionsLoading}
                >
                    <MotionButton
                        type="button"
                        onClick={() => setSigungu('')}
                        aria-pressed={sigungu === ''}
                        className="tour-chip tour-chip--fixed"
                    >
                        {selectedAreaName} 전체
                    </MotionButton>
                    {districts.map((district) => (
                        <MotionButton
                            key={district.code}
                            type="button"
                            onClick={() => setSigungu(district.code)}
                            aria-pressed={sigungu === district.code}
                            className="tour-chip tour-chip--fixed"
                        >
                            {district.name}
                        </MotionButton>
                    ))}
                </HorizontalFilterRail>
            </section>

            </div>
            {(areaError || regionError) && <div role="status" className="tour-recovery" data-error-source="tour-regions">
                {areaError && <p>{areaError}</p>}{regionError && <p>{regionError}</p>}
                <MotionButton type="button" onClick={() => setRegionAttempt((value) => value + 1)}>지역 다시 시도</MotionButton>
            </div>}

            {isHolyCategory(category) && (
                <section aria-label="작품·아티스트 필터" style={{ marginBottom: 14 }}>
                    <label htmlFor="holy-content-search" style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--semantic-accent-strong, #8B0610)', marginBottom: 6 }}>
                        작품·아티스트로 성지 찾기
                    </label>
                    {/* 필터 칩은 생길 때 커지고 지울 때 줄어든다. */}
                    <AnimatePresence initial={false}>
                    {selectedContent && (
                        <motion.div key="chip" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', transformOrigin: 'left center' }}
                            initial={reducedMotion ? false : {opacity: 0, scale: 0.7}} animate={{opacity: 1, scale: 1}}
                            exit={reducedMotion ? undefined : {opacity: 0, scale: 0.7, height: 0}} transition={{duration: 0.18}}>
                            <span className="tour-chip tour-chip--fixed tour-chip--static" aria-pressed="true">
                                {selectedContent.name}
                                {CONTENT_CATEGORY_LABELS[selectedContent.category]
                                    ? ` · ${CONTENT_CATEGORY_LABELS[selectedContent.category]}`
                                    : ''}
                            </span>
                            <MotionButton
                                type="button"
                                aria-label={`${selectedContent.name} 필터 해제`}
                                onClick={() => { setSelectedContent(null); setContentQuery(''); }}
                                className="tour-chip tour-chip--fixed"
                            >
                                필터 해제 ✕
                            </MotionButton>
                        </motion.div>
                    )}
                    </AnimatePresence>
                    {selectedContent ? null : (
                        <>
                            <input
                                id="holy-content-search"
                                type="search"
                                value={contentQuery}
                                onChange={(e) => setContentQuery(e.target.value)}
                                placeholder="예: 김비서가 왜 그럴까, 방탄소년단"
                                style={{
                                    width: '100%', maxWidth: 360, fontSize: 13, padding: '9px 12px',
                                    border: '0.5px solid #ddd', borderRadius: 10, outline: 'none',
                                }}
                            />
                            {contentOptions.length > 0 && (
                                <ul aria-label="작품·아티스트 검색 결과" style={{ listStyle: 'none', margin: '8px 0 0', padding: 0, display: 'flex', flexDirection: 'column', gap: 4, maxWidth: 360 }}>
                                    {contentOptions.map((option) => (
                                        <li key={option.contentSqno}>
                                            <MotionButton
                                                type="button"
                                                onClick={() => {
                                                    setSelectedContent(option);
                                                    setContentOptions([]);
                                                }}
                                                style={{
                                                    width: '100%', textAlign: 'left', fontSize: 13, padding: '8px 12px',
                                                    border: '0.5px solid #eee', borderRadius: 10, background: '#fff', cursor: 'pointer',
                                                }}
                                            >
                                                {option.name}
                                                <span style={{ color: '#999', fontSize: 12 }}>
                                                    {' · '}
                                                    {CONTENT_CATEGORY_LABELS[option.category] ?? option.category}
                                                    {` · 성지 ${option.poiCount}곳`}
                                                </span>
                                            </MotionButton>
                                        </li>
                                    ))}
                                </ul>
                            )}
                            {contentError && (
                                <div role="alert" className="tour-recovery" data-error-source="holy-content">
                                    {contentError}
                                    <MotionButton type="button" onClick={() => setContentAttempt((value) => value + 1)}>작품 검색 다시 시도</MotionButton>
                                </div>
                            )}
                        </>
                    )}
                </section>
            )}

            {category === 'HOLY' && (
                <section
                    aria-labelledby="holy-submit-heading"
                    style={{
                        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14,
                        marginBottom: 14, padding: '12px 14px', border: '1px solid var(--border-hair, #F4B8BB)',
                        borderRadius: 12, background: 'var(--danger-soft, #FFF6F6)', flexWrap: 'wrap',
                    }}
                >
                    <div style={{ flex: '1 1 220px' }}>
                        <h2 id="holy-submit-heading" style={{ margin: 0, fontSize: 14, fontWeight: 600, color: 'var(--semantic-accent-strong, #8B0610)' }}>
                            새로운 팬 성지를 알고 있나요?
                        </h2>
                        <p id="holy-submit-note" style={{ margin: '4px 0 0', fontSize: 12, lineHeight: 1.5, color: 'var(--text-muted, #8B4A4D)' }}>
                            제보는 공개 전 운영진이 검수하며, 사진 업로드는 지원하지 않아요.
                        </p>
                    </div>
                    <a
                        href="/holy/submit"
                        aria-describedby="holy-submit-note"
                        style={{
                            flex: 'none', borderRadius: 10, background: RED, color: '#fff',
                            padding: '9px 13px', fontSize: 12, fontWeight: 600, textDecoration: 'none',
                        }}
                    >
                        새 성지 제보하기
                    </a>
                </section>
            )}

            {loading && <div className="tour-card-grid tour-card-grid--skeleton" aria-hidden="true">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} height={176} />)}</div>}
            {error && (
                <KrideStatePanel
                    kind="error"
                    title={isHolyCategory(category) ? '성지를 불러오는 데 문제가 있어요' : '장소를 불러오는 데 문제가 있어요'}
                    description={error}
                    attributes={{ 'data-error-source': isHolyCategory(category) ? 'holy-postgres-api' : 'tour-api' }}
                    primaryAction={{ label: '장소 다시 시도', onClick: () => setPlacesAttempt((value) => value + 1) }}
                    secondaryAction={{ label: '필터 초기화', onClick: resetFilters }}
                    className="tour-state-panel"
                />
            )}
            {!loading && !error && (
                <div className="tour-results-head">
                    <p className="tour-result-count" aria-live="polite">
                        <b>{selectedAreaName} {categoryLabel} {filteredPois.length}곳</b>
                        {placeQuery.trim() ? ` · 불러온 ${pois.length}곳 중` : ''}
                        {(accountSync.state === 'pending' || accountSync.state === 'error') && <button type="button" onClick={accountSync.retry}>계정 저장 다시 시도</button>}
                        {saved.size > 0 && <span className="tour-saved-note"> · ♥ 저장 {saved.size}곳 ({accountSync.state === 'synced' ? '내 계정에 저장됨' : accountSync.state === 'pending' || accountSync.state === 'error' ? '동기화 대기 · 이 계정의 브라우저에 보관' : '이 브라우저에 보관 · 로그인하면 계정에 저장돼요'})</span>}
                    </p>
                    {!isHolyCategory(category) && (
                        <div className="tour-sort-group" role="group" aria-label="정렬">
                            {SORTS.map((s) => (
                                <MotionButton key={s.code} type="button" className="tour-sort" onClick={() => setArrange(s.code)} aria-pressed={arrange === s.code}>{s.label}</MotionButton>
                            ))}
                        </div>
                    )}
                </div>
            )}
            {!loading && !error && filteredPois.length === 0 && (
                <KrideStatePanel
                    kind="empty-filtered"
                    title={placeQuery ? '검색 조건에 맞는 장소가 없어요' : '표시할 장소가 없어요'}
                    description={placeQuery ? '검색어를 지우거나 다른 이름으로 찾아보세요.' : '카테고리나 지역을 바꾸면 다른 장소를 볼 수 있어요.'}
                    primaryAction={{ label: '필터 초기화', onClick: resetFilters }}
                    className="tour-state-panel"
                />
            )}

            {!loading && !error && pois.length > 0 && (
                <>
                    <div className="tour-view-toggle" role="group" aria-label="탐색 보기">
                        <MotionButton type="button" aria-pressed={mobileView === 'list'} onClick={() => setMobileView('list')}>목록 보기</MotionButton>
                        <MotionButton type="button" aria-pressed={mobileView === 'map'} onClick={() => setMobileView('map')}>지도 보기</MotionButton>
                    </div>
                    <div ref={resultsScope} className={`tour-results-layout tour-results-layout--${mobileView}`}>
                    <div className="tour-results-list">
                    <div className="tour-card-grid">
                        {displayedPois.map((poi, index) => (
                            <Fragment key={tourPoiKey(poi)}>
                            <TourPoiCard
                                cardId={`tour-card-${encodeURIComponent(tourPoiKey(poi))}`}
                                selected={activeMapId === tourPoiKey(poi)}
                                onMapSelect={hasTourCoordinates(poi) ? () => {setSelectedMapId(tourPoiKey(poi)); setMobileView('map');} : undefined}
                                onHighlight={hasTourCoordinates(poi) ? () => setSelectedMapId(tourPoiKey(poi)) : undefined}
                                categoryLabel={poi.contentTypeId === 'HOLY' ? undefined : categoryLabel}
                                poi={poi}
                                isSaved={Boolean(poi.contentId && saved.has(poi.contentId))}
                                entranceIndex={index}
                                photoLayoutId={`tour-photo-${tourPoiKey(poi)}`}
                                priority={index < EAGER_CARD_COUNT}
                                onOpen={openPlace}
                                onToggleSave={toggleSave}
                            />
                            {/* 광고 칸: 목록 3번째 카드 뒤 (가이드 01) */}
                            {index === 2 && <AdSlot placement="EXPLORE_LIST" className="tour-card-grid__ad" />}
                            </Fragment>
                        ))}
                    </div>
                    {((category === '39' && restaurantHasMore) || (category !== '39' && visibleCount < filteredPois.length)) && (
                        <div className="tour-load-more">
                            <MotionButton
                                type="button"
                                className="tour-load-more__btn"
                                disabled={loadingMore}
                                onClick={() => {
                                    if (category === '39') void loadMoreRestaurants();
                                    else setVisibleCount((count) => count + PAGE_SIZE);
                                }}
                            >
                                {loadingMore
                                    ? '불러오는 중…'
                                    : category === '39'
                                        ? `더 보기 (${pois.length}개 표시)`
                                        : `더 보기 (${Math.min(visibleCount, filteredPois.length)}/${filteredPois.length})`}
                            </MotionButton>
                        </div>
                    )}
                    {loadMoreError && (
                        <p role="alert" className="tour-load-more__error">
                            {loadMoreError}
                        </p>
                    )}
                    </div>
                    <div className="tour-results-map"><TourExploreMap pois={displayedPois} selectedId={activeMapId} onSelect={selectFromMap}/></div>
                    </div>
                </>
            )}

            {courseReadyCount > 0 && (
                <div className="tour-saved-course-bar">
                    <Link href="/view/ROUTE_PLANNER?from=saved" className="tour-saved-course-bar__btn">
                        ♥ 저장한 {courseReadyCount}곳으로 코스 만들기
                    </Link>
                </div>
            )}

            {selected && (
                <div
                    ref={dialogRef}
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby={dialogTitleId}
                    onClick={closePlace}
                    style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, zIndex: 1000 }}
                >
                    <motion.div className="tour-detail-panel" initial={reducedMotion ? false : {opacity: 0, y: 16}} animate={{opacity: 1, y: 0}} transition={{duration: 0.22}} onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: 400, background: '#fff', borderRadius: 16, overflow: 'hidden', maxHeight: '86vh', overflowY: 'auto' }}>
                        <div style={{ background: '#f5f5f5', position: 'relative' }}>
                            <motion.div layoutId={reducedMotion ? undefined : `tour-photo-${tourPoiKey(selected)}`} transition={{duration: 0.24}}>
                            <PoiImage
                                src={selected.firstImage}
                                title={selected.title}
                                variant="modal"
                                sourceUrl={selected.imageSourceUrl}
                                credit={selected.imageCredit}
                            />
                            </motion.div>
                            <MotionButton ref={closeButtonRef} type="button" aria-label="닫기" onClick={closePlace} style={{ position: 'absolute', top: 10, right: 10, width: 30, height: 30, borderRadius: '50%', border: 'none', background: 'rgba(0,0,0,0.45)', color: '#fff', cursor: 'pointer', fontSize: 16 }}>✕</MotionButton>
                        </div>
                        <div style={{ padding: '14px 16px' }}>
                            <h2 id={dialogTitleId} style={{ margin: 0, fontSize: 17, fontWeight: 600 }}>{selected.title}</h2>
                            <VerificationBadge status={selected.verificationStatus} focusable/>
                            {selected.addr && <p style={{ margin: '4px 0 0', fontSize: 12, color: '#777' }}>{selected.addr}</p>}
                            {selected.tel && <p style={{ margin: '4px 0 0', fontSize: 12, color: '#777' }}>☎ {selected.tel}</p>}

                            {selected.recommendReason && (
                                <div style={{ background: 'var(--semantic-accent-soft, #FCEBEB)', borderRadius: 10, padding: '10px 12px', marginTop: 12 }}>
                                    <div style={{ fontSize: 12, color: 'var(--danger-strong, #8B0610)', fontWeight: 500, marginBottom: 4 }}>왜 추천하나요?</div>
                                    <p style={{ margin: 0, fontSize: 12, color: 'var(--semantic-accent-strong, #8B0610)', lineHeight: 1.5 }}>{selected.recommendReason}</p>
                                </div>
                            )}
                            {(selected.fandomInfo || selected.artist) && (
                                <div style={{ marginTop: 12 }}>
                                    <div style={{ fontSize: 12, color: '#777', fontWeight: 500, marginBottom: 6 }}>팬덤 발자취</div>
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                                        {selected.artist && <span style={{ fontSize: 11, background: '#f5f5f5', border: '0.5px solid #eee', borderRadius: 20, padding: '3px 10px' }}>{selected.artist}</span>}
                                        {selected.fandomInfo && <span style={{ fontSize: 11, background: '#f5f5f5', border: '0.5px solid #eee', borderRadius: 20, padding: '3px 10px' }}>{selected.fandomInfo}</span>}
                                    </div>
                                </div>
                            )}

                            {category === 'HOLY' && selectedSourceUrl && (
                                <a href={selectedSourceUrl} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-block', marginTop: 12, fontSize: 12, fontWeight: 600, color: '#1D4ED8', textDecoration: 'underline' }}>
                                    출처 확인
                                </a>
                            )}

                            <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
                                <a href={mapsUrl(selected)} target="_blank" rel="noreferrer" onClick={() => trackEvent('map_open', { provider: 'google_maps', item_id: selected.contentId || 'unknown' })} style={{ flex: 1, textAlign: 'center', fontSize: 13, fontWeight: 500, color: '#fff', background: RED, borderRadius: 10, padding: '11px 0', textDecoration: 'none' }}>
                                    구글지도에서 보기
                                </a>
                                <MotionButton type="button" aria-label={selected.contentId && saved.has(selected.contentId) ? `${selected.title} 저장 취소` : `${selected.title} 저장`} onClick={() => toggleSave(selected.contentId)} style={{ border: '0.5px solid #ddd', background: 'transparent', borderRadius: 10, padding: '11px 16px', cursor: 'pointer', color: selected.contentId && saved.has(selected.contentId) ? RED : '#555', fontSize: 15 }}>
                                    {selected.contentId && saved.has(selected.contentId) ? '♥' : '♡'}
                                </MotionButton>
                            </div>
                            {selected.mapY != null && selected.mapX != null && (
                                <div className="tour-detail-booking" aria-label="예약·교통 연결">
                                    {bookingLinks({ title: selected.title, lat: Number(selected.mapY), lng: Number(selected.mapX), addr: selected.addr }).map((link) => (
                                        <a key={link.category} href={link.url} target="_blank" rel={link.ad ? 'noopener noreferrer sponsored' : 'noopener noreferrer'}
                                            onClick={() => recordBookingClick(link.category, selected.contentId || 'unknown', 'poi_detail')}>
                                            <span>{[link.ad, BOOKING_LABEL[link.category]].filter(Boolean).join(' · ')}</span>{link.label}
                                        </a>
                                    ))}
                                </div>
                            )}
                            <AdSlot placement="POI_DETAIL_BOTTOM" compact className="tour-detail-ad" />
                        </div>
                    </motion.div>
                </div>
            )}
        </div>
    );
}
