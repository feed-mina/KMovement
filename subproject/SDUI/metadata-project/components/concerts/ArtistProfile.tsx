'use client';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import ArtistMedia from '@/components/plugins/kpop/ArtistMedia';
import ArtistRelated from '@/components/plugins/kpop/ArtistRelated';
import { SavedToggle } from '@/components/plugins/kpop/PersonalSaved';
import { shortName } from '@/lib/kpop/concerts';
import { artistPlaceStatus, shortAddress, sidoOf, type HolyPlace } from './artistPlaces';
import Icon from './Icon';
import { artistCover, coverClass, detailHref, KopisSource, PlaceRow, PosterName, ShowRowTicket } from './ShowParts';
import { useShows } from './useShows';

const TABS = ['overview', 'shows', 'places', 'products', 'events'] as const;
type Tab = (typeof TABS)[number];
const LABEL: Record<Tab, string> = { overview: '한눈에', shows: '공연', places: '장소', products: '상품', events: '소식' };
const PREVIEW = 4;
const PAGE = 20;

function usePlaces(artistId: number) {
    const [retry, setRetry] = useState(0);
    const key = `${artistId}:${retry}`;
    const [result, setResult] = useState<{ key: string; status: 'loading' | 'ready' | 'error'; places: HolyPlace[] }>({ key: '', status: 'loading', places: [] });
    useEffect(() => {
        let active = true;
        const abort = new AbortController();
        const timer = setTimeout(() => abort.abort(), 15000);
        fetch(`/api/v1/tour/holy?artistId=${artistId}`, { signal: abort.signal, credentials: 'omit', cache: 'no-store' })
            .then(async (response) => {
                if (!response.ok) throw new Error(String(response.status));
                const { data } = await response.json();
                if (!Array.isArray(data)) throw new Error('contract');
                if (active) setResult({ key, status: 'ready', places: data.filter((place: HolyPlace) => place?.title) });
            })
            .catch(() => { if (active) setResult({ key, status: 'error', places: [] }); })
            .finally(() => clearTimeout(timer));
        return () => { active = false; abort.abort(); clearTimeout(timer); };
    }, [key, artistId]);
    const current = result.key === key ? result : { status: 'loading' as const, places: [] };
    return { ...current, retry: () => setRetry((value) => value + 1) };
}

type Props = { artist: { id: number; slug?: string; nameKo?: string; nameEn?: string; [key: string]: unknown }; backHref: string; channels: ReactNode };

