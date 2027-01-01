'use client';
import Link from 'next/link';
import { useContext, useEffect, useState } from 'react';
import { AuthContext } from '@/context/AuthContext';
import { fullDate, koreaMinutes, koreaToday } from '@/lib/kpop/concerts';
import { ARRIVE_BEFORE, timeOf } from '@/lib/kpop/showCourse';
import { countdown, findShowDay, mapSearchUrl, nowOf, type ShowDay } from '@/lib/kpop/showDay';
import { directionsUrl } from '@/lib/kpop/venues';
import { listTrips } from '@/lib/travel/trips';
import Icon from './Icon';
import PackList from './PackList';
import { detailHref } from './ShowParts';

const SYNC_EVENT = 'kride:travel-sync-state';

/** 공연 날에만 홈 맨 위에 나오는 검은 화면 (2027-01-01 가이드 6단계, 시안 5번). 저장한 여행에 오늘 공연이 없으면 아무것도 그리지 않는다. */
export default function ConcertDay() {
    const auth = useContext(AuthContext);
    const [state, setState] = useState<{ day?: ShowDay; today: string; now: number } | null>(null);
    const ready = !auth?.isLoading;
    useEffect(() => {
        if (!ready) return undefined;
        const look = () => { const today = koreaToday(); setState({ day: findShowDay(listTrips(), today), today, now: koreaMinutes() }); };
        look();
        const timer = setInterval(look, 30_000);
        window.addEventListener(SYNC_EVENT, look);
        return () => { clearInterval(timer); window.removeEventListener(SYNC_EVENT, look); };
    }, [ready, auth?.isLoggedIn]);
    if (!state?.day) return null;
    const { day, today, now } = state;
    const doing = nowOf(day, now);
    const station = day.known?.station;
    const open = { target: '_blank', rel: 'noopener noreferrer' } as const;
    return (
        <section className="cx cx-day" aria-label="오늘은 공연 날">
            <div className="cx-day__in">
                <p className="cx-day__bar"><b>오늘은 공연 날</b><span>{fullDate(today).slice(6)}</span></p>
                <div className="cx-day__count">
                    {day.showAt === undefined ? <p><b>{day.name}</b>시작 시간은 예매처에서 확인하세요</p>
                        : doing.kind === 'show' ? <p><b>{day.name}</b>{timeOf(day.showAt)}에 시작했어요</p>
                            : <><span className="cx-num">{countdown(day.showAt - now)}</span><p><b>{day.name}</b>공연 시작까지 남은 시간</p></>}
                </div>
                <div className="cx-day__now">
                    {doing.kind === 'stop' && <><h2>지금은 {doing.stop.title}</h2><p>{doing.at === undefined ? '공연장으로 떠나기 전에 들를 곳이에요.' : now < doing.at ? `${timeOf(doing.at)}에 가기로 했어요.` : `${timeOf(doing.at)}부터 둘러보는 시간이에요.`}</p>
                        <a className="cx-btn" href={directionsUrl(doing.stop)} {...open}>길 안내 열기</a></>}
                    {doing.kind === 'go' && <><h2>지금은 공연장으로 갈 시간</h2><p>{day.venue}, {doing.leg && `${doing.from}에서 ${doing.leg.by === 'walk' ? '걸어서' : '지하철·버스로'} 약 ${doing.leg.minutes}분이에요. `}본인 확인 줄이 길 수 있어요.</p>
                        <a className="cx-btn" href={directionsUrl(day.place)} {...open}>길 안내 열기</a></>}
                    {doing.kind === 'show' && <><h2>끝나면 {station ? `${station}으로` : '돌아가는 길을 먼저 확인하세요'}</h2><p>끝나는 시간은 공지에 없어요. 사람이 몰려 역까지 평소보다 오래 걸려요.</p>
                        <a className="cx-btn" href={mapSearchUrl(station ?? day.venue)} {...open}>{station ? '역 위치 보기' : '지도 열기'}</a></>}
                </div>
                <PackList eventId={day.eventId} />
                <nav className="cx-day__quick" aria-label="공연 날 바로 가기">
                    <a href={mapSearchUrl(`${day.venue} 물품보관함`)} {...open}><Icon name="locker" />보관함 찾기</a>
                    <a href={mapSearchUrl(station ?? `${day.venue} 정류장`)} {...open}><Icon name="train" />{station ? '역 찾기' : '정류장 찾기'}</a>
                    <Link href="/view/TRIP_LIVE"><Icon name="route" />오늘 코스</Link>
                    <Link href={detailHref(day.eventId)}><Icon name="ticket" />공연 정보</Link>
                </nav>
                {day.showAt !== undefined && <p className="cx-day__seq"><span><b className="cx-num">{timeOf(day.showAt - ARRIVE_BEFORE)}</b>도착</span><span><b className="cx-num">{timeOf(day.showAt)}</b>공연</span><span><b>정보 없음</b>막차</span></p>}
                <p className="cx-day__last">막차 시간은 모아 둔 자료가 없어요. 나가기 전에 지도 앱이나 역 안내에서 꼭 확인해 주세요.</p>
            </div>
        </section>
    );
}
