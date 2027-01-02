'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import type { ScreenControllerProps } from '@/components/screens/types';
import { fullDate, koreaToday, type Round, type Show } from '@/lib/kpop/concerts';
import { minutesOf, planShowDay, showStopId, timeOf, type Leg, type PlanStop } from '@/lib/kpop/showCourse';
import { TEXT } from '@/lib/kpop/showText';
import type { Venue } from '@/lib/kpop/venues';
import { intervalsOn, type VisitHours } from '@/lib/travel/savedCourse';
import { createTrip } from '@/lib/travel/trips';
import Icon from './Icon';
import { readHours, useShow, useSpots } from './showData';
import { actLine, coverClass, detailHref, KopisSource, PosterName, StatusChip } from './ShowParts';

const legText = (leg: Leg) => (leg.by === 'walk' ? `걸어서 약 ${leg.minutes}분` : `지하철·버스로 약 ${leg.minutes}분`);
const stopNote = (stop: PlanStop) => [stop.lunch && '점심', stop.spot.artist, stop.openUntil !== undefined && `${timeOf(stop.openUntil)}까지`].filter(Boolean).join(' · ');

/** 공연에서 거꾸로 짠 하루 (2027-01-01 가이드 3단계, 시안 4번). */
export default function ShowCourseScreen({ refId }: ScreenControllerProps) {
    const { status, show, eventId, today, retry } = useShow(refId);
    const round = show?.rounds.find((item) => item.id === eventId);
    const spots = useSpots(show);
    const showAt = minutesOf(round?.time);
    const back = eventId ? detailHref(eventId) : '/view/KPOP_EVENTS';
    const ended = Boolean(round && round.date < (today ?? koreaToday()));

    return (
        <section className={`page-wrap cx cx-course ${coverClass(show?.artist)}`} aria-label="공연 코스 만들기">
            <p><Link className="cx-artist__back" href={back}><Icon name="back" />{round ? `${fullDate(round.date).slice(6)}, ${show?.region}` : '공연으로 돌아가기'}</Link></p>
            {status === 'loading' && <p role="status">공연을 불러오고 있어요…</p>}
            {(status === 'missing' || status === 'abroad') && <p className="cx-note" role="status">이 공연으로는 코스를 만들 수 없어요. 한국 공연 목록에서 골라 주세요.</p>}
            {status === 'error' && <div className="cx-note" role="alert"><p>공연을 불러오지 못했어요.</p><button type="button" className="cx-btn" onClick={retry}>다시 시도</button></div>}
            {show && round && (
                ended ? <p className="cx-note">이미 끝난 공연이에요.</p>
                    : showAt === undefined ? <p className="cx-note">시작 시간이 아직 확인되지 않았어요. 확인되면 공연에서 거꾸로 하루를 짤 수 있어요.</p>
                        : !spots.venue ? <p className="cx-note">공연장 위치를 아직 확인하지 못해서 코스를 만들 수 없어요.</p>
                            : spots.status === 'loading' ? <p role="status">공연장 둘레의 장소를 찾고 있어요…</p>
                                : spots.status === 'error' ? <div className="cx-note" role="alert"><p>장소를 불러오지 못했어요.</p><button type="button" className="cx-btn" onClick={spots.retry}>장소 다시 불러오기</button></div>
                                    : <Planner show={show} round={round} showAt={showAt} venue={spots.venue} spots={spots.spots} />
            )}
        </section>
    );
}

