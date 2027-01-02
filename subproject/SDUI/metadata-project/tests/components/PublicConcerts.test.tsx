import React from 'react';
import { act, render, screen } from '@testing-library/react';
import ConcertDay from '@/components/concerts/ConcertDay';
import { LANG_NAME, LANGS } from '@/lib/kpop/showLang';
import { KOPIS_SOURCE, TEXT } from '@/lib/kpop/showText';
import { artistPage, detailPage, listPage } from '@/lib/seo/concertPages';
import { createTrip } from '@/lib/travel/trips';

jest.mock('next/navigation', () => ({
    notFound: () => { throw new Error('NOT_FOUND'); },
    permanentRedirect: (path: string) => { throw new Error(`MOVED ${path}`); },
}));
jest.mock('@/context/AuthContext', () => ({ AuthContext: jest.requireActual('react').createContext(undefined) }));

const about = (time: string) => `무대 정한 × 조슈아 (세븐틴 유닛) / 시작 ${time} / 가격 143,000원 / 나이 만 9세 이상 / 예매처 NOL 티켓 https://nol.yanolja.com/a / 해외 예매 https://world.nol.com/a / 예매 열림 일반 예매 2027-01-06 20:00 / 확인처 예매처 / 확인한 날 2027-01-01`;
const row = (id: number, date: string, time: string) => ({ id, artistId: 20, artistNameKo: '세븐틴(SEVENTEEN)', titleKo: 'JOURNEY INTO [DREAMING]', titleEn: 'JOURNEY INTO [DREAMING] BUSAN', date, region: '부산', venue: '벡스코 제1전시장', officialUrl: 'https://nol.yanolja.com/a', description: about(time) });
const ROWS = [row(3, '2027-01-30', '18:00'), row(4, '2027-01-31', '17:00')];
const PLACES = [{ contentId: 'museum', title: '부산시립미술관', mapY: 35.1667, mapX: 129.137, artist: '방탄소년단', verified: true }];
const serve = (status = 200, rows: unknown[] = ROWS) => {
    global.fetch = jest.fn(async (input: string) => {
        const url = String(input);
        const data = url.includes('event-feed') ? { items: rows, totalCount: 2, artists: [{ id: 20, name: '세븐틴(SEVENTEEN)' }, { id: 30, name: '이영지' }] } : url.includes('/kpop/events/') ? null : url.includes('artistId=') ? [] : PLACES;
        const code = status !== 200 ? status : data === null ? 404 : 200;
        return { ok: code === 200, status: code, json: async () => ({ data }) } as unknown as Response;
    }) as unknown as typeof fetch;
};
const props = (id: string) => ({ params: Promise.resolve({ id }) });
const show = async (page: Promise<React.ReactNode>) => render(<>{await page}</>);

beforeAll(() => { if (!AbortSignal.timeout) AbortSignal.timeout = () => new AbortController().signal; });
beforeEach(() => { window.localStorage.clear(); jest.useFakeTimers({ now: new Date('2027-01-01T03:00:00Z'), doNotFake: ['setTimeout', 'clearTimeout', 'setImmediate', 'queueMicrotask', 'nextTick'] }); serve(); });
afterEach(() => jest.useRealTimers());

