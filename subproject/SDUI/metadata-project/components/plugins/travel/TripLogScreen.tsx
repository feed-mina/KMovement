'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { ScreenControllerProps } from '@/components/screens/types';
import { MotionButton } from '@/components/motion/KrideMotion';
import KrideStatePanel from '@/components/fields/kride/atoms/KrideStatePanel';
import { useTravelAccountSync, useTravelIdentity } from '@/lib/travel/useTravelAccountSync';
import { deleteTrip, listTrips, saveTrip, setActiveTrip, tripProgress, type Trip } from '@/lib/travel/trips';
import { rememberCourseDraft } from '@/lib/travel/savedPlaces';

const STATUS_MARK: Record<string, string> = { VISITED: '✓', SKIPPED: '—', REPLACED: '↺', PLANNED: '○' };
const REASON_LABEL: Record<string, string> = { rain: '비', waiting: '웨이팅', closed: '임시 휴무', other: '' };

/** 내 여행 기록 (프로토타입 04, 새 화면 /view/TRIP_LOG). */
export default function TripLogScreen(_props: ScreenControllerProps) {
    const identity = useTravelIdentity();
    if (identity === 'loading') return <p role="status">로그인 상태를 확인하는 중…</p>;
    return <TripLogScreenContent key={identity} {..._props} />;
}
function TripLogScreenContent(_props: ScreenControllerProps) {
    const router = useRouter();
    const [trips, setTrips] = useState<Trip[] | null>(null);
    const [openId, setOpenId] = useState<string | null>(null);
    const accountSync = useTravelAccountSync();

    useEffect(() => {
        queueMicrotask(() => {
            const list = listTrips();
            setTrips(list);
            setOpenId((current) => (current && list.some((t) => t.id === current) ? current : list[0]?.id ?? null));
        });
    }, [accountSync.version]);

    if (accountSync.state === 'syncing' || trips === null) return <div className="page-wrap trip-log"><p role="status">여행 기록을 불러오는 중…</p></div>;

    const done = trips.filter((t) => tripProgress(t).state === '완료').length;
    const open = trips.find((t) => t.id === openId);

    const setMemo = (trip: Trip, stopId: string, memo: string) => {
        const next = { ...trip, stops: trip.stops.map((s) => (s.id === stopId ? { ...s, memo } : s)) };
        setTrips((list) => list?.map((t) => (t.id === trip.id ? next : t)) ?? null);
    };
    const persist = (trip: Trip) => saveTrip(trip);
    const reuse = (trip: Trip) => {
        rememberCourseDraft(trip.stops.filter((s) => s.status !== 'REPLACED').map((s) => ({
            id: s.id, title: s.title, addr: s.addr, lat: s.lat, lng: s.lng, areaCode: s.areaCode, savedAt: Date.now(),
        })));
        router.push('/view/ROUTE_PLANNER?from=saved');
    };
    const resume = (trip: Trip) => { setActiveTrip(trip.id); router.push('/view/TRIP_LIVE'); };
    const remove = (trip: Trip) => {
        deleteTrip(trip.id);
        setTrips((list) => list?.filter((t) => t.id !== trip.id) ?? null);
        if (openId === trip.id) setOpenId(null);
    };

    return (
        <div className="page-wrap trip-log">
            <header className="trip-live__head">
                <div>
                    <span className="trip-live__eyebrow">마이 · 내 여행</span>
                    <h1>내 여행</h1>
                    <p>{done}번 다녀옴 · {accountSync.state === 'synced' ? '내 계정에 저장돼요' : accountSync.state === 'pending' || accountSync.state === 'error' ? '동기화 대기 · 이 계정의 브라우저에 보관' : '로그인하면 계정에 저장돼요 (지금은 이 브라우저에 보관)'}</p>
                </div>
                <Link className="route-pill" href="/view/BLOCK_BOOK">내 성지 도감</Link>
            </header>

            {(accountSync.state === 'pending' || accountSync.state === 'error') && <button type="button" onClick={accountSync.retry}>계정 저장 다시 시도</button>}
            {trips.length === 0 ? (
                <KrideStatePanel
                    kind="empty-first"
                    title="아직 여행 기록이 없어요"
                    description="저장한 장소로 코스를 만들고 '여행 시작하기'를 누르면, 장소마다 갔다·건너뜀·메모가 여기에 남아요."
                    primaryAction={{ label: '저장한 장소로 코스 만들기', onClick: () => router.push('/view/ROUTE_PLANNER?from=saved') }}
                />
            ) : (
                <ul className="trip-log__list">
                    {trips.map((trip) => {
                        const p = tripProgress(trip);
                        return (
                            <li key={trip.id}>
                                <MotionButton type="button" className="trip-log__item" aria-expanded={openId === trip.id} onClick={() => setOpenId(openId === trip.id ? null : trip.id)}>
                                    <span><strong>{trip.title}</strong><small>{trip.travelDate} · {p.total}곳 중 {p.visited}곳 방문</small></span>
                                    <span className={`trip-log__state trip-log__state--${p.state === '완료' ? 'done' : p.state === '예정' ? 'planned' : 'live'}`}>{p.state}</span>
                                </MotionButton>
                            </li>
                        );
                    })}
                </ul>
            )}

            {open && (
                <section className="trip-log__detail" aria-label={`${open.title} 기록`}>
                    <h2>{open.travelDate} {open.title}</h2>
                    <ol>
                        {open.stops.map((stop) => (
                            <li key={stop.id} className={`trip-stop trip-stop--${stop.status.toLowerCase()}`}>
                                <span aria-hidden="true">{STATUS_MARK[stop.status]}</span>
                                <div>
                                    <strong>{stop.title}</strong>
                                    {stop.status === 'REPLACED' && <small> {REASON_LABEL[stop.reason ?? 'other']}{stop.reason && stop.reason !== 'other' ? '로 ' : ''}{stop.replacedBy}(으)로 바꿈</small>}
                                    {stop.status === 'SKIPPED' && <small> {stop.reason === 'closed' ? '임시 휴무로 ' : ''}건너뜀</small>}
                                    <label className="trip-log__memo">
                                        <input type="text" maxLength={200} placeholder="메모 남기기" aria-label={`${stop.title} 메모`} value={stop.memo ?? ''}
                                            onChange={(e) => setMemo(open, stop.id, e.target.value)} onBlur={() => persist(trips.find((t) => t.id === open.id) ?? open)} />
                                    </label>
                                </div>
                            </li>
                        ))}
                    </ol>
                    <p className="trip-live__note">사진 첨부는 저장 공간 결정 뒤에 열어요.</p>
                    <div className="trip-next__actions">
                        <MotionButton type="button" className="trip-btn trip-btn--primary" onClick={() => reuse(open)}>이 코스 다시 쓰기</MotionButton>
                        {tripProgress(open).state !== '완료' && <MotionButton type="button" className="trip-btn" onClick={() => resume(open)}>여행 중 모드로</MotionButton>}
                        <MotionButton type="button" className="trip-btn" onClick={() => remove(open)}>기록 지우기</MotionButton>
                    </div>
                </section>
            )}
        </div>
    );
}
