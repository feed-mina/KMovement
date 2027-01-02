import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import ShowCourseScreen from '@/components/concerts/ShowCourseScreen';
import EventCatalogScreen from '@/components/plugins/kpop/EventCatalogScreen';
import type { Partner } from '@/lib/kpop/partners';
import { KOPIS_SOURCE } from '@/lib/kpop/showText';
import { listTrips } from '@/lib/travel/trips';

let query = '';
const mockPush = jest.fn();
const mockReplace = jest.fn();
jest.mock('next/navigation', () => ({ usePathname: () => '/view/KPOP_EVENT_DETAIL/1', useRouter: () => ({ push: mockPush, replace: mockReplace }), useSearchParams: () => new URLSearchParams(query) }));
jest.mock('@/components/plugins/kpop/PersonalSaved', () => ({ SavedToggle: () => <button>저장</button> }));
let mockPartners: Partner[] = [];
jest.mock('@/lib/kpop/partners', () => {
    const real = jest.requireActual('@/lib/kpop/partners');
    return { ...real, partnerRows: (lang: string, areaCode?: string) => real.partnerRows(lang, areaCode, mockPartners) };
});

const about = (time: string) => `무대 정한 × 조슈아 (세븐틴 유닛) / 시작 ${time} / 가격 143,000원 / 나이 만 9세 이상 / 예매처 NOL 티켓 https://nol.yanolja.com/a / 해외 예매 https://world.nol.com/a / 예매 열림 추가 좌석 2027-01-05 20:00 / 확인처 예매처 / 확인한 날 2027-01-01`;
const ROWS = [
    { id: 1, artistId: 20, artistNameKo: '세븐틴(SEVENTEEN)', titleKo: 'JOURNEY INTO [DREAMING]', date: '2027-01-30', region: '부산', venue: '벡스코 제1전시장', officialUrl: 'https://nol.yanolja.com/a', description: about('18:00') },
    { id: 2, artistId: 20, artistNameKo: '세븐틴(SEVENTEEN)', titleKo: 'JOURNEY INTO [DREAMING]', date: '2027-01-31', region: '부산', venue: '벡스코 제1전시장', officialUrl: 'https://nol.yanolja.com/a', description: about('17:00') },
];
const PLACES = [
    { contentId: 'museum', title: '부산시립미술관', addr: '부산 해운대구', mapY: 35.1667, mapX: 129.137, artist: '방탄소년단', verified: true },
    { contentId: 'cinema', title: '영화의전당', addr: '부산 해운대구', mapY: 35.171, mapX: 129.1271, artist: '', verified: false },
    { contentId: 'beach', title: '민락수변공원', addr: '부산 수영구', mapY: 35.1545, mapX: 129.1300, artist: 'ATEEZ', verificationStatus: 'PENDING' },
    { contentId: 'gukbap', title: '수영 돼지국밥', addr: '부산 수영구', mapY: 35.165, mapX: 129.115, artist: 'NCT', contentTypeId: 'HOLY_FOOD', verificationStatus: 'PENDING' },
];
type Row = Record<string, unknown>;
const serve = ({ event = ROWS[0] as Row | null, status = 200, places = PLACES as unknown[], rows = ROWS as Row[] } = {}) => {
    global.fetch = jest.fn((url: string) => {
        const path = String(url);
        const reply = (data: unknown, code = 200, extra = {}) => Promise.resolve({ ok: code === 200, status: code, headers: { get: (name: string) => (name === 'X-Kpop-Today' ? '2027-01-01' : name === 'X-Kpop-Time-Zone' ? 'Asia/Seoul' : 'fan-events-v1') }, json: async () => ({ data, ...extra }) } as unknown as Response);
        if (path.includes('/kpop/events/')) return reply(event, status);
        if (path.includes('event-feed')) return reply({ items: rows, totalCount: rows.length, artists: [] });
        if (path.includes('visit-hours')) return reply(null, 200, { hours: { museum: { status: 'verified', weekly: Object.fromEntries([...Array(7)].map((_, day) => [day, [[600, 1080]]])) } } });
        if (path.includes('artistId=')) return reply([]);
        return reply(places);
    }) as unknown as typeof fetch;
};
beforeEach(() => { mockPartners = []; query = ''; mockPush.mockReset(); mockReplace.mockReset(); window.localStorage.clear(); serve(); });