function Planner({ show, round, showAt, venue, spots }: { show: Show; round: Round; showAt: number; venue: Venue; spots: ReturnType<typeof useSpots>['spots'] }) {
    const router = useRouter();
    const [hours, setHours] = useState<Record<string, VisitHours> | null>(null);
    const [skip, setSkip] = useState<ReadonlySet<string>>(new Set());
    const [changing, setChanging] = useState(false);
    useEffect(() => {
        let active = true;
        const abort = new AbortController();
        const timer = setTimeout(() => abort.abort(), 8000);
        readHours(spots, abort.signal).then((found) => { if (active) setHours(found); }).finally(() => clearTimeout(timer));
        return () => { active = false; abort.abort(); clearTimeout(timer); };
    }, [spots]);
    const plan = useMemo(() => planShowDay({ venue, showAt, spots, skip, hours: (spot) => intervalsOn(hours?.[spot.id], round.date) }), [venue, showAt, spots, skip, hours, round.date]);
    if (hours === null) return <p role="status">여는 시간을 확인하고 있어요…</p>;
    const unsure = plan.stops.some((stop) => stop.spot.status !== 'verified' || stop.openUntil === undefined);

    const save = () => {
        createTrip({
            title: `${show.name} 공연 날`, travelDate: round.date, source: 'route',
            places: [
                ...plan.stops.map(({ spot, start }) => ({ id: spot.id, title: spot.title, addr: spot.addr ?? '', lat: spot.lat, lng: spot.lng, areaCode: spot.areaCode, savedAt: Date.now(), plannedTime: timeOf(start) })),
                { id: showStopId(round.id), title: `${show.name} 공연 · ${venue.name}`, addr: venue.address, lat: venue.lat, lng: venue.lng, areaCode: venue.areaCode, savedAt: Date.now(), plannedTime: timeOf(showAt) },
            ],
        });
        router.push('/view/TRIP_LIVE');
    };
    return (
        <>
            <h1>{timeOf(showAt)} 공연에서<br />거꾸로 짠 하루</h1>
            {plan.stops.length === 0 && <p className="cx-note">{skip.size > 0 ? '바꿀 장소가 더 없어요. 처음부터 다시 골라 보세요.' : '이 시간 안에 들를 만한 장소를 둘레에서 찾지 못했어요. 공연만 저장해 두어도 돼요.'}</p>}
            <ol className="cx-strip">
                {plan.stops.map((stop) => (
                    <li key={stop.spot.id}>
                        <div className="cx-stop"><span className="cx-num">{timeOf(stop.start)}</span><div><b>{stop.spot.title}</b><p>{stopNote(stop)}</p><StatusChip status={stop.spot.status} /></div>
                            {changing && <button type="button" className="cx-chip" aria-label={`${stop.spot.title} 대신 다른 곳`} onClick={() => setSkip(new Set([...skip, stop.spot.id]))}>다른 곳</button>}
                        </div>
                        <p className="cx-leg"><Icon name={stop.leg.by === 'walk' ? 'walk' : 'train'} size={16} />{legText(stop.leg)}</p>
                    </li>
                ))}
                <li><div className="cx-stop"><span className="cx-num">{timeOf(plan.arriveAt)}</span><div><b>{venue.name} 도착</b><p>본인 확인과 입장 줄을 생각해 1시간 30분 먼저 가요</p></div></div></li>
                <li className="cx-strip__show cx-cover"><span className="cx-num">{timeOf(showAt)}</span><div><PosterName show={show} max={31} /><p>{[actLine(show), show.venue].filter(Boolean).join(' · ')}</p></div></li>
                <li><div className="cx-stop"><span className="cx-num" aria-hidden="true">→</span><div><b>돌아가는 길</b><p>{venue.station ? `${venue.station}${venue.walk ? `, ${TEXT.ko.walk(venue.walk.exit, venue.walk.minutes)}` : ''}` : venue.stationUnknown ? '가까운 역을 지도에서 먼저 찾아봐 주세요' : '공항버스나 셔틀버스를 미리 확인하세요'}</p></div></div></li>
            </ol>
            <p className="cx-last"><Icon name="moon" /><span><b>막차 정보 없음</b>막차 시간은 모아 둔 자료가 없어요. 지도 앱이나 역 안내에서 꼭 확인해 주세요.</span></p>
            <p className="cx-foot">이동 시간은 곧은 거리로 어림한 값이에요. {unsure && '표시가 없거나 "확인 필요"인 곳은 가기 전에 여는지 확인해 주세요.'}</p>
            <div className="cx-two">
                {changing
                    ? <button type="button" className="cx-btn cx-btn--line" onClick={() => { setChanging(false); }}>다 바꿨어요</button>
                    : <button type="button" className="cx-btn cx-btn--line" disabled={plan.stops.length === 0 && skip.size === 0} onClick={() => { if (plan.stops.length === 0) setSkip(new Set()); setChanging(true); }}>장소 바꾸기</button>}
                <button type="button" className="cx-btn" onClick={save}>이대로 저장</button>
            </div>
            <KopisSource shows={[show]} />
        </>
    );
}
