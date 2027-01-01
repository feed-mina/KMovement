'use client';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import KpopNav from '@/components/plugins/kpop/KpopNav';
import ArtistReturn from '@/components/plugins/kpop/ArtistReturn';
import { areaOf, monthLabel, monthsOf, nextRound, weekOf, type AreaFilter, type Show } from '@/lib/kpop/concerts';
import { detailHref, ShowRowTicket } from './ShowParts';
import { useShows } from './useShows';

const AREAS: Array<[Exclude<AreaFilter, ''>, string]> = [['seoul', '서울'], ['capital', '인천·경기'], ['busan', '부산'], ['other', '그 밖의 지역']];
/** 해외·온라인까지 나라와 날짜로 고르는 원래 목록. */
export const ALL_EVENTS = '/view/KPOP_EVENTS?scope=all';

/** 목록을 주마다 나눈다. 주는 아직 안 지난 첫 회로 정한다. */
export const groupByWeek = (shows: Show[], today: string) => {
    const weeks: Array<{ key: string; label: string; shows: Show[] }> = [];
    for (const show of [...shows].sort((a, b) => nextRound(a, today).date.localeCompare(nextRound(b, today).date))) {
        const week = weekOf(nextRound(show, today).date, today);
        const last = weeks[weeks.length - 1];
        if (last?.key === week.key) last.shows.push(show);
        else weeks.push({ ...week, shows: [show] });
    }
    return weeks;
};

/** 공연 목록 (2027-01-01 가이드 4단계, 시안 2번): 고르기 칸 없이 첫 화면부터 공연이 보인다. */
export default function ConcertListScreen() {
    const router = useRouter();
    const pathname = usePathname() || '/view/KPOP_EVENTS';
    const search = useSearchParams();
    const mine = search.get('mine') === '1';
    const month = search.get('m') ?? '';
    const area = search.get('area') ?? '';
    const { status, shows, artists, today, retry } = useShows({ mine });

    const href = (changes: Record<string, string>) => {
        const params = new URLSearchParams(search.toString());
        for (const [name, value] of Object.entries(changes)) { if (value) params.set(name, value); else params.delete(name); }
        const text = params.toString();
        return pathname + (text ? `?${text}` : '');
    };
    const go = (changes: Record<string, string>) => router.replace(href(changes), { scroll: false });
    const inArea = shows.filter((show) => !area || areaOf(show.region) === area);
    const months = monthsOf(inArea, today);
    const shown = inArea.filter((show) => !month || nextRound(show, today).date.startsWith(month));
    const areas = AREAS.filter(([key]) => key === area || shows.some((show) => areaOf(show.region) === key));
    const back = encodeURIComponent(href({}));

    return (
        <section className="page-wrap cx cx-list" aria-label="한국 공연">
            <KpopNav counts={{ events: status === 'ready' && !mine ? shows.length : undefined }} /><ArtistReturn />
            <h1>한국 공연</h1>
            <div className="cx-chips" role="group" aria-label="공연 고르기">
                {months.map(({ key, count }) => <button key={key} type="button" className="cx-chip" aria-pressed={month === key} onClick={() => go({ m: month === key ? '' : key })}>{monthLabel(`${key}-01`)} {count}건</button>)}
                <button type="button" className="cx-chip" aria-pressed={mine} onClick={() => go({ mine: mine ? '' : '1', m: '', area: '' })}>내 아티스트</button>
                {areas.map(([key, label]) => <button key={key} type="button" className="cx-chip" aria-pressed={area === key} onClick={() => go({ area: area === key ? '' : key, m: '' })}>{label}</button>)}
            </div>
            {status === 'loading' && <p role="status">공연을 불러오고 있어요…</p>}
            {status === 'error' && <div className="cx-note" role="alert"><p>공연을 불러오지 못했어요. 공연이 없는 것이 아니라 잠깐 연결이 안 된 거예요.</p><button type="button" className="cx-btn" onClick={retry}>다시 시도</button></div>}
            {status === 'login' && <div className="cx-note"><p>로그인하면 저장한 아티스트의 공연만 모아 볼 수 있어요.</p><Link className="cx-btn" href={`/view/LOGIN_PAGE?returnTo=${back}`}>로그인하고 돌아오기</Link></div>}
            {status === 'ready' && shown.length === 0 && (
                <div className="cx-note">
                    <p>{mine && artists.length === 0 ? '아직 저장한 아티스트가 없어요. 아티스트를 먼저 골라 보세요.' : month || area || mine ? '이 조건에 맞는 한국 공연이 아직 없어요.' : '지금 확인된 한국 공연이 없어요. 해외와 온라인 일정은 아래에서 볼 수 있어요.'}</p>
                    {mine && artists.length === 0 ? <Link className="cx-btn" href="/view/kpop">아티스트 고르기</Link> : (month || area || mine) && <button type="button" className="cx-btn" onClick={() => go({ m: '', area: '', mine: '' })}>모든 한국 공연 보기</button>}
                </div>
            )}
            {status === 'ready' && groupByWeek(shown, today).map((week) => (
                <section key={week.key} className="cx-week" aria-label={week.label}>
                    <h2>{week.label}</h2>
                    <div className="cx-rows">{week.shows.map((show) => <ShowRowTicket key={show.id} show={show} href={`${detailHref(show.id)}?returnEvents=${back}`} />)}</div>
                </section>
            ))}
            <p className="cx-foot">날짜와 시간은 바뀔 수 있어요. 예매하기 전에 공연을 눌러 확인한 곳을 열어 보세요.</p>
            <Link className="cx-btn cx-btn--line" href={ALL_EVENTS}>해외·온라인 일정까지 보기</Link>
        </section>
    );
}