/** 아티스트 화면 (2027-01-01 가이드 4단계, 시안 6번): 공연 · 장소 · 상품 · 소식을 탭으로 나란히 둔다. */
export default function ArtistProfile({ artist, backHref, channels }: Props) {
    const router = useRouter();
    const pathname = usePathname();
    const search = useSearchParams();
    const section = search.get('section');
    const tab: Tab = TABS.find((item) => item === section) ?? 'overview';
    const [area, setArea] = useState('');
    const [limit, setLimit] = useState(PAGE);
    const name = shortName(artist.nameKo || artist.nameEn) || '아티스트';
    const shows = useShows({ artistId: artist.id });
    const { status, places, retry } = usePlaces(artist.id);

    const open = (next: Tab) => {
        const params = new URLSearchParams(search.toString());
        if (next === 'overview') params.delete('section'); else params.set('section', next);
        const text = params.toString();
        router.replace(pathname + (text ? `?${text}` : ''), { scroll: false });
    };
    const areas = useMemo(() => {
        const count = new Map<string, number>();
        for (const place of places) { const sido = sidoOf(place.addr); if (sido) count.set(sido, (count.get(sido) ?? 0) + 1); }
        return [...count].sort((a, b) => b[1] - a[1]);
    }, [places]);
    const inArea = places.filter((place) => !area || sidoOf(place.addr) === area);
    const counts: Partial<Record<Tab, number>> = { shows: shows.status === 'ready' ? shows.shows.length : undefined, places: status === 'ready' ? places.length : undefined };
    const row = (place: HolyPlace, index: number) => (
        <PlaceRow key={place.contentId ?? index} title={place.title} note={shortAddress(place.addr)} status={artistPlaceStatus(place)} artist={place.title} />
    );
    const showList = (limitTo?: number) => (
        shows.status === 'loading' ? <p role="status">공연을 불러오고 있어요…</p>
            : shows.status === 'error' ? <div className="cx-note" role="alert"><p>공연을 불러오지 못했어요.</p><button type="button" className="cx-btn" onClick={shows.retry}>공연 다시 불러오기</button></div>
                : shows.shows.length === 0 ? <p className="cx-note">확인된 한국 공연이 아직 없어요. 확인되면 여기에 먼저 보여 드릴게요.</p>
                    : <div className="cx-rows">{shows.shows.slice(0, limitTo).map((show) => <ShowRowTicket key={show.id} show={show} href={detailHref(show.id)} />)}</div>
    );
    const placeStates = status === 'loading' ? <p role="status">장소를 불러오고 있어요…</p>
        : status === 'error' ? <div className="cx-note" role="alert"><p>장소를 불러오지 못했어요.</p><button type="button" className="cx-btn" onClick={retry}>장소 다시 불러오기</button></div>
            : places.length === 0 ? <p className="cx-note">{name}와 이어진 장소를 아직 찾지 못했어요.</p> : null;

    return (
        <div className="cx cx-artist">
            <header className={`cx-artist__cover cx-cover ${coverClass(name)}`}>
                <Link className="cx-artist__back" href={backHref}><Icon name="back" />아티스트 목록으로</Link>
                <div className="cx-ticket__name"><PosterName as="h1" show={artistCover(artist.nameKo || artist.nameEn)} max={104} />
                    <div className="cx-artist__row"><span>{name}</span><SavedToggle kind="artists" itemRef={artist.id} guestPrompt savedLabel="♥ 저장됨" saveLabel="♡ 내 아티스트에 저장" /></div>
                </div>
            </header>
            <div className="cx-tabs" role="tablist" aria-label={`${name} 보기`}>
                {TABS.map((item) => <button key={item} type="button" role="tab" id={`artist-tab-${item}`} aria-selected={tab === item} aria-controls="artist-panel" onClick={() => open(item)}>{LABEL[item]}{counts[item] !== undefined && ` ${counts[item]}`}</button>)}
            </div>
            <div id="artist-panel" role="tabpanel" aria-labelledby={`artist-tab-${tab}`}>
                {tab === 'overview' && <>
                    <div className="cx-head"><h2>다음 한국 공연</h2></div>
                    {showList(1)}
                    <div className="cx-head"><h2>{name} 장소 {status === 'ready' && <em>{places.length}곳</em>}</h2>{places.length > PREVIEW && <button type="button" className="cx-chip" onClick={() => open('places')}>모두 보기</button>}</div>
                    {placeStates ?? <div className="cx-places">{places.slice(0, PREVIEW).map(row)}</div>}
                </>}
                {tab === 'shows' && <><div className="cx-head"><h2>한국 공연</h2></div>{showList()}</>}
                {tab === 'places' && <>
                    <div className="cx-head"><h2>{name} 장소 {status === 'ready' && <em>{inArea.length}곳</em>}</h2><Link href="/view/TOUR_EXPLORE?category=HOLY">지도에서 찾기</Link></div>
                    {placeStates ?? <>
                        <div className="cx-chips" role="group" aria-label="지역 고르기">
                            <button type="button" className="cx-chip" aria-pressed={!area} onClick={() => { setArea(''); setLimit(PAGE); }}>전체</button>
                            {areas.map(([sido, count]) => <button key={sido} type="button" className="cx-chip" aria-pressed={area === sido} onClick={() => { setArea(sido); setLimit(PAGE); }}>{sido} {count}</button>)}
                        </div>
                        <div className="cx-places">{inArea.slice(0, limit).map(row)}</div>
                        {inArea.length > limit && <button type="button" className="cx-btn cx-btn--line" onClick={() => setLimit((value) => value + PAGE)}>더 보기 · {inArea.length - limit}곳 남음</button>}
                        <p className="cx-foot">확인된 장소는 기사나 공식 자료로 확인한 곳이에요. 비공식은 팬 자료로만, 확인 필요는 아직 확인하고 있는 곳이에요.</p>
                    </>}
                </>}
                {(tab === 'products' || tab === 'events') && <>
                    {tab === 'events' && <><ArtistMedia id={artist.id} name={name} />{channels}</>}
                    <ArtistRelated key={`${artist.id}:${tab}`} id={artist.id} name={name} embedded />
                </>}
                {(tab === 'overview' || tab === 'shows' || tab === 'events') && <KopisSource shows={tab === 'overview' ? shows.shows.slice(0, 1) : shows.shows} />}
            </div>
        </div>
    );
}
