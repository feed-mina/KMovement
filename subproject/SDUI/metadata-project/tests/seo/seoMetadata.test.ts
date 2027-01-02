import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';
import sitemap from '@/app/sitemap';
import { serializeJsonLd } from '@/components/seo/JsonLd';
import { foodAreas, kpopAreas } from '@/lib/seo/travelContent';

import { loadShows } from '@/lib/seo/concerts';
import { groupShows } from '@/lib/kpop/concerts';
import { LANGS } from '@/lib/kpop/showLang';
import { artistPath, concertPath, concertsPath } from '@/lib/seo/concertPaths';
import { isPublicMarketingPath } from '@/lib/seo/siteConfig';

jest.mock('@/lib/seo/concerts', () => ({ ...jest.requireActual('@/lib/seo/concerts'), loadShows: jest.fn() }));
const shows = loadShows as jest.Mock;
beforeEach(() => shows.mockResolvedValue(null));

describe('SEO metadata', () => {
    it('keeps private video behind app providers while travel guides stay public', () => {
        for (const path of ['/travel/video', '/travel/video/', '/travel/video/history']) {
            expect(isPublicMarketingPath(path)).toBe(false);
        }
        for (const path of ['/', '/travel/kpop', '/travel/food/seoul']) {
            expect(isPublicMarketingPath(path)).toBe(true);
        }
        expect(isPublicMarketingPath('/view/ROUTE_PLANNER')).toBe(false);
    });

    it('publishes both hubs and every 시·도 page in the sitemap', async () => {
        const urls = (await sitemap()).map((entry) => new URL(entry.url).pathname);
        expect(urls[0]).toBe('/');
        expect(urls).toContain('/travel/kpop');
        expect(urls).toContain('/travel/food');
        expect(urls).toHaveLength(3 + LANGS.length + foodAreas.length + kpopAreas.length);
        foodAreas.forEach((area) => expect(urls).toContain(`/travel/food/${area.slug}`));
        kpopAreas.forEach((area) => expect(urls).toContain(`/travel/kpop/${area.slug}`));
    });

    it('drops the retired 서울 전용 routes from the sitemap', async () => {
        const urls = (await sitemap()).map((entry) => new URL(entry.url).pathname);
        expect(urls).not.toContain('/travel/seoul-food');
        expect(urls).not.toContain('/travel/seoul-kpop');
    });

    it('ranks 시·도 pages below the hubs', async () => {
        const entries = await sitemap();
        const priorityOf = (path: string) => entries.find((entry) => entry.url.endsWith(path))?.priority;
        expect(priorityOf('/travel/food')).toBe(0.8);
        expect(priorityOf('/travel/kpop')).toBe(0.8);
        expect(priorityOf('/travel/food/seoul')).toBe(0.7);
        expect(priorityOf('/travel/kpop/seoul')).toBe(0.7);
    });

    it('lists every show and its artist in every language and ties them together', async () => {
        shows.mockResolvedValue({ shows: groupShows([{ id: 7, artistId: 20, titleKo: 'JOURNEY', date: '2027-01-30', venue: '벡스코' }]), artists: [], today: '2027-01-01' });
        const entries = await sitemap();
        const pathOf = (url: unknown) => new URL(String(url)).pathname;
        const show = entries.find((entry) => pathOf(entry.url) === '/en/concerts/7');
        expect(Object.fromEntries(Object.entries(show?.alternates?.languages ?? {}).map(([lang, url]) => [lang, pathOf(url)]))).toEqual({ ko: '/concerts/7', en: '/en/concerts/7', ja: '/ja/concerts/7', 'zh-Hant': '/zh-hant/concerts/7', 'x-default': '/en/concerts/7' });
        expect(entries.map((entry) => pathOf(entry.url))).toEqual(expect.arrayContaining(LANGS.flatMap((lang) => [concertsPath(lang), concertPath(7, lang), artistPath(20, lang)])));
    });

    it('keeps the concert pages public and the app screens behind the app', () => {
        for (const path of ['/concerts', '/en/concerts/7', '/artists/20']) expect(isPublicMarketingPath(path)).toBe(true);
        for (const path of ['/concertsx', '/en', '/ja', '/zh-hant', '/view/KPOP_EVENTS']) expect(isPublicMarketingPath(path)).toBe(false);
    });

    it.each(LANGS)('has a public page for every concert address in %s', (lang) => {
        const pages: Array<[string, string, string]> = [
            [concertsPath(lang), concertsPath(lang), 'listPage'], [concertPath(7, lang), `${concertsPath(lang)}/[id]`, 'detailPage'], [artistPath(20, lang), artistPath(20, lang).replace('20', '[id]'), 'artistPage'],
        ];
        for (const [path, folder, make] of pages) {
            const file = resolve(process.cwd(), `app${folder}/page.tsx`);
            expect(isPublicMarketingPath(path)).toBe(true);
            expect(existsSync(file) && readFileSync(file, 'utf8')).toContain(`${make}('${lang}')`);
        }
    });

    it('escapes markup in JSON-LD values', () => {
        expect(serializeJsonLd({ '@context': 'https://schema.org', name: '</script>' })).not.toContain('</script>');
        expect(serializeJsonLd({ '@context': 'https://schema.org', name: '</script>' })).toContain('\\u003c/script>');
    });
});
