'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ScreenControllerProps } from '@/components/screens/types';
import { MotionButton } from '@/components/motion/KrideMotion';
import KrideStatePanel from '@/components/fields/kride/atoms/KrideStatePanel';
import { haversineKm } from '@/components/fields/kride/maps/routeSummary';
import { fetchHolyPois, fetchRestaurants, fetchTourPois, type TourPoi } from '@/services/tourApi';
import { useTravelAccountSync, useTravelIdentity } from '@/lib/travel/useTravelAccountSync';
import { getActiveTrip, nextStop, replaceStop, setActiveTrip, tripProgress, updateStop, type Trip, type TripStop } from '@/lib/travel/trips';
import { kakaoDirectionsUrl, nearbySearchUrl } from '@/lib/travel/booking';
import { trackEvent } from '@/lib/analytics/dataLayer';

/** 시·도 이름 → TourAPI 시·도 코드 (TourExploreScreen FALLBACK_AREAS 와 같은 체계). */
const AREA_BY_NAME: Record<string, string> = {
    서울: '1', 인천: '2', 대전: '3', 대구: '4', 광주: '5', 부산: '6', 울산: '7', 세종: '8',
    경기: '31', 강원: '32', 충북: '33', 충청북: '33', 충남: '34', 충청남: '34', 경북: '35', 경상북: '35',
    경남: '36', 경상남: '36', 전북: '37', 전라북: '37', 전남: '38', 전라남: '38', 제주: '39',
};

export function areaCodeFor(stop: Pick<TripStop, 'areaCode' | 'addr'>): string {
    if (stop.areaCode) return stop.areaCode;
    const first = stop.addr?.trim().split(/\s+/)[0] ?? '';
    const key = Object.keys(AREA_BY_NAME).find((name) => first.startsWith(name));
    return key ? AREA_BY_NAME[key] : '1';
}

type Filter = 'all' | 'rain' | 'waiting' | 'delay' | 'closed';
const FILTERS: { id: Filter; label: string }[] = [
    { id: 'all', label: '전부' }, { id: 'rain', label: '비' }, { id: 'waiting', label: '웨이팅' },
    { id: 'delay', label: '교통 지연' }, { id: 'closed', label: '임시 휴무' },
];

interface Weather { fallback?: boolean; pop?: number; pty?: string; sky?: string; tmp?: number; weather_label?: string }
interface Alternative { id: string; title: string; addr?: string; lat: number; lng: number; km: number; areaCode?: string }

function nearest(pois: TourPoi[], from: { lat: number; lng: number }, exclude: Set<string>, limit = 3, maxKm = 3): Alternative[] {
    return pois
        .filter((p) => p.mapX != null && p.mapY != null && p.contentId && !exclude.has(p.contentId))
        .map((p) => ({ id: p.contentId!, title: p.title, addr: p.addr, lat: Number(p.mapY), lng: Number(p.mapX), areaCode: p.areaCode, km: 0 }))
        .map((p) => ({ ...p, km: Math.round(haversineKm(from, p) * 10) / 10 }))
        .filter((p) => p.km <= maxKm)
        .sort((a, b) => a.km - b.km)
        .slice(0, limit);
}