describe('공연 상세', () => {
    const open = (refId = '1') => render(<EventCatalogScreen screenId="KPOP_EVENT_DETAIL" refId={refId} />);
    test('날짜·장소·가격·예매·확인한 곳이 먼저 나온다', async () => {
        open();
        expect(await screen.findByRole('heading', { level: 1, name: '정한 × 조슈아' })).toBeInTheDocument();
        expect(screen.getByText('D-29')).toBeInTheDocument();
        fireEvent.click(await screen.findByRole('button', { name: /31\s*17:00/ }));
        expect(mockReplace).toHaveBeenCalledWith(expect.stringContaining('/view/KPOP_EVENT_DETAIL/2?returnEvents='), { scroll: false });
        expect(screen.getByText('벡스코 제1전시장').closest('dd')).toHaveTextContent('부산 해운대구');
        expect(screen.getByText('143,000원', { selector: 'dd b' }).closest('dd')).toHaveTextContent('만 9세 이상');
        expect(screen.getByRole('link', { name: '예매처 열기 ↗' })).toHaveAttribute('href', 'https://nol.yanolja.com/a');
        expect(screen.getByText('추가 좌석').closest('dd')).toHaveTextContent('1월 5일 화요일 20:00');
        expect(screen.getByText('예매처에서 확인, 2027년 1월 1일')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: '이 공연으로 코스 만들기' })).toHaveAttribute('href', '/view/SHOW_COURSE/1');
    });
    test('3km 안 장소는 확인 상태와 함께, 서버가 말하지 않은 상태는 비워 둔다', async () => {
        open();
        expect((await screen.findByText('부산시립미술관')).closest('.cx-place')).toHaveTextContent('확인된 장소');
        expect(screen.getByText('영화의전당').closest('.cx-place')).not.toHaveTextContent('확인');
        expect(screen.getByText('민락수변공원').closest('.cx-place')).toHaveTextContent('확인 필요');
    });
    test('막차는 지어내지 않고, 준비물은 눌러서 남긴다', async () => {
        open();
        fireEvent.click(await screen.findByRole('tab', { name: '돌아오는 길' }));
        expect(screen.getByText('막차 정보 없음')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('tab', { name: '준비' }));
        fireEvent.click(screen.getByRole('checkbox', { name: /보조 배터리/ }));
        expect(JSON.parse(window.localStorage.getItem('kride:show-pack:1')!)).toEqual(['battery']);
        fireEvent.click(screen.getByRole('tab', { name: '가는 길' }));
        expect(screen.getByText('가까운 역: 벡스코역')).toBeInTheDocument();
    });
    test('KOPIS 공연: 좌석 가격과 출처를 적고, 표에 없는 공연장은 저장된 주소로 안내한다', async () => {
        const hall = { ...ROWS[0], region: '대구', venue: '대구 엑스코', venueAddress: '대구광역시 북구 엑스코로 10', venueLat: 35.907, venueLng: 128.613, priceMin: 99000, priceMax: 143000, priceText: 'R석 143,000원, S석 99,000원', kopisId: 'PF1' };
        serve({ event: hall, rows: [hall] });
        const view = open();
        expect(await screen.findByText('R석 143,000원, S석 99,000원')).toBeInTheDocument();
        expect(screen.getByText('99,000~143,000원')).toBeInTheDocument();
        expect(screen.getByText(KOPIS_SOURCE)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('tab', { name: '가는 길' }));
        expect(screen.getByText('가까운 역은 아직 확인하지 못했어요')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: /카카오맵으로 길찾기/ }).getAttribute('href')).toContain('35.907,128.613');
        view.unmount();
        serve();
        open();
        await screen.findByRole('heading', { level: 1, name: '정한 × 조슈아' });
        expect(screen.queryByText(KOPIS_SOURCE)).toBeNull();
    });
    test('제휴 링크는 그 지역 것만 개요에 광고라고 적고, 링크가 없으면 칸이 없다', async () => {
        const view = open();
        await screen.findByText('부산시립미술관');
        expect(screen.queryByText('광고')).toBeNull();
        view.unmount();
        mockPartners = [
            { id: 'stay-busan', kind: 'stay', seller: '숙소 파는 곳', areas: ['6'], links: { ko: { name: '부산 숙소', url: 'https://stay.example/busan' } } },
            { id: 'stay-seoul', kind: 'stay', seller: '숙소 파는 곳', areas: ['1'], links: { ko: { name: '서울 숙소', url: 'https://stay.example/seoul' } } },
        ];
        open();
        expect(await screen.findByRole('link', { name: /^광고\s*부산 숙소/ })).toHaveAttribute('href', 'https://stay.example/busan');
        expect(screen.queryByText('서울 숙소')).toBeNull();
        fireEvent.click(screen.getByRole('tab', { name: '준비' }));
        expect(screen.queryByText('광고')).toBeNull();
    });
    test('없는 공연과 읽지 못한 공연을 다르게 말한다', async () => {
        serve({ event: null, status: 404 });
        const view = open('99');
        expect(await screen.findByText(/공연을 찾을 수 없어요/)).toBeInTheDocument();
        view.unmount();
        serve({ status: 500 });
        open();
        expect(await screen.findByRole('alert')).toHaveTextContent('불러오지 못했어요');
    });
    test('해외 일정은 원래 상세 화면이 맡는다', async () => {
        serve({ event: { ...ROWS[0], region: '일본', venue: '도쿄돔', titleKo: '도쿄 공연' } });
        open();
        expect(await screen.findByRole('heading', { name: '이벤트 상세' })).toBeInTheDocument();
    });
});

