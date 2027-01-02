import Link from 'next/link';
import type { ReactNode } from 'react';
import SourceLink from '@/components/plugins/kpop/SourceLink';
import JsonLd from '@/components/seo/JsonLd';
import { artistText, clock, dday, groupByWeek, monthWeekday, nextRound, priceFrom, priceRange, shortName, SOURCE_LABEL, type Lang, type Show } from '@/lib/kpop/concerts';
import { PACK, type Spot } from '@/lib/kpop/showCourse';
import { actText, ageText, checkedText, kmText, seatText, sellerText, saleText, stationLine, TEXT, titleText, venueText } from '@/lib/kpop/showText';
import { areaCodeOf, directionsUrl, venueOfShow } from '@/lib/kpop/venues';
import { artistPath, concertPath, concertsPath, type PathOf } from '@/lib/seo/concertPaths';
import { showJsonLd, type Artist } from '@/lib/seo/concerts';
import Icon from './Icon';
import LangMenu from './LangMenu';
import PartnerRows from './PartnerRows';
import SaleCalendarLink from './SaleCalendarLink';
import { artistCover, courseHref, coverClass, detailHref, KopisSource, PlaceRow, PosterName, ShowRowTicket } from './ShowParts';

/**
 * 검색으로 들어오는 공연 화면 (2027-01-01 가이드 5단계, 시안 7번). 한국어, 영어, 일본어, 중국어 번체가 같은 자료와 같은 모양을 쓴다.
 * 서버에서 다 그려서 보내므로 검색 사이트가 날짜와 값을 읽을 수 있고, 로그인이 필요한 일은 KRIDE 화면으로 보낸다.
 */
const NEAR_KM = 3;

function Frame({ lang, path, children }: { lang: Lang; path: PathOf; children: ReactNode }) {
    return (
        <div className="cx-public" lang={lang}>
            <header className="cx-public__bar">
                <Link className="cx-public__brand" href={lang === 'ko' ? '/' : concertsPath(lang)}>KRIDE</Link>
                <LangMenu lang={lang} path={path} />
            </header>
            {children}
        </div>
    );
}
const Failed = ({ lang }: { lang: Lang }) => <div className="cx-note" role="status"><p>{TEXT[lang].failed}</p></div>;

export function PublicConcertList({ lang, shows, today }: { lang: Lang; shows: Show[] | null; today: string }) {
    const text = TEXT[lang];
    return (
        <Frame lang={lang} path={concertsPath}>
            <main className="page-wrap cx cx-list">
                <h1>{text.listTitle}</h1>
                <p className="cx-public__intro">{text.listIntro}</p>
                {shows === null ? <Failed lang={lang} /> : shows.length === 0 ? <div className="cx-note"><p>{text.none}</p></div>
                    : groupByWeek(shows, today, lang).map((week) => (
                        <section key={week.key} className="cx-week" aria-label={week.label}>
                            <h2>{week.label}</h2>
                            <div className="cx-rows">{week.shows.map((show) => <ShowRowTicket key={show.id} show={show} lang={lang} href={concertPath(show.id, lang)} />)}</div>
                        </section>
                    ))}
                {lang === 'ko' && <p className="cx-foot"><Link className="cx-more" href="/view/KPOP_EVENTS">내 아티스트의 공연만 모아 보기</Link></p>}
                <KopisSource shows={shows ?? []} lang={lang} />
            </main>
        </Frame>
    );
}

export function PublicConcertFailed({ lang, path }: { lang: Lang; path: PathOf }) {
    return <Frame lang={lang} path={path}><main className="page-wrap cx"><p><Link className="cx-artist__back" href={concertsPath(lang)}><Icon name="back" />{TEXT[lang].back}</Link></p><Failed lang={lang} /></main></Frame>;
}

