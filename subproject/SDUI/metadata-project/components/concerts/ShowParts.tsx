import Link from 'next/link';
import type { CSSProperties, ReactNode } from 'react';
import Icon from './Icon';
import {
    coverOf, dayRange, dday, englishName, monthLabel, nextRound, posterLines, posterWidth, priceFrom, roundTimes, SOURCE_LABEL, weekdayRange,
    type Lang, type Show,
} from '@/lib/kpop/concerts';
import { KOPIS_SOURCE, nameText, TEXT, titleText, venueText } from '@/lib/kpop/showText';

/** 아티스트마다 정한 표지 색. 이 클래스가 배경색(--c)과 글자색(--on)을 함께 정한다. */
export const coverClass = (artist?: string | null) => `cx-c cx-c--${coverOf(artist)}`;

export const detailHref = (id: number) => `/view/KPOP_EVENT_DETAIL/${id}`;
export const courseHref = (id: number) => `/view/SHOW_COURSE/${id}`;
/** "엑소 유닛, 카이·세훈" 이 있으면 그것, 팀과 무대 이름이 다르면 팀 이름. */
export const actLine = (show: Show) => show.actNote ?? (show.name !== show.artist ? show.artist : '');

/** 표지 이름. 로마자 이름은 포스터 글꼴, 아니면 한글 그대로. 글자 수에 맞춰 폭을 꽉 채운다. */
export function PosterName({ show, max = 93, as: Tag = 'div', lang = 'ko' }: { show: Pick<Show, 'name' | 'nameEn'>; max?: number; as?: 'div' | 'h1' | 'h2'; lang?: Lang }) {
    const lines = posterLines(show);
    const style = { '--w': posterWidth(lines), '--max': `${max}px` } as CSSProperties;
    return (
        <Tag className={`cx-name${show.nameEn ? '' : ' cx-name--ko'}`} style={style} aria-label={nameText(show, lang)}>
            {lines.map((line) => <span key={line} aria-hidden="true">{line}</span>)}
        </Tag>
    );
}

export function SourceSeen({ show, lang = 'ko' }: { show: Show; lang?: Lang }) {
    if (!show.source) return null;
    return <span className={`cx-seen cx-seen--${show.source}`}>{show.source !== 'reference' && <Icon name="check" size={15} />}{SOURCE_LABEL[lang][show.source]}</span>;
}

/** KOPIS 에서 온 공연이 하나라도 보이는 화면의 맨 아래에 적는 출처. 없으면 아무것도 그리지 않는다. */
export function KopisSource({ shows, lang = 'ko' }: { shows: Array<Pick<Show, 'kopis'>>; lang?: Lang }) {
    if (!shows.some((show) => show.kopis)) return null;
    return <p className="cx-foot">{TEXT[lang].kopis} <span lang="ko">{KOPIS_SOURCE}</span></p>;
}

/** 공연 목록의 한 줄: 왼쪽 색 칸에 날짜, 오른쪽에 이름·공연장·가격·확인한 곳. */
export function ShowRowTicket({ show, href, lang = 'ko' }: { show: Show; href: string; lang?: Lang }) {
    return (
        <Link href={href} className={`cx-row ${coverClass(show.artist)}`}>
            <span className="cx-row__day cx-cover">
                <span className="cx-num" style={{ fontSize: dayRange(show.rounds).length > 5 ? 24 : 33 }}>{dayRange(show.rounds)}</span>
                <span className="cx-row__week">{monthLabel(show.rounds[0].date, lang)} {weekdayRange(show.rounds, lang)}</span>
            </span>
            <span className="cx-row__body">
                <b>{nameText(show, lang)}</b>
                <span className="cx-row__what">{[titleText(show, lang), show.venue && venueText(show.venue, lang)].filter(Boolean).join(' · ')}</span>
                <span className="cx-row__foot"><span>{priceFrom(show, lang)}</span><SourceSeen show={show} lang={lang} /></span>
            </span>
        </Link>
    );
}

/** 홈 맨 위의 큰 티켓. */
export function ShowTicket({ show, today, save, action }: { show: Show; today: string; save?: ReactNode; action: ReactNode }) {
    return (
        <article className={`cx-ticket ${coverClass(show.artist)}`} aria-label={`${show.name} 공연`}>
            <div className="cx-ticket__cover cx-cover">
                <div className="cx-ticket__top"><span className="cx-dday">{dday(nextRound(show, today).date, today)}</span>{save}</div>
                <div className="cx-ticket__name"><PosterName show={show} /><p>{show.title}</p></div>
            </div>
            <div className="cx-ticket__stub">
                <div className="cx-ticket__when">
                    <p className="cx-num"><small>{monthLabel(show.rounds[0].date)}</small>{dayRange(show.rounds)}</p>
                    <p className="cx-ticket__where"><b>{show.venue || '장소 확인 중'}</b>{show.region}</p>
                </div>
                <p className="cx-ticket__time">{roundTimes(show.rounds)}</p>
                {action}
            </div>
        </article>
    );
}

/** 홈에서 옆으로 넘기는 작은 티켓. */
export function MiniTicket({ show, today }: { show: Show; today: string }) {
    return (
        <Link href={detailHref(show.id)} className={`cx-mini ${coverClass(show.artist)}`}>
            <span className="cx-mini__cover cx-cover"><span>{dday(nextRound(show, today).date, today)}</span><span className="cx-num">{dayRange(show.rounds)}</span></span>
            <span className="cx-mini__body"><b>{show.name}</b>{show.venue || '장소 확인 중'}</span>
        </Link>
    );
}

export type PlaceStatus = 'verified' | 'unofficial' | 'pending';
const STATUS: Record<Lang, Record<PlaceStatus, string>> = {
    ko: { verified: '확인된 장소', unofficial: '비공식', pending: '확인 필요' },
    en: { verified: 'Verified', unofficial: 'Fan info', pending: 'Not checked' },
};
export const StatusChip = ({ status, lang = 'ko' }: { status?: PlaceStatus; lang?: Lang }) =>
    status ? <span className={`cx-status cx-status--${status}`}>{STATUS[lang][status]}</span> : null;

/** 장소 한 줄. 사진 대신 아티스트 표지 색을 쓴다. */
export function PlaceRow({ title, note, status, artist, href, lang = 'ko' }: { title: string; note?: string; status?: PlaceStatus; artist?: string | null; href?: string; lang?: Lang }) {
    const body = (
        <>
            <span className="cx-place__mark cx-cover"><Icon name="pin" /></span>
            <span className="cx-place__body"><b>{title}</b>{note && <span>{note}</span>}</span>
            <StatusChip status={status} lang={lang} />
        </>
    );
    const className = `cx-place ${coverClass(artist)}`;
    return href ? <Link href={href} className={className}>{body}</Link> : <div className={className}>{body}</div>;
}

export const artistCover = (name?: string | null) => ({ name: String(name ?? ''), nameEn: englishName(name) });
