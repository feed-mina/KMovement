'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import ArtistReturn from '@/components/plugins/kpop/ArtistReturn';
import { LegacyEventCatalogScreen } from '@/components/plugins/kpop/EventCatalogScreen';
import { SavedToggle } from '@/components/plugins/kpop/PersonalSaved';
import SourceLink from '@/components/plugins/kpop/SourceLink';
import type { ScreenControllerProps } from '@/components/screens/types';
import { dday, koreaToday, monthLabel, priceFrom, priceRange, shortDay, SOURCE_LABEL, weekday, type Show } from '@/lib/kpop/concerts';
import { seatText, stationLine } from '@/lib/kpop/showText';
import { areaCodeOf, directionsUrl, type Venue } from '@/lib/kpop/venues';
import { concertPath } from '@/lib/seo/concertPaths';
import { shortAddress } from './artistPlaces';
import Icon from './Icon';
import LangMenu from './LangMenu';
import PackList from './PackList';
import PartnerRows from './PartnerRows';
import SaleCalendarLink from './SaleCalendarLink';
import { useShow, useSpots } from './showData';
import { actLine, courseHref, coverClass, detailHref, KopisSource, PlaceRow, PosterName } from './ShowParts';

const LIST = '/view/KPOP_EVENTS';
const TABS = [['about', '개요'], ['go', '가는 길'], ['back', '돌아오는 길'], ['pack', '준비']] as const;
type Tab = (typeof TABS)[number][0];
const NEAR_KM = 3;