export function PublicConcertDetail({ lang, show, spots, today }: { lang: Lang; show: Show; spots: Spot[] | null; today: string }) {
    const text = TEXT[lang];
    const venue = venueOfShow(show);
    const round = nextRound(show, today);
    const ended = round.date < today;
    const near = (spots ?? []).filter((spot) => spot.km <= NEAR_KM).slice(0, 6);
    const station = venue && stationLine(venue, lang);
    const koreanVenue = lang !== 'ko' && venueText(show.venue, lang) !== show.venue ? show.venue : '';
    // 한국어가 아니면 해외 팬이 살 수 있는 예매 화면을 먼저 보여 준다.
    const ticketPages = [{ url: show.globalUrl, label: text.openGlobal }, { url: show.ticketUrl, label: text.openSeller }];
    if (lang === 'ko') ticketPages.reverse();
    const buy = lang === 'ko' ? undefined : show.globalUrl ?? show.ticketUrl;
    return (
        <Frame lang={lang} path={(each) => concertPath(show.id, each)}>
            <JsonLd data={showJsonLd(show, today, lang)} />
            <main className={`page-wrap cx cx-detail ${coverClass(show.artist)}`}>
                <header className="cx-detail__hero cx-cover">
                    <div className="cx-ticket__top"><Link className="cx-artist__back" href={concertsPath(lang)}><Icon name="back" />{text.back}</Link></div>
                    <div className="cx-ticket__name">
                        <span className="cx-dday">{dday(round.date, today, lang)}</span>
                        <PosterName show={show} as="h1" max={92} lang={lang} />
                        <p>{[actText(show, lang), titleText(show, lang)].filter(Boolean).join(' · ')}</p>
                    </div>
                </header>
                <ul className="cx-days cx-days--list" aria-label={text.days}>
                    {show.rounds.map((item) => (
                        <li key={item.id} className={item.date < today ? 'is-past' : undefined}>
                            <span className="cx-num">{Number(item.date.slice(8))}</span><span><b>{item.time ? clock(item.time, lang) : text.timeUnknown}</b>{monthWeekday(item.date, lang)}</span>
                        </li>
                    ))}
                </ul>
                <dl className="cx-facts">
                    <div><dt>{text.venue}</dt><dd><b>{venueText(show.venue, lang)}</b> {koreanVenue && <span lang="ko">{koreanVenue}</span>}</dd></div>
                    <div><dt>{text.price}</dt><dd><b>{priceRange(show, lang)}</b> {ageText(show.age, lang)}{seatText(show, lang) && <small>{seatText(show, lang)}</small>}</dd></div>
                    <div><dt>{text.tickets}</dt><dd><b>{sellerText(show.seller, lang)}</b> {ticketPages.map(({ url, label }) => url && <span key={label}><a href={url} target="_blank" rel="noopener noreferrer">{label}</a> </span>)}</dd></div>
                    {show.opens.map((open) => { const sale = saleText(open, lang); return <div key={open.label + open.date}><dt>{text.saleOpens}</dt><dd><b>{sale.label}</b> {sale.when}</dd></div>; })}
                </dl>
                <SaleCalendarLink show={show} lang={lang} />
                <p className={`cx-trust cx-trust--${show.source ?? 'reference'}`}>{show.source && show.source !== 'reference' && <Icon name="check" size={16} />}<span>{checkedText(show, lang)}</span>{show.source && <SourceLink url={show.sourceUrl} description={`확인처 ${SOURCE_LABEL.ko[show.source]}`} lang={lang} />}</p>
                <p className="cx-id"><b>{text.id}</b> {text.idNote}</p>

                <section aria-labelledby="near">
                    <div className="cx-head"><h2 id="near">{text.near(NEAR_KM)}</h2></div>
                    {!venue ? <p className="cx-note">{text.nearUnknown}</p> : spots === null ? <p className="cx-note">{text.nearFailed}</p> : near.length === 0 ? <p className="cx-note">{text.nearNone(NEAR_KM)}</p> : <>
                        {text.placeNames && <p className="cx-public__intro">{text.placeNames}</p>}
                        <div className="cx-places">{near.map((spot) => <PlaceRow key={spot.id} lang={lang} title={spot.title} note={[artistText(spot.artist, lang), kmText(spot.km, lang)].filter(Boolean).join(' · ')} status={spot.status} artist={spot.title} />)}</div>
                    </>}
                </section>
                <PartnerRows areaCode={venue?.areaCode ?? areaCodeOf(show.region)} lang={lang} />
                <section aria-labelledby="go">
                    <div className="cx-head"><h2 id="go">{text.go}</h2></div>
                    {!venue ? <p className="cx-note">{text.venueUnknown}</p> : (
                        <div className="cx-way">
                            <p><b>{station?.head}</b>{station?.note}</p>
                            <p lang="ko">{venue.address}</p>
                            <a className="cx-btn cx-btn--line" href={directionsUrl({ title: venue.name, lat: venue.lat, lng: venue.lng })} target="_blank" rel="noopener noreferrer">{text.map}</a>
                        </div>
                    )}
                </section>
                <section aria-labelledby="way">
                    <div className="cx-head"><h2 id="way">{text.way}</h2></div>
                    <div className="cx-way"><p>{text.endUnknown}</p><p className="cx-last"><Icon name="moon" /><span><b>{text.lastTrain}</b>{text.lastTrainNote}</span></p></div>
                </section>
                <section aria-labelledby="pack">
                    <div className="cx-head"><h2 id="pack">{text.pack}</h2></div>
                    <ul className="cx-pack">{PACK.map((item) => <li key={item.key}><p><b>{item.name[lang]}</b>{item.note[lang]}</p></li>)}</ul>
                </section>
                <p className="cx-foot"><Link className="cx-more" href={artistPath(show.artistId, lang)}>{text.more(artistText(show.artist, lang))}</Link></p>
                <KopisSource shows={[show]} lang={lang} />
                <div className="cx-buy">
                    <p><b>{priceFrom(show, lang)}</b>{sellerText(show.seller, lang)}</p>
                    {ended ? <span className="cx-btn cx-btn--line" aria-disabled="true">{text.ended}</span>
                        : buy ? <a className="cx-btn" href={buy} target="_blank" rel="noopener noreferrer">{show.globalUrl ? text.openTickets : text.openKorean}</a>
                            : <Link className="cx-btn" href={lang === 'ko' ? courseHref(round.id) : detailHref(round.id)}>{lang === 'ko' ? text.plan : text.openKride}</Link>}
                </div>
            </main>
        </Frame>
    );
}

