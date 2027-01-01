'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ScreenControllerProps } from '@/components/screens/types';
import {MotionButton} from '@/components/motion/KrideMotion';
import {ROUTE_MARKER_SELECT_EVENT, type RouteMapMarker} from '@/components/fields/kride/maps/mapTypes';
import RoadRoutePlanner from './RoadRoutePlanner';
import SavedCourseView from './SavedCourseView';
import StartRouteTrip from './StartRouteTrip';
import { readSavedPlaces } from '@/lib/travel/savedPlaces';
import {motion} from 'framer-motion';
import {useRouteTimeline} from './useRouteTimeline';
import { type DirectionPlace, validDirectionPlace } from '@/lib/kride/directions';
import RouteMap from '@/components/fields/kride/maps/RouteMap';
import { tourPoisToRouteMapData } from '@/components/fields/kride/maps/tourToRouteMapData';
import { normalizeRouteMapData } from '@/components/fields/kride/maps/normalizeRouteMapData';
import { routeDistanceKm, estimateMinutes, formatMinutes, groupByDay, haversineKm } from '@/components/fields/kride/maps/routeSummary';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { consumeRouteDraft, rememberRouteDraft } from '@/lib/kride/routeDraft';
import PhotoVideoCourseLink from '@/components/fields/kride/PhotoVideoCourseLink';
import { useAuth } from '@/context/AuthContext';
import { fetchHolyArtists, fetchHolyPois, fetchRestaurants, type HolyArtist, TourPoi } from '@/services/tourApi';
import KakaoShareButton from '@/components/fields/kride/KakaoShareButton';
import ArrivalCard from '@/components/fields/kride/ArrivalCard';
import { readTransitCoords } from '@/lib/transit/arrival';
import Skeleton from '@/components/utils/Skeleton';
import KrideStatePanel, { KrideStateChips } from '@/components/fields/kride/atoms/KrideStatePanel';
import { trackEvent } from '@/lib/analytics/dataLayer';
import { countItineraryPlaces } from '@/lib/analytics/itinerary';
import { COURSE_REGIONS } from '@/lib/kride/courseRegions';
import { buildItineraryRequest, validateItineraryRequest, itineraryHttpError, itineraryResultError, classifyItineraryError, itineraryErrorMessage } from '@/lib/kride/itineraryRequest';

// [동선] 화면 컨트롤러. 기본=TourAPI 최근접이웃 / AI=선호 기반 FastAPI 일정.
// Epic #74 · #77 · #85.
const REGIONS = COURSE_REGIONS;
/** 검수(VERIFIED)된 장소가 있는 지역. 나머지 지역은 '확인 필요 장소' 동의가 있어야 AI 코스 후보가 생긴다. */
const VERIFIED_REGIONS = new Set(['서울']);
/** 기본 코스(TourAPI 맛집)가 쓰는 시·도 코드. TourExploreScreen 의 FALLBACK_AREAS 와 같은 체계다. */
const REGION_CODES: Record<string, string> = {
    서울: '1', 인천: '2', 대전: '3', 대구: '4', 광주: '5', 부산: '6', 울산: '7', 세종: '8',
    경기: '31', 강원: '32', 충북: '33', 충남: '34', 경북: '35', 경남: '36', 전북: '37', 전남: '38', 제주: '39',
};
const HOLY_PURPOSE = '성지순례';
const PURPOSES = [HOLY_PURPOSE, '맛집투어', '자연·힐링'];
const DURATIONS = ['당일치기', '1박2일'];
/** 기본 코스: 하루에 들를 곳 수와, 가까운 곳을 고를 후보 수. */
const PLACES_PER_DAY = 5;
const CANDIDATE_COUNT = 40;
const courseDays = (duration: string) => (duration === '1박2일' ? 2 : 1);
const SLOT_LABEL: Record<string, string> = { morning: '오전', afternoon: '오후', evening: '저녁' };

/** 구간 이동 한 줄 (벤치마킹 H5): estimateMinutes 와 같은 15분/km 기준. 1.5km 까지는 도보로 적는다. */
export function legLabel(km: number): string {
    const rounded = Math.round(km * 10) / 10;
    const minutes = Math.max(1, Math.round(km * 15));
    return `다음까지 ${rounded}km · ${km <= 1.5 ? '도보' : '이동'} 약 ${minutes}분`;
}

