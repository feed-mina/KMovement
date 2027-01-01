import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { PublicArtist, PublicConcertDetail, PublicConcertFailed, PublicConcertList } from '@/components/concerts/PublicConcerts';
import { dayRange, englishName, koreaToday, monthLabel, priceRange, shortName, type Lang } from '@/lib/kpop/concerts';
import { nameText, otherLang, TEXT, titleText, venueText } from '@/lib/kpop/showText';
import { artistPath, concertPath, concertsPath, languagePaths, loadShow, loadShows, loadSpots } from './concerts';

/** /concerts 와 /en/concerts 처럼 짝을 이루는 주소가 같은 함수를 쓴다. 언어만 다르다. */
type Props = { params: Promise<{ id: string }> };
const page = (lang: Lang, path: (lang: Lang) => string, title: string, description: string): Metadata => ({
    title, description,
    alternates: { canonical: path(lang), languages: languagePaths(path) },
    openGraph: { url: path(lang), title: `${title} | KRIDE`, description, locale: lang === 'en' ? 'en_US' : 'ko_KR', alternateLocale: lang === 'en' ? 'ko_KR' : 'en_US' },
    twitter: { card: 'summary', title: `${title} | KRIDE`, description },
});
/** 지금 읽지 못한 화면은 검색 결과에 빈 채로 남지 않게 한다. */
const HIDDEN: Metadata = { robots: { index: false, follow: true } };

export const listPage = (lang: Lang) => ({
    metadata: page(lang, concertsPath, lang === 'en' ? 'K-pop concerts in Korea: dates, prices, tickets' : '한국 K-POP 공연 일정과 예매처',
        lang === 'en' ? 'Confirmed K-pop concerts in Korea with start times, prices in KRW, ticket pages for overseas fans and where each date was checked.' : '확인된 한국 K-POP 공연의 날짜, 시작 시간, 가격, 예매처와 확인한 곳을 모았어요.'),
    Page: async () => {
        const all = await loadShows();
        return <PublicConcertList lang={lang} shows={all?.shows ?? null} today={all?.today ?? koreaToday()} />;
    },
});

export const detailPage = (lang: Lang) => ({
    generateMetadata: async ({ params }: Props): Promise<Metadata> => {
        const found = await loadShow((await params).id);
        if (found.status !== 'ready') return { title: TEXT[lang].missing, ...HIDDEN };
        const { show } = found;
        const when = `${monthLabel(show.rounds[0].date, lang)} ${dayRange(show.rounds)}`;
        const what = [when, venueText(show.venue, lang), priceRange(show, lang)].join(', ');
        return page(lang, (each) => concertPath(show.id, each), `${nameText(show, lang)}, ${when} ${show.rounds[0].date.slice(0, 4)}`, `${titleText(show, lang)}: ${what}.`);
    },
    Page: async ({ params }: Props) => {
        const { id } = await params;
        const found = await loadShow(id);
        if (found.status !== 'ready') {
            if (found.status === 'missing') notFound();
            return <PublicConcertFailed lang={lang} other={`${concertsPath(otherLang(lang))}/${id}`} />;
        }
        // 둘째 날 번호로 와도 공연마다 주소는 하나다.
        if (found.show.id !== Number(id)) permanentRedirect(concertPath(found.show.id, lang));
        return <PublicConcertDetail lang={lang} show={found.show} today={found.today} spots={await loadSpots(found.show)} />;
    },
});

const findArtist = async (ref: string) => {
    const all = await loadShows();
    const artist = all?.artists.find((item) => String(item.id) === ref);
    return { all, artist, shows: all?.shows.filter((show) => show.artistId === artist?.id) ?? [] };
};
export const artistPage = (lang: Lang) => ({
    generateMetadata: async ({ params }: Props): Promise<Metadata> => {
        const { artist, shows } = await findArtist((await params).id);
        if (!artist) return { title: TEXT[lang].missing, ...HIDDEN };
        const name = (lang === 'en' && englishName(artist.name)) || shortName(artist.name);
        const meta = page(lang, (each) => artistPath(artist.id, each), lang === 'en' ? `${name} concerts in Korea` : `${name} 한국 공연`,
            lang === 'en' ? `Confirmed ${name} concerts in Korea with dates, venues, prices and ticket pages.` : `확인된 ${name} 한국 공연의 날짜, 공연장, 가격, 예매처예요.`);
        // 공연이 없는 동안은 내용이 거의 없는 화면이라 검색에 내지 않는다.
        return shows.length > 0 ? meta : { ...meta, ...HIDDEN };
    },
    Page: async ({ params }: Props) => {
        const { id } = await params;
        const { all, artist, shows } = await findArtist(id);
        if (!all) return <PublicConcertFailed lang={lang} other={concertsPath(otherLang(lang))} />;
        if (!artist) notFound();
        return <PublicArtist lang={lang} artist={artist} shows={shows} today={all.today} />;
    },
});