export function PublicArtist({ lang, artist, shows, today }: { lang: Lang; artist: Artist; shows: Show[]; today: string }) {
    const text = TEXT[lang];
    const name = shortName(artist.name);
    return (
        <Frame lang={lang} path={(each) => artistPath(artist.id, each)}>
            <main className="page-wrap cx cx-artist">
                <header className={`cx-artist__cover cx-cover ${coverClass(name)}`}>
                    <Link className="cx-artist__back" href={concertsPath(lang)}><Icon name="back" />{text.back}</Link>
                    <div className="cx-ticket__name"><PosterName as="h1" show={artistCover(name)} max={104} lang={lang} /></div>
                </header>
                <div className="cx-head"><h2>{text.artistShows(artistText(name, lang))}</h2></div>
                {shows.length === 0 ? <p className="cx-note">{text.artistNone}</p>
                    : <div className="cx-rows">{groupByWeek(shows, today, lang).flatMap((week) => week.shows).map((show) => <ShowRowTicket key={show.id} show={show} lang={lang} href={concertPath(show.id, lang)} />)}</div>}
                <p className="cx-foot"><Link className="cx-btn cx-btn--line" href={`/view/KPOP_ARTIST_DETAIL/${artist.id}`}>{text.artistPlaces}</Link></p>
                <KopisSource shows={shows} lang={lang} />
            </main>
        </Frame>
    );
}