/** 여행 중 모드 (프로토타입 03, 새 화면 /view/TRIP_LIVE). */
export default function TripLiveScreen(_props: ScreenControllerProps) {
    const identity = useTravelIdentity();
    if (identity === 'loading') return <p role="status">로그인 상태를 확인하는 중…</p>;
    return <TripLiveScreenContent key={identity} {..._props} />;
}
function TripLiveScreenContent(_props: ScreenControllerProps) {
    const [trip, setTrip] = useState<Trip | null | undefined>(undefined);
    const [filter, setFilter] = useState<Filter>('all');
    const [weather, setWeather] = useState<Weather | null>(null);
    const [alts, setAlts] = useState<{ kind: 'rain' | 'waiting' | 'closed'; items: Alternative[]; state: 'loading' | 'ready' | 'error' } | null>(null);

    const accountSync = useTravelAccountSync();
    useEffect(() => { queueMicrotask(() => setTrip(getActiveTrip() ?? null)); }, [accountSync.version]);
    const next = useMemo(() => nextStop(trip ?? undefined), [trip]);

    useEffect(() => {
        if (!next) return;
        let alive = true;
        fetch(`/api/kride/route/weather?lat=${next.lat}&lon=${next.lng}`)
            .then((res) => (res.ok ? res.json() : null))
            .then((body: Weather | null) => { if (alive) setWeather(body && !body.fallback ? body : null); })
            .catch(() => { if (alive) setWeather(null); });
        return () => { alive = false; };
    }, [next]);

    const rainy = Boolean(weather && ((weather.pop ?? 0) >= 60 || (weather.pty && weather.pty !== '없음')));

    const loadAlternatives = useCallback(async (kind: 'rain' | 'waiting' | 'closed') => {
        if (!next || !trip) return;
        setAlts({ kind, items: [], state: 'loading' });
        const areaCode = areaCodeFor(next);
        const exclude = new Set(trip.stops.map((s) => s.id));
        try {
            const pois = kind === 'waiting'
                ? await fetchRestaurants({ areaCode, numOfRows: 48, pageNo: 1 })
                : kind === 'rain'
                    ? await fetchTourPois({ areaCode, contentTypeId: '14', numOfRows: 48 })
                    : await fetchHolyPois({ areaCode });
            const items = nearest(pois, next, exclude, 3, kind === 'waiting' ? 1 : 3);
            setAlts({ kind, items, state: 'ready' });
        } catch {
            setAlts({ kind, items: [], state: 'error' });
        }
    }, [next, trip]);

    const mark = (stop: TripStop, status: TripStop['status'], reason: TripStop['reason'] = 'other') => {
        if (!trip) return;
        setTrip(updateStop(trip, stop.id, { status, ...(status === 'SKIPPED' ? { reason } : {}) }));
        trackEvent('trip_stop_update', { status, reason: reason ?? 'other' });
        setAlts(null);
    };

    const choose = (alt: Alternative, reason: 'rain' | 'waiting' | 'closed') => {
        if (!trip || !next) return;
        setTrip(replaceStop(trip, next.id, { id: alt.id, title: alt.title, addr: alt.addr, lat: alt.lat, lng: alt.lng, areaCode: alt.areaCode }, reason));
        trackEvent('trip_stop_update', { status: 'REPLACED', reason });
        setAlts(null);
    };

    if (accountSync.state === 'syncing' || trip === undefined) return <div className="page-wrap trip-live"><p role="status">여행 정보를 불러오는 중…</p></div>;
    if (!trip) {
        return (
            <div className="page-wrap trip-live">
                <header className="trip-live__head"><h1>여행 중 모드</h1></header>
                <KrideStatePanel
                    kind="empty-first"
                    title="진행 중인 여행이 없어요"
                    description="동선 화면에서 저장한 장소로 코스를 만든 뒤 '여행 시작하기'를 누르면, 여행 당일 다음 장소와 돌발 상황 카드를 여기서 보여 드려요."
                    primaryAction={{ label: '저장한 장소로 코스 만들기', onClick: () => { window.location.href = '/view/ROUTE_PLANNER?from=saved'; } }}
                    secondaryAction={{ label: '내 여행 기록', onClick: () => { window.location.href = '/view/TRIP_LOG'; } }}
                />
            </div>
        );
    }

    const progress = tripProgress(trip);
    const show = (kind: Filter) => filter === 'all' || filter === kind;

    return (
        <div className="page-wrap trip-live">
            <header className="trip-live__head">
                <div>
                    <span className="trip-live__eyebrow">여행 중 · {trip.travelDate}</span>
                    <h1>{next ? `다음: ${next.title}` : '오늘 코스를 모두 마쳤어요'}</h1>
                    <p>{progress.total}곳 중 {progress.visited}곳 방문</p>
                </div>
                <Link className="route-pill" href="/view/TRIP_LOG">기록 보기</Link>
            </header>

            {next && (
                <section className="trip-next" aria-label="다음 장소">
                    <strong>{next.plannedTime ? `${next.plannedTime} · ` : ''}{next.title}</strong>
                    {next.addr && <p>{next.addr}</p>}
                    <div className="trip-next__actions">
                        <MotionButton type="button" className="trip-btn trip-btn--primary" onClick={() => mark(next, 'VISITED')}>도착했어요 ✓</MotionButton>
                        <MotionButton type="button" className="trip-btn" onClick={() => mark(next, 'SKIPPED')}>건너뛰기</MotionButton>
                        <a className="trip-btn" href={kakaoDirectionsUrl(next)} target="_blank" rel="noopener noreferrer">길찾기</a>
                    </div>
                    <p className="trip-next__note">로그인해서 남긴 기록은 같은 장소에 3명 이상 모이면 사람 수만 다음 추천과 AI 채팅에 써요. 이름과 메모는 쓰지 않아요.</p>
                </section>
            )}

            {next && (
                <>
                    <div className="trip-filters" role="group" aria-label="돌발 상황 고르기">
                        {FILTERS.map((f) => (
                            <MotionButton key={f.id} type="button" className="route-chip" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>{f.label}</MotionButton>
                        ))}
                    </div>

                    <div className="trip-cards">
                        {show('rain') && (weather ? (
                            <article className={`trip-card trip-card--rain${rainy ? ' trip-card--alert' : ''}`}>
                                <h2>{rainy ? '🌧' : '🌤'} {weather.weather_label || weather.sky} {typeof weather.pop === 'number' ? `(강수확률 ${weather.pop}%)` : ''}</h2>
                                <p>{rainy ? `${next.title} 대신 실내 장소를 골라 보세요.` : '지금은 비 소식이 없어요. 일정 그대로 가도 좋아요.'}</p>
                                <MotionButton type="button" className="trip-btn" onClick={() => void loadAlternatives('rain')}>근처 실내 장소 보기</MotionButton>
                            </article>
                        ) : filter === 'rain' && (
                            <article className="trip-card trip-card--muted"><h2>🌦 날씨</h2><p>날씨 정보를 지금 받을 수 없어요. 실내 장소는 아래 버튼으로 찾아볼 수 있어요.</p>
                                <MotionButton type="button" className="trip-btn" onClick={() => void loadAlternatives('rain')}>근처 실내 장소 보기</MotionButton></article>
                        ))}

                        {show('waiting') && (
                            <article className="trip-card">
                                <h2>⏳ 웨이팅이 길어요?</h2>
                                <p>대기 시간 자료는 아직 없어요. 버튼을 누르면 1km 안 다른 맛집을 보여 드려요.</p>
                                <MotionButton type="button" className="trip-btn" onClick={() => void loadAlternatives('waiting')}>웨이팅 길어요</MotionButton>
                            </article>
                        )}

                        {show('delay') && (
                            <article className="trip-card trip-card--muted">
                                <h2>🚇 교통 지연</h2>
                                <p>실시간 지하철·버스 지연 정보는 아직 연결 전이에요. 지금은 지도 앱 길찾기로 다른 교통편을 확인해 주세요.</p>
                                <a className="trip-btn" href={kakaoDirectionsUrl(next)} target="_blank" rel="noopener noreferrer">카카오맵 길찾기</a>
                            </article>
                        )}

                        {show('closed') && (
                            <article className="trip-card">
                                <h2>🚫 오늘 문을 닫았나요?</h2>
                                <p>정기 휴무는 코스를 만들 때 이미 확인했어요. 오늘만 쉬는 곳이면 비슷한 근처 장소를 대신 넣을 수 있어요.</p>
                                <div className="trip-next__actions">
                                    <MotionButton type="button" className="trip-btn" onClick={() => void loadAlternatives('closed')}>오늘 휴무예요 · 대체 장소</MotionButton>
                                    <MotionButton type="button" className="trip-btn" onClick={() => mark(next, 'SKIPPED', 'closed')}>빼고 진행</MotionButton>
                                </div>
                            </article>
                        )}
                    </div>

                    {alts && (
                        <section className="trip-alts" aria-live="polite" aria-label="대체 장소">
                            <h2>{alts.kind === 'waiting' ? '1km 안 다른 맛집' : alts.kind === 'rain' ? '근처 실내 장소' : '근처 대체 장소'}</h2>
                            {alts.state === 'loading' && <p role="status">찾는 중…</p>}
                            {alts.state === 'error' && <p role="alert">장소를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.</p>}
                            {alts.state === 'ready' && alts.items.length === 0 && <p>가까운 곳에서 찾지 못했어요.</p>}
                            <ul>
                                {alts.items.map((alt) => (
                                    <li key={alt.id}>
                                        <span><strong>{alt.title}</strong> · {alt.km}km</span>
                                        <MotionButton type="button" className="trip-btn trip-btn--primary" onClick={() => choose(alt, alts.kind)}>여기로 바꾸기</MotionButton>
                                    </li>
                                ))}
                            </ul>
                            <p className="trip-alts__note">근처 다른 여행객이 고른 비율은 선택 기록이 쌓이면 보여 드려요.</p>
                        </section>
                    )}

                    <section className="trip-facilities" aria-label="주변 편의시설">
                        <h2>주변 찾기</h2>
                        <p>화장실·흡연·금연구역 자료는 아직 없어 지도 검색으로 연결해요.</p>
                        <div className="trip-next__actions">
                            {[['🚻', '화장실', '공중화장실'], ['🚬', '흡연구역', '흡연구역'], ['🚭', '금연구역', '금연구역']].map(([icon, label, keyword]) => (
                                <a key={label} className="trip-btn" href={nearbySearchUrl(keyword, next)} target="_blank" rel="noopener noreferrer">{icon} {label}</a>
                            ))}
                        </div>
                    </section>
                </>
            )}

            {!next && (
                <div className="trip-next__actions">
                    <MotionButton type="button" className="trip-btn trip-btn--primary" onClick={() => { setActiveTrip(null); window.location.href = '/view/TRIP_LOG'; }}>여행 마치고 기록 보기</MotionButton>
                </div>
            )}

            <ol className="trip-stops" aria-label="오늘 코스">
                {trip.stops.map((stop) => (
                    <li key={stop.id} className={`trip-stop trip-stop--${stop.status.toLowerCase()}`}>
                        <span>{stop.status === 'VISITED' ? '✓' : stop.status === 'SKIPPED' ? '—' : stop.status === 'REPLACED' ? '↺' : '○'}</span>
                        <span>{stop.plannedTime ? `${stop.plannedTime} ` : ''}{stop.title}{stop.replacedBy ? ` → ${stop.replacedBy}` : ''}</span>
                    </li>
                ))}
            </ol>
            <p className="trip-live__note">{accountSync.state === 'synced' ? '여행 기록은 내 계정에 저장돼요.' : accountSync.state === 'pending' || accountSync.state === 'error' ? '동기화되지 않은 변경을 이 계정의 브라우저에 보관 중이에요.' : '여행 기록은 이 브라우저에 보관돼요. 로그인하면 계정에 저장돼요.'}</p>
            {(accountSync.state === 'pending' || accountSync.state === 'error') && <button type="button" onClick={accountSync.retry}>계정 저장 다시 시도</button>}
        </div>
    );
}
