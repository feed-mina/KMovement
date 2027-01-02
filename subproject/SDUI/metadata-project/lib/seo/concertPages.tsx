import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { PublicArtist, PublicConcertDetail, PublicConcertFailed, PublicConcertList } from '@/components/concerts/PublicConcerts';
import { artistText, koreaToday, priceRange, showDays, type Lang } from '@/lib/kpop/concerts';
import { LANGS } from '@/lib/kpop/showLang';
import { nameText, TEXT, titleText, venueText } from '@/lib/kpop/showText';
import { artistPath, concertPath, concertsPath, languagePaths, type PathOf } from './concertPaths';
import { loadShow, loadShows, loadSpots } from './concerts';

/** /concerts, /en/concerts, /ja/concerts, /zh-hant/concerts 처럼 짝을 이루는 주소가 같은 함수를 쓴다. 언어만 다르다. */
const LOCALE: Record<Lang, string> = { ko: 'ko_KR', en: 'en_US', ja: 'ja_JP', 'zh-Hant': 'zh_TW' };
type Props = { params: Promise<{ id: string }> };
const page = (lang: Lang, path: PathOf, title: string, description: string): Metadata => ({
    title, description,
    alternates: { canonical: path(lang), languages: languagePaths(path) },
    openGraph: { url: path(lang), title: `${title} | KRIDE`, description, locale: LOCALE[lang], alternateLocale: LANGS.filter((each) => each !== lang).map((each) => LOCALE[each]) },
    twitter: { card: 'summary', title: `${title} | KRIDE`, description },
});
/** 지금 읽지 못한 화면은 검색 결과에 빈 채로 남지 않게 한다. */
const HIDDEN: Metadata = { robots: { index: false, follow: true } };

export const listPage = (lang: Lang) => ({
    metadata: page(lang, concertsPath, TEXT[lang].seoTitle, TEXT[lang].seoAbout),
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
        const when = showDays(show.rounds, lang);
        const about = [titleText(show, lang), when, venueText(show.venue, lang), priceRange(show, lang)].join(' · ');
        return page(lang, (each) => concertPath(show.id, each), `${nameText(show, lang)}, ${when}`, about);
    },
    Page: async ({ params }: Props) => {
        const { id } = await params;
        const found = await loadShow(id);
        if (found.status !== 'ready') {
            if (found.status === 'missing') notFound();
            return <PublicConcertFailed lang={lang} path={(each) => concertPath(Number(id), each)} />;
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
        const name = artistText(artist.name, lang);
        const meta = page(lang, (each) => artistPath(artist.id, each), TEXT[lang].artistShows(name), TEXT[lang].seoArtist(name));
        // 공연이 없는 동안은 내용이 거의 없는 화면이라 검색에 내지 않는다.
        return shows.length > 0 ? meta : { ...meta, ...HIDDEN };
    },
    Page: async ({ params }: Props) => {
        const { id } = await params;
        const { all, artist, shows } = await findArtist(id);
        if (!all) return <PublicConcertFailed lang={lang} path={concertsPath} />;
        if (!artist) notFound();
        return <PublicArtist lang={lang} artist={artist} shows={shows} today={all.today} />;
    },
});
