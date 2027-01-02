import type { MetadataRoute } from 'next';
import { LANGS } from '@/lib/kpop/showLang';
import { artistPath, concertPath, concertsPath, languagePaths, type PathOf } from '@/lib/seo/concertPaths';
import { loadShows } from '@/lib/seo/concerts';
import { publicMarketingPaths, siteConfig } from '@/lib/seo/siteConfig';

// 공연이 늘고 끝나므로 한 시간마다 새로 만든다.
export const revalidate = 3600;

// 시·도 페이지는 허브보다 낮은 우선순위로 둔다.
function priorityOf(path: string) {
    if (path === '/') return 1;
    if (path.startsWith('/travel/food/') || path.startsWith('/travel/kpop/')) return 0.7;
    return 0.8;
}
const full = (path: string) => new URL(path, siteConfig.url).toString();

/** 언어마다 주소를 한 줄씩 넣고, 서로가 같은 화면의 다른 언어라고 적는다. */
function everyLanguage(path: PathOf, priority: number): MetadataRoute.Sitemap {
    const languages = Object.fromEntries(Object.entries(languagePaths(path)).map(([lang, value]) => [lang, full(value)]));
    return LANGS.map((lang) => ({ url: full(path(lang)), changeFrequency: 'daily', priority, alternates: { languages } }));
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    const guides: MetadataRoute.Sitemap = publicMarketingPaths.map((path) => ({
        url: full(path),
        changeFrequency: path === '/' ? 'weekly' : 'monthly',
        priority: priorityOf(path),
    }));
    // 공연을 읽지 못하면 안내 글 주소만이라도 그대로 내보낸다.
    const shows = (await loadShows())?.shows ?? [];
    const artists = [...new Set(shows.map((show) => show.artistId))].filter((id) => id > 0);
    return [
        ...guides,
        ...everyLanguage(concertsPath, 0.9),
        ...shows.flatMap((show) => everyLanguage((lang) => concertPath(show.id, lang), 0.7)),
        ...artists.flatMap((id) => everyLanguage((lang) => artistPath(id, lang), 0.6)),
    ];
}