/** 공연 상세 (2027-01-01 가이드 3단계, 시안 3번). 한국 공연이 아니면 원래 상세 화면을 쓴다. */
export default function ShowDetailScreen(props: ScreenControllerProps) {
    const { status, show, eventId, today, retry } = useShow(props.refId);
    const search = useSearchParams();
    const from = search.get('returnEvents');
    const back = from && /^\/view\/KPOP_EVENTS(?:\?[^#]*)?$/.test(from) ? from : LIST;
    if (status === 'abroad') return <LegacyEventCatalogScreen {...props} />;
    if (!show || !eventId) {
        return (
            <section className="page-wrap cx" aria-label="공연 상세">
                <p><Link className="cx-artist__back" href={back}><Icon name="back" />공연 목록으로</Link></p>
                {status === 'loading' && <p role="status">공연을 불러오고 있어요…</p>}
                {status === 'missing' && <div className="cx-note"><p role="status">공연을 찾을 수 없어요. 주소를 확인하거나 목록으로 돌아가 주세요.</p></div>}
                {status === 'error' && <div className="cx-note" role="alert"><p>공연을 불러오지 못했어요.</p><button type="button" className="cx-btn" onClick={retry}>다시 시도</button></div>}
            </section>
        );
    }
    return <Detail show={show} eventId={eventId} today={today ?? koreaToday()} back={back} />;
}

function Detail({ show, eventId, today, back }: { show: Show; eventId: number; today: string; back: string }) {
    const router = useRouter();
    const [tab, setTab] = useState<Tab>('about');
    const { venue, status, spots, retry } = useSpots(show);
    const round = show.rounds.find((item) => item.id === eventId) ?? show.rounds[0];
    const ended = round.date < today;
    const near = spots.filter((spot) => spot.km <= NEAR_KM);
    const seller = show.seller ? `${show.seller}에서 예매` : show.ticketUrl ? '예매처에서 예매' : '예매처 확인 중';

    return (
        <section className={`page-wrap cx cx-detail ${coverClass(show.artist)}`} aria-label={`${show.name} 공연 상세`}>
            <ArtistReturn />
            <header className="cx-detail__hero cx-cover">
                <div className="cx-ticket__top"><span className="cx-hero-links"><Link className="cx-artist__back" href={back}><Icon name="back" />공연 목록으로</Link><LangMenu className="cx-artist__back" path={(lang) => concertPath(show.id, lang)} /></span><SavedToggle kind="events" itemRef={eventId} guestPrompt saveLabel="♡ 저장" savedLabel="♥ 저장됨" /></div>
                <div className="cx-ticket__name">
                    <span className="cx-dday">{dday(round.date, today)}</span>
                    <PosterName show={show} as="h1" max={92} />
                    <p>{[actLine(show), show.title].filter(Boolean).join(' · ')}</p>
                </div>
            </header>
            <div className="cx-days" role="group" aria-label="날짜 고르기">
                {show.rounds.map((item) => (
                    <button key={item.id} type="button" aria-pressed={item.id === round.id} onClick={() => router.replace(`${detailHref(item.id)}?returnEvents=${encodeURIComponent(back)}`, { scroll: false })}>
                        <span className="cx-num">{Number(item.date.slice(8))}</span><span><b>{item.time ?? '시간 확인 중'}</b>{monthLabel(item.date)} {weekday(item.date)}</span>
                    </button>
                ))}
            </div>
            <dl className="cx-facts">
                <div><dt>장소</dt><dd><b>{show.venue || '확인 중'}</b> {venue ? venue.address.split(' ').slice(0, 2).join(' ') : show.region}</dd></div>
                <div><dt>가격</dt><dd><b>{priceRange(show)}</b>{show.age && ` ${show.age}`}{seatText(show) && <small>{seatText(show)}</small>}</dd></div>
                <div><dt>예매</dt><dd><b>{show.seller ?? '확인 중'}</b>{show.ticketUrl && <> <a href={show.ticketUrl} target="_blank" rel="noopener noreferrer">예매처 열기 ↗</a></>}{show.globalUrl && <> <a href={show.globalUrl} target="_blank" rel="noopener noreferrer">해외 팬용 ↗</a></>}</dd></div>
                {show.opens.map((open) => <div key={open.label + open.date}><dt>예매 열림</dt><dd><b>{open.label}</b> {shortDay(open.date)} {weekday(open.date)}요일 {open.time}</dd></div>)}
            </dl>
            {show.source
                ? <p className={`cx-trust cx-trust--${show.source}`}>{show.source !== 'reference' && <Icon name="check" size={16} />}<span>{SOURCE_LABEL.ko[show.source]}에서 확인{show.checkedOn && `, ${show.checkedOn.slice(0, 4)}년 ${shortDay(show.checkedOn)}`}</span><SourceLink url={show.sourceUrl} description={`확인처 ${SOURCE_LABEL.ko[show.source]}`} /></p>
                : <p className="cx-trust cx-trust--reference">확인한 곳을 아직 적지 못했어요.</p>}
            <SaleCalendarLink show={show} />
            <div className="cx-tabs" role="tablist" aria-label="공연 정보">
                {TABS.map(([key, label]) => <button key={key} id={`show-tab-${key}`} type="button" role="tab" aria-selected={tab === key} aria-controls="show-panel" onClick={() => setTab(key)}>{label}</button>)}
            </div>
            <div id="show-panel" role="tabpanel" aria-labelledby={`show-tab-${tab}`}>
                {tab === 'about' && (!venue ? <p className="cx-note">공연장 위치를 아직 확인하지 못해서 가까운 장소를 보여 드리지 못해요.</p> : <>
                    <div className="cx-head"><h2>{NEAR_KM}km 안 K-POP 장소 {status === 'ready' && <em>{near.length}곳</em>}</h2></div>
                    {status === 'loading' && <p role="status">가까운 장소를 찾고 있어요…</p>}
                    {status === 'error' && <div className="cx-note" role="alert"><p>장소를 불러오지 못했어요.</p><button type="button" className="cx-btn" onClick={retry}>장소 다시 불러오기</button></div>}
                    {status === 'ready' && near.length === 0 && <p className="cx-note">{NEAR_KM}km 안에는 모아 둔 장소가 아직 없어요.</p>}
                    <div className="cx-places">{near.slice(0, 5).map((spot) => <PlaceRow key={spot.id} title={spot.title} note={[spot.artist, spot.km < 0.1 ? '바로 근처' : `약 ${spot.km.toFixed(1)}km`].filter(Boolean).join(' · ')} status={spot.status} artist={spot.title} />)}</div>
                </>)}
                {tab === 'about' && <PartnerRows areaCode={venue?.areaCode ?? areaCodeOf(show.region)} />}
                {tab === 'go' && <WayThere venue={venue} show={show} />}
                {tab === 'back' && <WayBack venue={venue} />}
                {tab === 'pack' && <PackList eventId={round.id} />}
            </div>
            <KopisSource shows={[show]} />
            <div className="cx-buy">
                <p><b>{priceFrom(show)}</b>{seller}</p>
                {ended ? <span className="cx-btn cx-btn--line" aria-disabled="true">끝난 공연이에요</span> : <Link className="cx-btn" href={courseHref(round.id)}>이 공연으로 코스 만들기</Link>}
            </div>
        </section>
    );
}

function WayThere({ venue, show }: { venue?: Venue; show: Show }) {
    if (!venue) return <p className="cx-note">공연장 위치를 아직 확인하지 못했어요. 예매처 안내를 봐 주세요.</p>;
    const station = stationLine(venue);
    return (
        <div className="cx-way">
            <p><b>{show.venue}</b>{venue.address}</p>
            <p><b>{station.head}</b>{station.note}</p>
            <a className="cx-btn cx-btn--line" href={directionsUrl({ title: venue.name, lat: venue.lat, lng: venue.lng })} target="_blank" rel="noopener noreferrer">카카오맵으로 길찾기 ↗</a>
        </div>
    );
}

export function WayBack({ venue }: { venue?: Venue }) {
    return (
        <div className="cx-way">
            <p><b>{venue?.station ? `${venue.station}에서 타요` : '돌아가는 길'}</b>공연이 끝나는 시간은 공지에 없어서 적지 않았어요. 사람이 몰려 역까지 평소보다 오래 걸려요.</p>
            <p className="cx-last"><Icon name="moon" /><span><b>막차 정보 없음</b>막차 시간은 아직 모아 둔 자료가 없어요. 나가기 전에 지도 앱이나 역 안내에서 꼭 확인해 주세요.</span></p>
        </div>
    );
}
