import sitemap from '@/app/sitemap';
import { serializeJsonLd } from '@/components/seo/JsonLd';
import { foodAreas, kpopAreas } from '@/lib/seo/travelContent';

import { loadShows } from '@/lib/seo/concerts';
import { groupShows } from '@/lib/kpop/concerts';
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
        expect(urls).toHaveLength(5 + foodAreas.length + kpopAreas.length);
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

    it('lists every show and its artist in both languages and ties the two together', async () => {
        shows.mockResolvedValue({ shows: groupShows([{ id: 7, artistId: 20, titleKo: 'JOURNEY', date: '2027-01-30', venue: '벡스코' }]), artists: [], today: '2027-01-01' });
        const entries = await sitemap();
        const pathOf = (url: unknown) => new URL(String(url)).pathname;
        const show = entries.find((entry) => pathOf(entry.url) === '/en/concerts/7');
        expect(Object.fromEntries(Object.entries(show?.alternates?.languages ?? {}).map(([lang, url]) => [lang, pathOf(url)]))).toEqual({ ko: '/concerts/7', en: '/en/concerts/7', 'x-default': '/en/concerts/7' });
        expect(entries.map((entry) => pathOf(entry.url))).toEqual(expect.arrayContaining(['/concerts', '/en/concerts', '/concerts/7', '/artists/20', '/en/artists/20']));
    });

    it('keeps the concert pages public and the app screens behind the app', () => {
        for (const path of ['/concerts', '/en/concerts/7', '/artists/20']) expect(isPublicMarketingPath(path)).toBe(true);
        for (const path of ['/concertsx', '/en', '/view/KPOP_EVENTS']) expect(isPublicMarketingPath(path)).toBe(false);
    });

    it('escapes markup in JSON-LD values', () => {
        expect(serializeJsonLd({ '@context': 'https://schema.org', name: '</script>' })).not.toContain('</script>');
        expect(serializeJsonLd({ '@context': 'https://schema.org', name: '</script>' })).toContain('\\u003c/script>');
    });
});
