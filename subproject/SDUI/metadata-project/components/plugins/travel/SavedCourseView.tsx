'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { MotionButton } from '@/components/motion/KrideMotion';
import KrideStatePanel from '@/components/fields/kride/atoms/KrideStatePanel';
import AdSlot from '@/components/ads/AdSlot';
import { consumeCourseDraft, readSavedPlaces, type SavedPlace } from '@/lib/travel/savedPlaces';
import {
    buildCourse, countConflicts, DEFAULT_START_MINUTES, formatClock, formatIntervals,
    seoulToday, STOP_STATUS_LABEL, type VisitHours,
} from '@/lib/travel/savedCourse';
import { BOOKING_LABEL, bookingLinks, recordBookingClick } from '@/lib/travel/booking';
import { useTravelAccountSync, useTravelIdentity } from '@/lib/travel/useTravelAccountSync';
import { createTrip } from '@/lib/travel/trips';
import { trackEvent } from '@/lib/analytics/dataLayer';

const START_OPTIONS = [9, 10, 11, 13, 15].map((h) => h * 60);

/** 저장한 장소로 하루 코스 (프로토타입 02). 동선 화면의 "저장한 장소" 방식. */
export default function SavedCourseView() {
    const identity = useTravelIdentity();
    if (identity === 'loading') return <p role="status">로그인 상태를 확인하는 중…</p>;
    return <SavedCourseContent key={identity} />;
}
function SavedCourseContent() {
    const router = useRouter();
    const [places, setPlaces] = useState<SavedPlace[] | null>(null);
    const [fromDraft, setFromDraft] = useState(false);
    const [date, setDate] = useState('');
    const [start, setStart] = useState(DEFAULT_START_MINUTES);
    const [hours, setHours] = useState<Record<string, VisitHours>>({});
    const [hoursState, setHoursState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
    const accountSync = useTravelAccountSync();

    useEffect(() => {
        queueMicrotask(() => {
            const draft = consumeCourseDraft();
            setFromDraft(Boolean(draft?.length));
            setPlaces(draft?.length ? draft : readSavedPlaces());
            setDate(seoulToday());
        });
    }, []);

    // 로그인해서 계정 저장 장소와 맞춘 뒤에는 그 목록으로 다시 그린다(다시 쓰는 코스는 그대로).
    useEffect(() => {
        if (accountSync.version === 0) return;
        if (fromDraft) return;
        queueMicrotask(() => { setFromDraft(false); setPlaces(readSavedPlaces()); });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [accountSync.version]);

    const placeKey = places?.map((p) => p.id).join('|') ?? '';
    useEffect(() => {
        if (!places || places.length === 0) return;
        let alive = true;
        queueMicrotask(() => { if (alive) setHoursState('loading'); });
        fetch('/api/kride/visit-hours', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ places: places.map((p) => ({ id: p.id, name: p.title, lat: p.lat, lon: p.lng })) }),
        })
            .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
            .then((body) => { if (alive) { setHours(body?.hours ?? {}); setHoursState('ready'); } })
            .catch(() => { if (alive) { setHours({}); setHoursState('error'); } });
        return () => { alive = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [placeKey]);

    const stops = useMemo(() => (places && date ? buildCourse(places, hours, date, start) : []), [places, hours, date, start]);
    const conflicts = countConflicts(stops);
    const unknown = stops.filter((s) => s.status === 'unknown').length;

    useEffect(() => {
        if (hoursState !== 'ready' || stops.length === 0) return;
        trackEvent('saved_course_build', { place_count: stops.length, conflict_count: conflicts, unknown_count: unknown });
        // 같은 결과를 여러 번 세지 않도록 운영시간을 받은 직후 한 번만 보낸다.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [hoursState]);

    if (accountSync.state === 'syncing' || places === null) return <p role="status" className="saved-course__loading">저장한 장소를 불러오는 중…</p>;
    if (places.length === 0) {
        return (
            <KrideStatePanel
                kind="empty-first"
                title="아직 코스로 보낼 저장 장소가 없어요"
                description="탐색 화면에서 마음에 드는 곳의 ♥ 를 누르면 여기서 가까운 순서로 이어 드려요. 로그인하면 저장 장소가 계정에 남아요."
                primaryAction={{ label: '탐색에서 장소 저장하기', onClick: () => router.push('/view/TOUR_EXPLORE?category=HOLY') }}
            />
        );
    }

    const first = stops[0]?.place;
    const startTrip = () => {
        const trip = createTrip({
            title: `${date} 저장 장소 코스`,
            travelDate: date,
            source: 'saved',
            places: stops.filter((s) => s.status !== 'closed-day').map((s) => ({ ...s.place, plannedTime: formatClock(s.arrive) })),
        });
        trackEvent('trip_start', { place_count: trip.stops.length, source: 'saved_course' });
        router.push('/view/TRIP_LIVE');
    };

    return (
        <section className="saved-course" aria-label="저장한 장소 코스">
            <div className="saved-course__head">
                <div>
                    <h2>내 코스 · {fromDraft ? '다시 쓰는 코스' : `저장한 ${places.length}곳`}</h2>
                    <p>가까운 곳부터 잇고, 운영시간과 부딪히면 표시해요. 구간 시간은 1km에 15분으로 어림한 값이에요.</p>
                </div>
                <div className="saved-course__controls">
                    <label>방문 날짜 <input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
                    <label>출발 시각
                        <select value={start} onChange={(e) => setStart(Number(e.target.value))}>
                            {START_OPTIONS.map((m) => <option key={m} value={m}>{formatClock(m)}</option>)}
                        </select>
                    </label>
                </div>
            </div>

            <p className={`saved-course__check saved-course__check--${conflicts > 0 ? 'warn' : 'ok'}`} role="status">
                {hoursState === 'loading' && '운영시간을 확인하는 중…'}
                {hoursState === 'error' && '운영시간 자료를 불러오지 못했어요. 순서만 정했어요.'}
                {hoursState === 'ready' && (conflicts > 0
                    ? `${conflicts}곳이 이날 휴무이거나 도착 시각에 문을 닫아요. 날짜나 출발 시각을 바꿔 보세요.`
                    : `문 닫힌 시간에 도착하는 곳은 없어요.${unknown > 0 ? ` 운영시간 자료가 없는 ${unknown}곳은 직접 확인해 주세요.` : ''}`)}
            </p>

            <ol className="saved-course__stops">
                {stops.map((stop, index) => {
                    const verified = stop.hours?.status === 'verified';
                    return (
                        <li key={stop.place.id} className={`saved-stop saved-stop--${stop.status}`}>
                            <span className="saved-stop__time">{formatClock(stop.arrive)}</span>
                            <div className="saved-stop__body">
                                <strong>{index + 1}. {stop.place.title}</strong>
                                <p className="saved-stop__hours">
                                    {stop.hours ? `${formatIntervals(stop.todayIntervals)}` : '운영시간 자료 없음'}
                                    {stop.hours && <span className={`saved-stop__basis saved-stop__basis--${verified ? 'verified' : 'pending'}`}>{verified ? '검수 완료' : '시간 확인 필요'}</span>}
                                </p>
                                <p className="saved-stop__status">{STOP_STATUS_LABEL[stop.status]}{stop.status === 'wait' ? ` · ${formatClock(stop.arrive)}에 열어요` : ''}</p>
                                {stop.hours?.note && <p className="saved-stop__note">{stop.hours.note}</p>}
                                {stop.legKm !== undefined && (
                                    <p className="saved-stop__leg">↓ {stop.legKm <= 1.5 ? '🚶 도보' : '🚇 이동'} {stop.legKm}km · 약 {stop.legMinutes}분</p>
                                )}
                            </div>
                        </li>
                    );
                })}
            </ol>

            <AdSlot placement="COURSE_NEAR" />

            {first && (
                <div className="saved-course__booking" aria-label="외부 예약 연결">
                    {bookingLinks(first).map((link) => (
                        <a key={link.category} href={link.url} target="_blank" rel={link.ad ? 'noopener noreferrer sponsored' : 'noopener noreferrer'}
                            onClick={() => recordBookingClick(link.category, first.id, 'saved_course')}>
                            <span className="saved-course__booking-tag">{[link.ad, BOOKING_LABEL[link.category]].filter(Boolean).join(' · ')}</span>
                            <strong>{link.label}</strong>
                            <span>{link.note} · 외부 사이트로 이동</span>
                        </a>
                    ))}
                </div>
            )}

            <div className="saved-course__actions">
                <MotionButton type="button" className="saved-course__start" onClick={startTrip}>여행 시작하기 (여행 중 모드)</MotionButton>
                <Link className="route-pill" href="/view/TOUR_EXPLORE?category=HOLY">장소 더 고르기</Link>
                <Link className="route-pill" href="/view/TRIP_LOG">내 여행 기록</Link>
            </div>
        </section>
    );
}
