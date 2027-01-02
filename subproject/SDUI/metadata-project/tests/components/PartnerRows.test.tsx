import { fireEvent, render, screen, within } from '@testing-library/react';
import PartnerRows from '@/components/concerts/PartnerRows';
import { PublicConcertDetail } from '@/components/concerts/PublicConcerts';
import { groupShows } from '@/lib/kpop/concerts';
import { creatripUrl, PARTNER_TEXT, partnerRows, type Partner } from '@/lib/kpop/partners';
import { LANGS } from '@/lib/kpop/showLang';
import { bookingLinks } from '@/lib/travel/booking';

/** 2027-01-01 가이드 6단계: 제휴 링크마다 '광고', 링크가 없으면 칸이 없다. 진짜 코드 대신 시험용 목록을 쓴다. */
let mockPartners: Partner[] = [];
jest.mock('@/lib/kpop/partners', () => {
    const real = jest.requireActual('@/lib/kpop/partners');
    return { ...real, partnerRows: (lang: string, areaCode?: string) => real.partnerRows(lang, areaCode, mockPartners) };
});
const SAMPLE: Partner[] = [
    { id: 'stay-busan', kind: 'stay', seller: '숙소 파는 곳', areas: ['6'], links: { ko: { name: '부산 숙소', url: 'https://stay.example/busan' } } },
    { id: 'dance', kind: 'play', seller: 'Play Shop', links: { ko: { name: '댄스 수업', url: 'https://play.example/ko' }, en: { name: 'Dance class', url: 'https://play.example/en' }, ja: { name: 'ダンス体験' } } },
];
beforeEach(() => { mockPartners = SAMPLE; global.fetch = jest.fn(async () => ({ ok: true })) as unknown as typeof fetch; });

test('크리에이트립 주소에 코드를 붙이고, 코드가 없거나 모양이 틀리면 주소를 만들지 않는다', () => {
    expect(creatripUrl('https://creatrip.com/en/spot/11093', 'AFF-zzz9z99')).toBe('https://creatrip.com/en/spot/11093?utm_source=AFF-zzz9z99');
    expect(creatripUrl('https://creatrip.com/en/spot/list?category=900', 'AFF-zzz9z99')).toBe('https://creatrip.com/en/spot/list?category=900&utm_source=AFF-zzz9z99');
    for (const code of ['', 'AFF-', 'zzz9z99', 'AFF-a b', 'AFF-a&b=1']) expect(creatripUrl('https://creatrip.com/en', code)).toBeUndefined();
});

test('실제 목록의 줄은 모두 https 이고, 크리에이트립 줄에는 코드가 들어 있다', () => {
    const real = jest.requireActual<typeof import('@/lib/kpop/partners')>('@/lib/kpop/partners');
    expect(new Set(real.PARTNERS.map((item) => item.id)).size).toBe(real.PARTNERS.length);
    for (const lang of LANGS) {
        for (const row of real.PARTNERS.flatMap((item) => real.partnerRows(lang, item.areas?.[0], [item]))) {
            expect(row.url).toMatch(/^https:\/\//);
            if (row.url.includes('creatrip.com')) expect(row.url).toMatch(/[?&]utm_source=AFF-\w+$/);
        }
    }
});

test('그 언어의 주소가 있고 지역이 맞는 줄만 고른다', () => {
    expect(partnerRows('ko', '6').map((row) => row.id)).toEqual(['stay-busan', 'dance']);
    expect(partnerRows('ko', '1').map((row) => row.id)).toEqual(['dance']);
    expect(partnerRows('ko').map((row) => row.id)).toEqual(['dance']);
    expect(partnerRows('en', '6').map((row) => row.name)).toEqual(['Dance class']);
    expect(partnerRows('ja', '6')).toEqual([]);
});

test('줄마다 광고라고 적고, 수수료를 받는다고 알리고, 누르면 기록을 남긴다', async () => {
    render(<PartnerRows areaCode="6" />);
    expect(screen.getByRole('heading', { name: '공연 앞뒤로 할 것' })).toBeInTheDocument();
    expect(screen.getByText(/수수료를 받아요/)).toBeInTheDocument();
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(2);
    for (const link of links) {
        expect(within(link).getByText('광고')).toBeInTheDocument();
        expect(link).toHaveAttribute('rel', expect.stringContaining('sponsored'));
    }
    expect(links[0]).toHaveTextContent('숙소 · 숙소 파는 곳');
    fireEvent.click(links[0]);
    await Promise.resolve();
    expect(global.fetch).toHaveBeenCalledWith('/api/v1/travel/booking-clicks', expect.objectContaining({ body: expect.stringContaining('"placeKey":"stay-busan","category":"STAY","source":"concert_detail"') }));
});

test('다른 언어에서는 그 언어로 적고, 보여 줄 링크가 없으면 칸을 그리지 않는다', () => {
    const view = render(<PartnerRows areaCode="6" lang="en" />);
    expect(screen.getByRole('link', { name: /^Ad\s*Dance class/ })).toHaveAttribute('href', 'https://play.example/en');
    view.unmount();
    expect(render(<PartnerRows areaCode="6" lang="ja" />).container).toBeEmptyDOMElement();
    for (const lang of LANGS) for (const word of Object.values(PARTNER_TEXT[lang])) expect(word).not.toBe('');
});

test('검색으로 들어오는 공연 상세에도 공연장 지역에 맞는 줄만 나온다', () => {
    const [show] = groupShows([{ id: 1, artistId: 20, artistNameKo: '세븐틴(SEVENTEEN)', titleKo: 'JOURNEY', date: '2027-01-30', region: '부산', venue: '부산 새 공연장' }]);
    const view = render(<PublicConcertDetail lang="ko" show={show} spots={[]} today="2027-01-01" />);
    expect(screen.getAllByText('광고')).toHaveLength(2);
    view.unmount();
    render(<PublicConcertDetail lang="ko" show={{ ...show, region: '서울' }} spots={[]} today="2027-01-01" />);
    expect(screen.getAllByText('광고')).toHaveLength(1);
});

test('장소와 저장한 코스의 예약 칸도 제휴 링크가 있으면 광고라고 적고, 없으면 지도 검색 그대로다', () => {
    const place = { title: '광안리', lat: 35.15, lng: 129.11, addr: '부산광역시 수영구' };
    expect(bookingLinks(place).map(({ category, label, ad }) => [category, label, ad])).toEqual([['STAY', '부산 숙소', '광고'], ['TOUR', '댄스 수업', '광고'], ['TRANSPORT', '가는 길·교통', undefined]]);
    expect(bookingLinks({ ...place, addr: '서울 종로구' })[0]).toMatchObject({ label: '근처 숙소 예약', url: expect.stringContaining('google.com/maps') });
    mockPartners = [];
    expect(bookingLinks(place).some((link) => link.ad)).toBe(false);
});