describe('공연에서 거꾸로 짠 하루', () => {
    const open = () => render(<ShowCourseScreen screenId="SHOW_COURSE" refId="1" />);
    test('18:00 공연 90분 전 도착까지 확인된 장소를 넣어 채운다', async () => {
        open();
        expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('18:00 공연에서거꾸로 짠 하루');
        const items = screen.getAllByRole('listitem').map((item) => item.textContent);
        expect(items.join()).toContain('16:30벡스코 도착');
        expect(items.join()).toContain('확인된 장소');
        expect(items.join()).toContain('18:00까지');
        expect(screen.getByText('막차 정보 없음')).toBeInTheDocument();
    });
    test('장소를 바꾸면 그곳이 빠지고, 저장하면 공연까지 든 여행이 생긴다', async () => {
        open();
        fireEvent.click(await screen.findByRole('button', { name: '장소 바꾸기' }));
        fireEvent.click(screen.getByRole('button', { name: '부산시립미술관 대신 다른 곳' }));
        expect(screen.queryByText('부산시립미술관')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: '이대로 저장' }));
        const [trip] = listTrips();
        expect(trip).toMatchObject({ title: '정한 × 조슈아 공연 날', travelDate: '2027-01-30', source: 'route' });
        expect(trip.stops[trip.stops.length - 1]).toMatchObject({ id: 'show-1', plannedTime: '18:00' });
        expect(mockPush).toHaveBeenCalledWith('/view/TRIP_LIVE');
    });
    test('시작 시간을 모르면 지어내지 않는다', async () => {
        serve({ event: { ...ROWS[0], id: 9, description: '가격 143,000원' } });
        render(<ShowCourseScreen screenId="SHOW_COURSE" refId="9" />);
        expect(await screen.findByText(/시작 시간이 아직 확인되지 않았어요/)).toBeInTheDocument();
    });
});