export default function RouteScreen(_props: ScreenControllerProps) {
    const [selectedStopId, setSelectedStopId] = useState<string>();
    const [roadDestination, setRoadDestination] = useState<DirectionPlace>();
    const [roadReturnMode, setRoadReturnMode] = useState<'tour' | 'ai'>('tour');
    const roadHeading = useRef<HTMLHeadingElement>(null);
    const selectStop = useCallback((marker: RouteMapMarker) => setSelectedStopId(marker.id), []);
    const { isLoggedIn, isLoading: authLoading } = useAuth();
    const router = useRouter();
    const [pois, setPois] = useState<TourPoi[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [tourFallback, setTourFallback] = useState(false);
    // 성지순례 기본 코스가 고른 조건 그대로 나오지 못했을 때 화면에 적는 한 줄.
    const [holyNotice, setHolyNotice] = useState<'' | 'no-artist-place' | 'no-holy-place'>('');
    const [artists, setArtists] = useState<HolyArtist[]>([]);
    const [artistId, setArtistId] = useState<number | null>(null);
    const [tourAttempt, setTourAttempt] = useState(0);

    const [mode, setMode] = useState<'tour' | 'ai' | 'road' | 'saved'>('tour');
    const [savedCount, setSavedCount] = useState(0);
    const [region, setRegion] = useState('서울');
    const [purpose, setPurpose] = useState(HOLY_PURPOSE);
    const [duration, setDuration] = useState('당일치기');
    const [aiSources, setAiSources] = useState<{id:string;name:string;sourceUrl:string;verifiedAt:string}[]>([]);
    // 하루 코스는 슬롯당 1곳 · 최대 3곳이라 무료·저가 장소 조합이 흔하다.
    // 하한을 30,000원으로 두면 그런 코스가 예산 검사에서 전부 탈락한다.
    const [budgetMin,setBudgetMin] = useState(0);
    const [budgetMax,setBudgetMax] = useState(2000000);
    const [visitDate, setVisitDate] = useState('');
    const [acknowledged, setAcknowledged] = useState(false);
    const consentRequired = !VERIFIED_REGIONS.has(region);
    const [responseLocale, setResponseLocale] = useState<'ko' | 'en' | 'ja'>('ko');
    const inFlightRef = useRef(false);
    const [aiScope, setAiScope] = useState('');
    const [aiSummary, setAiSummary] = useState('');
    const [aiData, setAiData] = useState<unknown | null>(null);
    const [aiLoading, setAiLoading] = useState(false);
    const [aiError, setAiError] = useState<string | null>(null);
    const [aiErrorKind, setAiErrorKind] = useState<import('@/lib/kride/itineraryRequest').ItineraryErrorKind | null>(null);
    const fetchedKeyRef = useRef<string>('');
    const [openDays, setOpenDays] = useState<Record<number, boolean>>({ 1: true });
    const restoredDraft = useRef(false);
    useEffect(() => {
        if (restoredDraft.current) return;
        restoredDraft.current = true;
        setSavedCount(readSavedPlaces().length);
        // 탐색 화면 "저장한 N곳으로 코스 만들기"·내 여행 "이 코스 다시 쓰기"로 들어온 경우
        if (new URLSearchParams(window.location.search).get('from') === 'saved') {
            setMode('saved');
        }
        const draft = consumeRouteDraft();
        if (!draft) {
            // Fill the default after mounting so server/browser clocks cannot cause hydration differences.
            const parts = new Intl.DateTimeFormat('en', {
                timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
            }).formatToParts(new Date());
            setVisitDate(['year', 'month', 'day'].map(type => parts.find(part => part.type === type)!.value).join('-'));
            return;
        }
        setRegion(draft.region); setPurpose(draft.purpose); setDuration(draft.duration);
        setBudgetMin(draft.budgetMin); setBudgetMax(draft.budgetMax); setVisitDate(draft.visitDate);
        setAcknowledged(draft.acknowledged); setResponseLocale(draft.responseLocale); setMode('ai');
    }, []);
    const openCourseLogin = () => {
        rememberRouteDraft({region,purpose,duration,budgetMin,budgetMax,visitDate,acknowledged,responseLocale});
        router.push('/view/LOGIN_PAGE?returnTo=' + encodeURIComponent('/view/ROUTE_PLANNER'));
    };
    const createAiCourse = () => {
        if (authLoading || aiLoading) return;
        if (!isLoggedIn) { openCourseLogin(); return; }
        void fetchAi();
    };

    useEffect(() => {
        let alive = true;
        setLoading(true);
        setError(null);
        // 기본 코스는 고른 지역을 쓰고, 목적이 성지순례면 그 지역의 성지(촬영지·방문지)를 먼저 보여 준다.
        setTourFallback(false);
        setHolyNotice('');
        const areaCode = REGION_CODES[region] ?? '1';
        // 맛집 코스: TourAPI 실패 또는 빈 목록이면 같은 지역 성지 맛집, 일반 성지 순으로 조회한다.
        const loadRestaurantCourse = async (holyKnownEmpty: boolean) => {
            const restaurants = await fetchRestaurants({ areaCode, numOfRows: CANDIDATE_COUNT, pageNo: 1 }).catch(() => []);
            if (!alive) return;
            if (restaurants.length > 0) {
                setPois(restaurants);
                return;
            }
            if (holyKnownEmpty) throw new Error('empty');
            const food = await fetchHolyPois({ areaCode, kind: 'FOOD' }).catch(() => []);
            if (!alive) return;
            const places = food.length > 0 ? food : await fetchHolyPois({ areaCode });
            if (!alive) return;
            if (places.length === 0) throw new Error('empty');
            setPois(places.slice(0, CANDIDATE_COUNT));
            setTourFallback(true);
        };
        const loadHolyCourse = async () => {
            if (artistId !== null) {
                const mine = await fetchHolyPois({ areaCode, artistId }).catch(() => []);
                if (!alive) return;
                if (mine.length > 0) {
                    setPois(mine.slice(0, CANDIDATE_COUNT));
                    return;
                }
            }
            const holy = await fetchHolyPois({ areaCode }).catch(() => []);
            if (!alive) return;
            if (holy.length > 0) {
                setPois(holy.slice(0, CANDIDATE_COUNT));
                if (artistId !== null) setHolyNotice('no-artist-place');
                return;
            }
            await loadRestaurantCourse(true);
            if (alive) setHolyNotice('no-holy-place');
        };
        (purpose === HOLY_PURPOSE ? loadHolyCourse() : loadRestaurantCourse(false))
            .catch(() => { if (alive) setError('장소를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.'); })
            .finally(() => { if (alive) setLoading(false); });
        return () => { alive = false; };
    }, [tourAttempt, region, purpose, artistId]);

    // 성지순례에서 고를 아티스트 목록(성지가 있는 아티스트, 명단 순서). 못 받아도 코스는 그대로 나온다.
    useEffect(() => {
        let alive = true;
        fetchHolyArtists()
            .then((list) => { if (alive) setArtists(list); })
            .catch(() => undefined);
        return () => { alive = false; };
    }, []);

    const tourData = useMemo(() => tourPoisToRouteMapData(pois, { days: courseDays(duration), perDay: PLACES_PER_DAY }), [pois, duration]);
    const aiRouteData = useMemo(() => (aiData ? normalizeRouteMapData(aiData) : null), [aiData]);
    const mapData = mode === 'ai' ? aiRouteData : tourData;
    const markers = useMemo(() => mapData?.markers ?? [], [mapData]);
    const dayGroups = useMemo(() => groupByDay(markers), [markers]);
    const timelineRoot = useRouteTimeline(markers.map((m) => m.id).join('|'));
    const directionsMarkers = (roadReturnMode === 'ai' && mode === 'road' ? aiRouteData : mapData)?.markers ?? [];
    const destinations = directionsMarkers.map(m => ({ id: m.id, name: m.name, address: m.address, lat: m.lat, lon: m.lng })).filter(validDirectionPlace);
    const openDirections = (destination?: DirectionPlace) => {
        if (mode === 'road') return;
        setRoadReturnMode(mode === 'ai' ? 'ai' : 'tour');
        setRoadDestination(destination ?? destinations.find(place => place.id === selectedStopId));
        setMode('road');
    };
    useEffect(() => { if (mode === 'road') roadHeading.current?.focus(); }, [mode]);

    const fetchAi = async () => {
        let body;
        try {
            body = buildItineraryRequest({ duration, regions: [region], purposes: [purpose], artists: [], visitDate, budget:{min:budgetMin,max:budgetMax}, responseLocale, acknowledgeUnverifiedConditions: acknowledged });
            validateItineraryRequest(body);
        } catch (reason) {
            setAiData(null);setAiSources([]);setAiScope('');setAiSummary('');
            setAiErrorKind(classifyItineraryError(reason));
            setAiError(itineraryErrorMessage(reason));
            return;
        }
        const key = JSON.stringify(body);
        if (fetchedKeyRef.current === key) return; // 같은 조건이면 재요청 안 함
        if (inFlightRef.current) return;
        inFlightRef.current = true;
        setAiLoading(true);
        setAiData(null);
        setAiSources([]);
        setAiError(null);
        setAiErrorKind(null);
        trackEvent('preferences_complete', { region, purpose, duration });
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
            const controller = new AbortController();
            timer = setTimeout(() => controller.abort(), 120_000);
            const res = await fetch('/api/kride/recommend/itinerary', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
                signal: controller.signal,
            });
            if (!res.ok) throw itineraryHttpError(res.status, await res.json().catch(() => ({})));
            const result = await res.json();
            setAiScope(result.scopeNotice ?? '');
            setAiSummary(typeof result.aiSummary === 'string' ? result.aiSummary : '');
            const courseProblem = itineraryResultError(result);
            if (courseProblem) throw courseProblem;
            const placeCount = countItineraryPlaces(result);
            if (placeCount === 0) throw new Error('empty_result');
            fetchedKeyRef.current = key;
            setAiData(result);
            setAiSources(Array.isArray(result.source_pois) ? result.source_pois : []);
            trackEvent('itinerary_generated', { place_count: placeCount, duration, source: 'route_planner' });
        } catch (reason) {
            setAiErrorKind(classifyItineraryError(reason));
            setAiError(itineraryErrorMessage(reason));
            trackEvent('itinerary_error', {
                error_type: classifyItineraryError(reason),
                source: 'route_planner',
            });
        } finally {
            if (timer) clearTimeout(timer);
            inFlightRef.current = false;
            setAiLoading(false);
        }
    };

    const requestAiCourse = () => {
        trackEvent('itinerary_start', { entry_point: 'route_planner_ai_button' });
        setMode('ai');
    };
    // 실패 후 같은 조건으로 다시 요청 (입력값 보존)
    const retryAi = () => { fetchedKeyRef.current = ''; void fetchAi(); };
    // AI 모드에서 선호를 바꾸면 재추천
    const changePref = (setter: (v: string) => void, v: string) => {
        setter(v);
        setSelectedStopId(undefined);
        if (setter === setRegion) setPois([]);
        if (mode === 'ai') { fetchedKeyRef.current = ''; setAiData(null); setAiError(null); }
    };


    return (
        <div className="page-wrap ROUTE_PLANNER route-screen">
            <header className="route-screen__header">
                <span className="route-screen__heading">
                    <span className="route-screen__title">하루 코스 만들기</span>
                    <span className="route-screen__subtitle">조건을 고르면 지도와 순서를 바로 받아요</span>
                </span>
            </header>

            {mode === 'road' ? (
                <>
                    <div className="route-road-head">
                        <h2 className="route-road-head__title" ref={roadHeading} tabIndex={-1}>{region} 길찾기</h2>
                        <MotionButton type="button" className="route-pill" onClick={() => setMode(roadReturnMode)}>코스로 돌아가기</MotionButton>
                    </div>
                    <RoadRoutePlanner region={region} destinations={destinations} initialDestination={roadDestination} />
                </>
            ) : (
                <div className="route-prefs">
                    <div className="route-prefs__row">
                        <span className="route-prefs__label">지역</span>
                        <div className="route-prefs__chips" role="group" aria-label="지역">
                            {REGIONS.map((r) => <MotionButton key={r} type="button" disabled={aiLoading} onClick={() => changePref(setRegion, r)} aria-pressed={region === r} className="route-chip">{r}</MotionButton>)}
                        </div>
                    </div>
                    <div className="route-prefs__row">
                        <span className="route-prefs__label">목적</span>
                        <div className="route-prefs__chips" role="group" aria-label="목적">
                            {PURPOSES.map((p) => <MotionButton key={p} type="button" disabled={aiLoading} onClick={() => changePref(setPurpose, p)} aria-pressed={purpose === p} className="route-chip">{p}</MotionButton>)}
                        </div>
                    </div>
                    {purpose === HOLY_PURPOSE && mode === 'tour' && artists.length > 0 && (
                        <div className="route-prefs__row">
                            <label className="route-prefs__label" htmlFor="route-artist">아티스트</label>
                            <select id="route-artist" className="route-prefs__select" value={artistId ?? ''} onChange={(e) => { setArtistId(e.target.value ? Number(e.target.value) : null); setSelectedStopId(undefined); }}>
                                <option value="">전체</option>
                                {artists.map((a) => <option key={a.artistId} value={a.artistId}>{a.name} ({a.poiCount}곳 · {a.regionCount}개 지역)</option>)}
                            </select>
                        </div>
                    )}
                    <div className="route-prefs__row">
                        <span className="route-prefs__label">기간</span>
                        <div className="route-prefs__chips" role="group" aria-label="기간">
                            {DURATIONS.map((d) => <MotionButton key={d} type="button" disabled={aiLoading} onClick={() => changePref(setDuration, d)} aria-pressed={duration === d} className="route-chip">{d}</MotionButton>)}
                        </div>
                    </div>
                    <div className="route-prefs__foot">
                        <div className="route-seg" role="group" aria-label="코스 방식">
                            <MotionButton type="button" onClick={() => setMode('tour')} aria-pressed={mode === 'tour'} className="route-seg__btn"><span>기본 코스</span></MotionButton>
                            <MotionButton type="button" onClick={requestAiCourse} aria-pressed={mode === 'ai'} className="route-seg__btn"><span>AI 코스</span>{!isLoggedIn && <span className="route-seg__badge">로그인</span>}</MotionButton>
                            <MotionButton type="button" onClick={() => setMode('saved')} aria-pressed={mode === 'saved'} className="route-seg__btn"><span>저장한 장소</span>{savedCount > 0 && <span className="route-seg__badge">♥ {savedCount}</span>}</MotionButton>
                        </div>
                        <p className="route-prefs__hint">{mode === 'saved' ? '탐색에서 ♥ 저장한 장소를 가까운 순서로 잇고 운영시간을 확인해요 · 지역·목적은 쓰지 않아요' : mode === 'ai' ? '조건을 확인한 뒤 코스 만들기를 눌러 주세요' : purpose === HOLY_PURPOSE ? '기본 코스는 고른 지역의 성지를 가까운 순으로 이어요 · 아티스트를 고르면 그 장소만 · 기간은 AI 코스에 반영' : '기본 코스는 고른 지역의 맛집을 가까운 순으로 이어요 · 목적·기간은 AI 코스에 반영'}</p>
                    </div>
                    {mode === 'ai' && <section className="route-ai-form" aria-label="AI 코스 안내">
                    <div className="route-ai-intro"><span className="route-ai-eyebrow">나에게 맞는 하루 여행</span><h2>어떤 하루를 보내고 싶으세요?</h2><p>방문 날짜와 예산을 고르면, 확인된 장소를 바탕으로 코스를 제안해요.</p><span className="route-ai-support">현재 서울 · 당일치기 지원</span></div>
                    <fieldset className="route-ai-fields"><legend>방문 날짜와 안내 언어</legend>
                    <label className="route-ai-field">방문 날짜 <input type="date" value={visitDate} disabled={aiLoading} aria-describedby="route-date-help" onChange={e=>{setVisitDate(e.target.value);setAiData(null);fetchedKeyRef.current='';}}/></label>
                    <label className="route-ai-field">안내 언어 <select value={responseLocale} disabled={aiLoading} onChange={e => { setResponseLocale(e.target.value as 'ko' | 'en' | 'ja'); setAiData(null); setAiError(null); fetchedKeyRef.current = ''; }}><option value="ko">한국어</option><option value="en">English</option><option value="ja">日本語</option></select></label>
                    <p id="route-date-help" className="route-ai-help">{visitDate?'선택한 날짜의 휴무일과 영업시간을 확인해요.':'방문 날짜를 선택해주세요. 날짜가 있어야 코스를 만들 수 있어요.'}</p>
                    </fieldset>
                    <fieldset className="route-ai-fields"><legend>한 사람의 장소 방문 예산</legend>
                    <label className="route-ai-field">최소 방문비(원) <input type="number" min="0" max="100000000" inputMode="numeric" value={budgetMin} disabled={aiLoading} onChange={e=>{setBudgetMin(Number(e.target.value));setAiData(null);fetchedKeyRef.current='';}}/></label>
                    <label className="route-ai-field">최대 방문비(원) <input type="number" min="0" max="100000000" inputMode="numeric" value={budgetMax} disabled={aiLoading} onChange={e=>{setBudgetMax(Number(e.target.value));setAiData(null);fetchedKeyRef.current='';}}/></label>
                    <p className="route-ai-help">{budgetMin.toLocaleString('ko-KR')}원 ~ {budgetMax.toLocaleString('ko-KR')}원 / 1인 · 교통·숙박비는 별도예요. 예약 가능 여부는 확인하지 않아요.</p>
                    </fieldset>
                    <div className="route-ai-consent">{consentRequired ? <span className="route-ai-optional route-ai-required">필수</span> : <span className="route-ai-optional">선택 사항</span>}<label><input type="checkbox" checked={acknowledged} disabled={aiLoading} onChange={e => { setAcknowledged(e.target.checked); setAiData(null); setAiError(null); fetchedKeyRef.current = ''; }} /><span>확인된 후보가 부족하면 일반 장소나 영업시간·방문비를 아직 확인하지 않은 장소(공공데이터 영업시간 기준)로 코스를 받는 데 동의합니다. 그런 장소에는 확인 필요 표시가 붙어요.</span></label>{consentRequired ? <p id="route-consent-help">{region}은(는) 아직 검수를 마친 장소가 없어요. 위 칸에 체크해야 코스 만들기를 누를 수 있어요.</p> : <p>동의하지 않아도 이 화면에서는 시간·방문비 조건으로 코스를 만들 수 있어요.</p>}</div>
                    <div className="route-ai-submit-area"><p className="route-ai-selection">{region} · {purpose} · {duration}{visitDate ? ' · '+visitDate : ''}</p><MotionButton type="button" className="route-ai-submit" disabled={authLoading || aiLoading || (isLoggedIn && !visitDate) || (consentRequired && !acknowledged)} aria-describedby={consentRequired && !acknowledged ? 'route-consent-help' : undefined} aria-busy={aiLoading} onClick={createAiCourse}>{authLoading ? '로그인 상태 확인 중' : aiLoading ? '코스 만드는 중…' : isLoggedIn ? '코스 만들기' : '로그인하고 코스 만들기'}</MotionButton>{!isLoggedIn && <p className="route-ai-help">선택한 조건을 보관하고, 로그인 후 이 화면으로 돌아와요.</p>}</div>
                    </section>}
                </div>
            )}

            {mode === 'saved' && <SavedCourseView />}
            {mode === 'ai' && aiScope && <p role="status">{aiScope}</p>}
            {mode === 'ai' && aiData !== null && !aiLoading && !aiError && (aiSummary ? (
                <div className="route-ai-summary" aria-label="AI 추천 이유">
                    <strong>AI가 이렇게 골랐어요</strong>
                    <p>{aiSummary}</p>
                    <small>AI가 받은 장소 자료(테마·시간대·종류·작품명)로 쓴 설명이에요. 장소마다 선정 이유도 함께 확인하세요.</small>
                </div>
            ) : markers.length > 0 && (
                // AI 설명을 받지 못하고 규칙으로 코스를 짠 경우에도 왜 골랐는지는 보여 준다.
                <div className="route-ai-summary" aria-label="코스 선정 이유">
                    <strong>이렇게 골랐어요</strong>
                    <p>{region} · {purpose} 조건에 맞고, 방문하는 시간대(오전·오후·저녁)에 문을 여는 곳을 동선이 이어지게 골랐어요.</p>
                    <small>이번 코스는 AI 설명 없이 자료 기준으로 골랐어요. 장소마다 선정 이유를 확인하세요.</small>
                </div>
            ))}
            {mode === 'tour' && loading && <RouteSkeleton label="기본 코스를 불러오는 중" />}
            {mode === 'tour' && !loading && !error && tourFallback && (
                <p className="route-tour-fallback" role="status">관광공사 자료를 지금 받지 못해서, 우리가 모아 둔 이 지역 성지 장소로 보여 드려요.</p>
            )}
            {mode === 'tour' && !loading && !error && holyNotice && (
                <p className="route-tour-fallback" role="status">{holyNotice === 'no-artist-place'
                    ? `${region}에는 ${artists.find((a) => a.artistId === artistId)?.name ?? '고른 아티스트'} 장소가 아직 없어서, 이 지역의 다른 성지를 보여 드려요.`
                    : `${region}에는 성지 장소가 아직 없어서, 이 지역 맛집으로 보여 드려요.`}</p>
            )}
            {mode === 'tour' && error && (
                <KrideStatePanel
                    kind="error"
                    title="장소를 불러오지 못했어요"
                    description={error}
                    primaryAction={{ label: '다시 시도', onClick: () => setTourAttempt((n) => n + 1) }}
                />
            )}
            {mode === 'ai' && aiLoading && <RouteSkeleton label="AI가 하루 코스를 짜는 중이에요" note="AI가 하루 코스를 짜는 중이에요… 최대 2분 정도 걸릴 수 있고, 고른 조건은 그대로예요." />}
            {mode === 'ai' && aiError && (
                <KrideStatePanel
                    kind={aiErrorKind === 'login' ? 'forbidden' : aiErrorKind === 'candidates' || aiErrorKind === 'no-route' ? 'empty-first' : 'error'}
                    title={aiErrorKind === 'login' ? '로그인 후 AI 코스를 받을 수 있어요' : aiErrorKind === 'forbidden' ? 'AI 코스는 지금 테스트 계정에서만 받을 수 있어요' : aiErrorKind === 'candidates' || aiErrorKind === 'no-route' ? '추천 자료가 아직 없어요' : 'AI 코스를 불러오지 못했어요'}
                    description={aiError}
                    context={<KrideStateChips label="고른 조건" items={[{ text: region, accent: true }, { text: purpose }, { text: duration }]} />}
                    primaryAction={aiErrorKind === 'login'
                        ? { label: '로그인하기', onClick: openCourseLogin }
                        : aiErrorKind === 'candidates' || aiErrorKind === 'no-route' || aiErrorKind === 'forbidden'
                            ? { label: '기본 코스 보기', onClick: () => setMode('tour') }
                            : ['consent', 'unsupported', 'validation', 'forbidden'].includes(aiErrorKind ?? '')
                            ? { label: '조건 확인하기', onClick: () => setAiError(null) }
                            : { label: '다시 시도', onClick: retryAi }}
                    secondaryAction={aiErrorKind === 'server' ? { label: '기본 코스 보기', onClick: () => setMode('tour') } : undefined}
                />
            )}

            {mode !== 'road' && mode !== 'saved' && (mode === 'ai' || (!loading && !error)) && !(mode === 'ai' && (aiLoading || aiError)) && (
                <>
                    {mode === 'ai' && aiSources.length > 0 && <details><summary>추천 자료 출처와 확인 시각</summary><p>공개 장소 근거 · 영업시간과 여행 지출은 별도 확인이 필요합니다.</p><ul>{aiSources.map(p => <li key={p.id}><a href={p.sourceUrl} target="_blank" rel="noopener noreferrer">{p.name}</a> · 확인 {p.verifiedAt}</li>)}</ul></details>}
                    {markers.length > 0 && (
                        <div className="route-summary">
                            <SummaryCard value={String(markers.length)} label="방문지" accent />
                            <SummaryCard value={formatMinutes(dayGroups.reduce((sum, g) => sum + estimateMinutes(g.markers), 0))} label={dayGroups.length > 1 ? `예상 소요 · ${dayGroups.length}일 합계` : '예상 소요'} />
                            <SummaryCard value={`${Math.round(dayGroups.reduce((sum, g) => sum + routeDistanceKm(g.markers), 0) * 10) / 10}km`} label="이동 거리" />
                        </div>
                    )}

                    {mapData && (
                        <div className="route-result-map">
                            <RouteMap data={mapData} onSelect={selectStop} />
                        </div>
                    )}

                    {markers.length > 0 && (
                        <div className="route-days" ref={timelineRoot}>
                            {dayGroups.map((g) => {
                                const open = openDays[g.day] ?? true;
                                return (
                                    <div key={g.day} className="route-day">
                                        <MotionButton
                                            type="button"
                                            onClick={() => setOpenDays((p) => ({ ...p, [g.day]: !open }))}
                                            aria-expanded={open}
                                            className="route-day__toggle"
                                        >
                                            <span className="route-day__title">Day {g.day} · {g.markers.length}곳</span>
                                            <span className="route-day__caret" aria-hidden="true">{open ? '▲' : '▼'}</span>
                                        </MotionButton>
                                        {open && (
                                            <div className="route-day__list">
                                                {g.markers.length > 1 && <span className="route-day__line" aria-hidden="true" />}
                                                {g.markers.map((m, stopIndex) => {
                                                    const next = g.markers[stopIndex + 1];
                                                    return (
                                                        // 코스를 다시 만들면 그대로인 카드는 가만히 있고, 순서가 바뀐 카드만 새 자리로 옮겨 간다.
                                                        <motion.div layout="position" transition={{layout: {duration: 0.2}}} key={m.id} className="route-stop" data-selected={selectedStopId === m.id} style={{animationDelay: `${stopIndex < 6 ? stopIndex * 40 : 0}ms`}}>
                                                            <span className="route-stop__index">{m.index + 1}</span>
                                                            <div className="route-stop__body">
                                                                <MotionButton type="button" className="route-stop__name" aria-label={`${m.name} 지도에서 선택`} aria-pressed={selectedStopId === m.id}
                                                                    onClick={() => window.dispatchEvent(new CustomEvent(ROUTE_MARKER_SELECT_EVENT, {detail: {id: m.id}}))}>{m.name}</MotionButton>
                                                                <p className="route-stop__meta">
                                                                    {[m.slot ? (SLOT_LABEL[m.slot] ?? m.slot) : null, m.address].filter(Boolean).join(' · ')}
                                                                </p>
                                                                {m.selectionReason && <p className="route-stop__why">선정 이유 · {m.selectionReason}</p>}
                                                                {m.aiReason && <p className="route-stop__ai-why">AI 설명 · {m.aiReason}</p>}
                                                                <MotionButton type="button" className="route-stop__directions" aria-label={m.name + ' 길찾기'}
                                                                    onClick={() => openDirections({id: m.id, name: m.name, address: m.address, lat: m.lat, lon: m.lng})}>여기로 길찾기</MotionButton>
                                                                {/* 도착 카드: 이 장소에서 다음 장소로 나설 때 가장 빠른 차. 좌표가 없으면 붙이지 않는다. */}
                                                                {readTransitCoords(m) && <ArrivalCard id={`arrival-${m.id}`} data={m} />}
                                                                {next && <p className="route-stop__leg">↓ {legLabel(haversineKm(m, next))}</p>}
                                                            </div>
                                                        </motion.div>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </>
            )}

            {mode === 'ai' && !!aiData && !aiLoading && !aiError && (
                <StartRouteTrip markers={markers} course={aiData} title={`${visitDate} ${region} AI 코스`} travelDate={visitDate} />
            )}

            {mode !== 'road' && mode !== 'saved' && (mode === 'tour' || !!aiData) && (
                <div className="route-actions">
                    {mode === 'ai' && <PhotoVideoCourseLink data={aiData} />}
                    <MotionButton type="button" className="route-pill" onClick={() => openDirections()}>길 찾기</MotionButton>
                    <KakaoShareButton text="Kride에서 추천받은 하루 코스를 확인해 보세요!" path="/view/ROUTE_PLANNER" />
                    {/* 2026-12-12: 동선 액션 바의 약속 시간(시간 설정)도 우선 숨김(display:none) */}
                    <Link hidden className="route-pill route-actions__link kride-entry-hidden" href="/view/SET_TIME_PAGE">약속 시간</Link>
                </div>
            )}
        </div>
    );
}

function RouteSkeleton({ label, note }: { label: string; note?: string }) {
    return (
        <div className="route-skeleton" role="status" aria-live="polite" aria-label={label}>
            {note && <p className="route-skeleton__note">{note}</p>}
            <div className="route-summary"><Skeleton height={54} /><Skeleton height={54} /><Skeleton height={54} /></div>
            <Skeleton height={240} />
            <Skeleton height={44} />
            <Skeleton height={44} />
        </div>
    );
}

function SummaryCard({ value, label, accent }: { value: string; label: string; accent?: boolean }) {
    return (
        <div className="route-summary__card">
            <div className={`route-summary__value${accent ? ' route-summary__value--accent' : ''}`}>{value}</div>
            <div className="route-summary__label">{label}</div>
        </div>
    );
}