describe('영어 공연 화면', () => {
    test('목록에서 날짜·공연장·값을 영어로 읽고 한국어 주소로 바꿀 수 있다', async () => {
        await show(listPage('en').Page());
        const link = screen.getByRole('link', { name: /Jeonghan × Joshua/ });
        expect(link).toHaveAttribute('href', '/en/concerts/3');
        expect(link).toHaveTextContent('Jan Sat·Sun');
        expect(link).toHaveTextContent('BEXCO');
        expect(link).toHaveTextContent('KRW 143,000');
        expect(screen.getByRole('link', { name: '한국어' })).toHaveAttribute('href', '/concerts');
        expect(listPage('en').metadata.alternates).toEqual({ canonical: '/en/concerts', languages: { ko: '/concerts', en: '/en/concerts', ja: '/ja/concerts', 'zh-Hant': '/zh-hant/concerts', 'x-default': '/en/concerts' } });
    });
    test('상세에서 해외 팬용 예매 화면까지 간다 (가이드 5단계 완료 기준)', async () => {
        const { container } = await show(detailPage('en').Page(props('3')));
        expect(screen.getByRole('heading', { level: 1, name: 'Jeonghan × Joshua' })).toBeInTheDocument();
        expect(screen.getByText('29 days to go')).toBeInTheDocument();
        expect(screen.getByText('6:00 PM')).toBeInTheDocument();
        expect(screen.getByText('SEVENTEEN unit · JOURNEY INTO [DREAMING] BUSAN')).toBeInTheDocument();
        expect(screen.getByText('Ages 9+')).toBeInTheDocument();
        expect(screen.getByText('Bring the passport you booked with.')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Open the ticket page' })).toHaveAttribute('href', 'https://world.nol.com/a');
        expect(screen.getByText('Last train: no data yet')).toBeInTheDocument();
        expect(screen.getByText('Verified')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Add on-sale reminders to my calendar' }).getAttribute('href')).toContain('BEGIN%3AVCALENDAR');
        const events = JSON.parse(container.querySelector('script[type="application/ld+json"]')!.innerHTML);
        expect(events).toHaveLength(2);
        expect(events[0]).toMatchObject({ '@type': 'MusicEvent', startDate: '2027-01-30T18:00:00+09:00', offers: { lowPrice: 143000, url: 'https://world.nol.com/a' } });
        expect(events[0]).not.toHaveProperty('endDate');
    });
    test('KOPIS 공연이 있으면 목록과 상세의 맨 아래에 정해진 출처를 적는다', async () => {
        const view = await show(listPage('en').Page());
        expect(screen.queryByText(KOPIS_SOURCE)).toBeNull();
        view.unmount();
        serve(200, ROWS.map((item) => ({ ...item, kopisId: 'PF1' })));
        const list = await show(listPage('en').Page());
        expect(screen.getByText(KOPIS_SOURCE).closest('p')).toHaveTextContent('Includes public data from KOPIS, the Korean performing arts database. 출처:');
        list.unmount();
        await show(detailPage('ko').Page(props('3')));
        expect(screen.getByText(KOPIS_SOURCE)).toBeInTheDocument();
    });
    test('둘째 날 번호는 한 주소로 모으고, 없는 공연과 못 읽은 공연을 구분한다', async () => {
        await expect(detailPage('en').Page(props('4'))).rejects.toThrow('MOVED /en/concerts/3');
        await expect(detailPage('ko').Page(props('999'))).rejects.toThrow('NOT_FOUND');
        serve(500);
        await show(detailPage('ko').Page(props('3')));
        expect(screen.getByText(/잠깐 연결이 안 된/)).toBeInTheDocument();
        expect(await detailPage('ko').generateMetadata(props('3'))).toMatchObject({ robots: { index: false } });
    });
    test('아티스트 화면은 공연이 있을 때만 검색에 낸다', async () => {
        await show(artistPage('en').Page(props('20')));
        expect(screen.getByRole('heading', { name: 'SEVENTEEN concerts in Korea' })).toBeInTheDocument();
        expect(await artistPage('en').generateMetadata(props('20'))).not.toHaveProperty('robots');
        expect(await artistPage('ko').generateMetadata(props('30'))).toMatchObject({ title: '이영지 한국 공연', robots: { index: false } });
    });
});

/** 한국어라고 표시한 곳(장소 이름, 주소, KOPIS 출처, 언어 이름)을 뺀 나머지 글자와 읽어 주는 이름. */
const wordsOf = (root: HTMLElement) => {
    const copy = root.cloneNode(true) as HTMLElement;
    copy.querySelectorAll('[lang=ko], script').forEach((item) => item.remove());
    return [copy.textContent, ...[...copy.querySelectorAll('[aria-label], [title]')].flatMap((item) => [item.getAttribute('aria-label'), item.getAttribute('title')])].join(' ');
};
describe('일본어와 중국어 번체 공연 화면', () => {
    test('일본어 목록과 상세에서 날짜, 공연장, 값, 해외 팬용 예매 화면을 읽는다', async () => {
        const list = await show(listPage('ja').Page());
        const link = screen.getByRole('link', { name: /JEONGHAN × JOSHUA/ });
        expect(link).toHaveAttribute('href', '/ja/concerts/3');
        for (const word of ['1月 土・日', 'BEXCO', '143,000ウォン', '予約サイト']) expect(link).toHaveTextContent(word);
        list.unmount();
        await show(detailPage('ja').Page(props('3')));
        expect(screen.getByRole('heading', { level: 1, name: 'JEONGHAN × JOSHUA' })).toBeInTheDocument();
        for (const word of ['あと29日', '18:00', '1月(土)', 'SEVENTEENのユニット · JOURNEY INTO [DREAMING] BUSAN', '9歳以上', '最寄り駅: ベクスコ駅', '1月6日(水) 20:00（韓国時間）']) expect(screen.getByText(word)).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'チケットを見る' })).toHaveAttribute('href', 'https://world.nol.com/a');
    });
    test('중국어 번체 목록과 상세에서 날짜, 공연장, 값, 해외 팬용 예매 화면을 읽는다', async () => {
        const list = await show(listPage('zh-Hant').Page());
        const link = screen.getByRole('link', { name: /淨漢 × JOSHUA/ });
        expect(link).toHaveAttribute('href', '/zh-hant/concerts/3');
        for (const word of ['1月 週六、日', 'BEXCO', '143,000韓元', '售票網站']) expect(link).toHaveTextContent(word);
        list.unmount();
        await show(detailPage('zh-Hant').Page(props('3')));
        expect(screen.getByRole('heading', { level: 1, name: '淨漢 × JOSHUA' })).toBeInTheDocument();
        for (const word of ['還有29天', '18:00', '1月（週六）', 'SEVENTEEN小分隊 · JOURNEY INTO [DREAMING] BUSAN', '9歲以上', '最近的車站: BEXCO站', '1月6日（週三）20:00（韓國時間）']) expect(screen.getByText(word)).toBeInTheDocument();
        expect(screen.getByRole('link', { name: '前往購票' })).toHaveAttribute('href', 'https://world.nol.com/a');
    });
    test.each(LANGS.filter((lang) => lang !== 'ko'))('%s 화면에는 한국어라고 표시하지 않은 한국어가 남아 있지 않다', async (lang) => {
        serve(200, ROWS.map((item) => ({ ...item, kopisId: 'PF1' })));
        for (const page of [listPage(lang).Page(), detailPage(lang).Page(props('3')), artistPage(lang).Page(props('20'))]) {
            const { container, unmount } = await show(page);
            expect(wordsOf(container)).not.toMatch(/[가-힣]/);
            unmount();
        }
        const { title, description } = await detailPage(lang).generateMetadata(props('3'));
        expect(`${title} ${description}`).not.toMatch(/[가-힣]/);
    });
    test('언어마다 나머지 세 언어로 가는 같은 화면의 주소가 있고, 검색 사이트에도 그렇게 알린다', async () => {
        for (const lang of LANGS) {
            const { unmount } = await show(detailPage(lang).Page(props('3')));
            expect(screen.getByLabelText(`${TEXT[lang].language}: ${LANG_NAME[lang]}`)).toBeInTheDocument();
            const meta = await detailPage(lang).generateMetadata(props('3'));
            const paths = meta.alternates?.languages as Record<string, string>;
            expect(meta.alternates?.canonical).toBe(paths[lang]);
            for (const other of LANGS.filter((each) => each !== lang)) expect(screen.getByRole('link', { name: LANG_NAME[other] })).toHaveAttribute('href', paths[other]);
            unmount();
        }
        expect(await detailPage('ja').generateMetadata(props('3'))).toMatchObject({ title: 'JEONGHAN × JOSHUA, 2027年1月30–31日', openGraph: { locale: 'ja_JP', alternateLocale: ['ko_KR', 'en_US', 'zh_TW'] } });
        expect(await detailPage('ko').generateMetadata(props('3'))).toMatchObject({ title: '정한 × 조슈아, 2027년 1월 30–31일' });
        expect(await detailPage('en').generateMetadata(props('3'))).toMatchObject({ title: 'Jeonghan × Joshua, Jan 30–31, 2027' });
    });
});

