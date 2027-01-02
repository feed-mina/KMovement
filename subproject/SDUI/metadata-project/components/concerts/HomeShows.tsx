'use client';
import Link from 'next/link';
import { useContext, useMemo, useState } from 'react';
import { AuthContext } from '@/context/AuthContext';
import { SavedToggle } from '@/components/plugins/kpop/PersonalSaved';
import { monthLabel, monthsOf, nextRound, shortName } from '@/lib/kpop/concerts';
import Icon, { type IconName } from './Icon';
import { courseHref, coverClass, detailHref, KopisSource, MiniTicket, ShowTicket } from './ShowParts';
import { useShows } from './useShows';

const SHORTCUTS: Array<{ href: string; icon: IconName; label: string }> = [
    { href: '/view/KPOP_EVENTS', icon: 'ticket', label: '공연 보기' },
    { href: '/view/TOUR_EXPLORE?category=HOLY', icon: 'pin', label: '성지 걷기' },
    { href: '/travel/food', icon: 'bowl', label: '맛집' },
    { href: '/view/KPOP_PRODUCTS', icon: 'bag', label: '굿즈 찾기' },
];

/**
 * 홈 맨 위: 내 아티스트의 다음 한국 공연 (2027-01-01 가이드 4단계, 시안 1번).
 * 한국 공연이 하나도 없거나 읽지 못하면 아무것도 그리지 않아서, 원래 홈이 그대로 첫 화면이 된다.
 */
export default function HomeShows() {
    const auth = useContext(AuthContext);
    const all = useShows();
    const mine = useShows({ mine: true, skip: !auth?.isLoggedIn });
    const [picked, setPicked] = useState<number | null>(null);

    const followed = useMemo(() => new Set(mine.artists.map((artist) => artist.id)), [mine.artists]);
    const artists = useMemo(() => {
        const found = new Map<number, string>();
        for (const show of all.shows) if (!found.has(show.artistId)) found.set(show.artistId, shortName(show.artist));
        return [...found].map(([id, name]) => ({ id, name })).sort((a, b) => Number(followed.has(b.id)) - Number(followed.has(a.id))).slice(0, 8);
    }, [all.shows, followed]);

    if (all.status === 'loading') return <section className="cx cx-home" aria-label="다음 한국 공연" aria-busy="true"><div className="cx-home__wait" role="status">공연을 불러오고 있어요…</div></section>;
    if (all.status !== 'ready' || all.shows.length === 0) return null;

    const { today, shows } = all;
    const mineNext = shows.find((show) => followed.has(show.artistId));
    const hero = (picked !== null && shows.find((show) => show.artistId === picked)) || mineNext || shows[0];
    const round = nextRound(hero, today);
    const month = monthsOf(shows, today)[0];
    const others = shows.filter((show) => show.id !== hero.id && nextRound(show, today).date >= today).slice(0, 8);

    return (
        <section className="cx cx-home" aria-label="다음 한국 공연">
            <div className="cx-home__in">
                <div className="cx-home__main">
                    <div className="cx-chips" role="group" aria-label="아티스트 고르기">
                        <button type="button" className="cx-chip" aria-pressed={picked === null} onClick={() => setPicked(null)}>{mineNext ? '내 아티스트' : '다음 공연'}</button>
                        {artists.map((artist) => (
                            <button key={artist.id} type="button" className="cx-chip" aria-pressed={picked === artist.id} onClick={() => setPicked(artist.id)}>
                                <i className={coverClass(artist.name)} aria-hidden="true" />{artist.name}
                            </button>
                        ))}
                        <Link className="cx-chip" href="/view/kpop">추가</Link>
                    </div>
                    <ShowTicket show={hero} today={today}
                        save={<SavedToggle key={hero.id} kind="events" itemRef={hero.id} guestPrompt saveLabel="♡ 저장" savedLabel="♥ 저장됨" />}
                        action={<><Link className="cx-btn" href={courseHref(round.id)}>이 공연으로 코스 만들기</Link><Link className="cx-more" href={detailHref(round.id)}>공연 자세히 보기</Link></>} />
                </div>
                <div className="cx-home__side">
                    <div className="cx-head"><h2>{monthLabel(`${month.key}-01`)} 한국 공연 <em>{month.count}건</em></h2><Link href="/view/KPOP_EVENTS">모두 보기</Link></div>
                    {others.length > 0 && <div className="cx-minis">{others.map((show) => <MiniTicket key={show.id} show={show} today={today} />)}</div>}
                    <nav className="cx-short" aria-label="바로 가기">{SHORTCUTS.map((item) => <Link key={item.href} href={item.href}><Icon name={item.icon} />{item.label}</Link>)}</nav>
                    <KopisSource shows={[hero, ...others]} />
                </div>
            </div>
        </section>
    );
}