describe('공연 날 홈 맨 위', () => {
    const save = (travelDate: string) => createTrip({ title: '공연 날', travelDate, source: 'route', places: [
        { id: 'museum', title: '부산시립미술관', addr: '', lat: 35.1667, lng: 129.137, savedAt: 0, plannedTime: '14:00' },
        { id: 'show-3', title: '정한 × 조슈아 공연 · 벡스코', addr: '', lat: 35.1691, lng: 129.1363, savedAt: 0, plannedTime: '18:00' },
    ] });
    test('오늘 공연이 없으면 아무것도 그리지 않는다', () => {
        save('2027-01-30');
        const { container } = render(<ConcertDay />);
        expect(container).toBeEmptyDOMElement();
    });
    test('오늘이면 남은 시간과 지금 할 일 하나를 보여 준다', () => {
        jest.setSystemTime(new Date('2027-01-30T06:40:00Z')); // 서울 15:40
        save('2027-01-30');
        render(<ConcertDay />);
        expect(screen.getByText('2:20')).toBeInTheDocument();
        expect(screen.getByRole('heading', { name: '지금은 공연장으로 갈 시간' })).toBeInTheDocument();
        expect(screen.getByRole('link', { name: '길 안내 열기' }).getAttribute('href')).toContain('map.kakao.com/link/to/');
        expect(screen.getByText('정보 없음')).toBeInTheDocument();
        act(() => { jest.setSystemTime(new Date('2027-01-30T09:00:00Z')); window.dispatchEvent(new Event('kride:travel-sync-state')); });
        expect(screen.getByRole('heading', { name: '끝나면 벡스코역으로' })).toBeInTheDocument();
    });
});
