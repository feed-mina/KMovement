import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import ArtistProfile from '@/components/concerts/ArtistProfile';
import HomeShows from '@/components/concerts/HomeShows';
import EventCatalogScreen from '@/components/plugins/kpop/EventCatalogScreen';
import { AuthContext } from '@/context/AuthContext';
import { KOPIS_SOURCE } from '@/lib/kpop/showText';

let query = '';
const mockReplace = jest.fn();
jest.mock('next/navigation', () => ({ usePathname: () => '/view/KPOP_EVENTS', useRouter: () => ({ push: jest.fn(), replace: mockReplace }), useSearchParams: () => new URLSearchParams(query) }));
jest.mock('@/context/AuthContext', () => ({ AuthContext: jest.requireActual('react').createContext(undefined) }));
jest.mock('@/components/plugins/kpop/PersonalSaved', () => ({ SavedToggle: () => <button>저장</button> }));
jest.mock('@/components/plugins/kpop/ArtistMedia', () => ({ __esModule: true, default: () => <p>사진</p>, reviewedPhoto: () => undefined }));

const about = (extra = '') => `시작 19:00 / 가격 121,000~165,000원 / 확인처 공식 공지 / 확인한 날 2027-01-01${extra}`;
const ROWS = [
    { id: 1, artistId: 10, artistNameKo: '태연(Taeyeon)', titleKo: 'TAEYEON CONCERT', date: '2027-01-15', region: '서울', venue: 'KSPO DOME', officialUrl: 'https://weverse.io/a', description: about() },
    { id: 2, artistId: 10, artistNameKo: '태연(Taeyeon)', titleKo: 'TAEYEON CONCERT', date: '2027-01-16', region: '서울', venue: 'KSPO DOME', officialUrl: 'https://weverse.io/a', description: about() },
    { id: 3, artistId: 20, artistNameKo: '세븐틴(SEVENTEEN)', titleKo: 'JOURNEY', date: '2027-01-30', region: '부산', venue: '벡스코', officialUrl: 'https://nol.yanolja.com/a', description: '무대 정한 × 조슈아 (세븐틴 유닛)' },
    { id: 4, artistId: 30, artistNameKo: '이영지', titleKo: 'LEE YOUNGJI', date: '2027-02-06', region: '경기', venue: '킨텍스', officialUrl: null, description: null },
];
const PLACES = [
    { contentId: 'a', title: '평창 송어축제', addr: '강원특별자치도 평창군 진부면', verificationStatus: null },
    { contentId: 'b', title: '포동푸딩', addr: '서울특별시 성동구 성수동', verificationStatus: 'UNOFFICIAL' },
    { contentId: 'c', title: 'URBAN81', addr: '서울 강남구', verificationStatus: 'PENDING' },
];
const mockFetch = (rows: unknown[] = ROWS, { status = 200, places = PLACES, mine = [] as unknown[], followed = [] as unknown[] } = {}) => {
    global.fetch = jest.fn((url: string) => {
        const personal = url.includes('/me/');
        const items = personal ? mine : rows;
        const data = url.includes('tour/holy') ? places : url.includes('event-feed') ? { items, totalCount: items.length, artists: personal ? followed : [] } : [];
        return Promise.resolve({ ok: status === 200, status, headers: { get: () => 'fan-events-v1' }, json: async () => ({ data }) } as unknown as Response);
    }) as unknown as typeof fetch;
};
const signedIn = ({ children }: { children: React.ReactNode }) => <AuthContext.Provider value={{ isLoading: false, isLoggedIn: true, user: { userSqno: 7 } } as never}>{children}</AuthContext.Provider>;

beforeEach(() => { query = ''; mockReplace.mockReset(); jest.useFakeTimers({ now: new Date('2027-01-01T03:00:00Z'), doNotFake: ['setTimeout', 'clearTimeout', 'setImmediate', 'queueMicrotask', 'nextTick'] }); mockFetch(); });
afterEach(() => jest.useRealTimers());

describe('홈 맨 위의 공연', () => {
    test('가장 가까운 공연이 큰 티켓으로 나오고 나머지는 작은 티켓이다', async () => {
        render(<HomeShows />);
        const ticket = await screen.findByRole('article', { name: '태연 공연' });
        expect(ticket).toHaveTextContent('D-14');
        expect(ticket).toHaveTextContent('1월15–16');
        expect(ticket).toHaveTextContent('금 19:00, 토 19:00');
        expect(within(ticket).getByRole('link', { name: '공연 자세히 보기' })).toHaveAttribute('href', '/view/KPOP_EVENT_DETAIL/1');
        expect(within(ticket).getByRole('link', { name: '이 공연으로 코스 만들기' })).toHaveAttribute('href', '/view/SHOW_COURSE/1');
        expect(screen.getByRole('heading', { name: '1월 한국 공연 2건' })).toBeInTheDocument();
        expect(screen.getByRole('link', { name: /정한 × 조슈아/ })).toHaveAttribute('href', '/view/KPOP_EVENT_DETAIL/3');
        expect(screen.queryByText(KOPIS_SOURCE)).toBeNull();
    });
    test('KOPIS 공연이 있으면 홈에도 출처를 적는다', async () => {
        mockFetch(ROWS.map((row) => ({ ...row, kopisId: `PF${row.artistId}` })));
        render(<HomeShows />);
        expect(await screen.findByText(KOPIS_SOURCE)).toBeInTheDocument();
    });
    test('아티스트를 누르면 그 아티스트의 공연으로 바뀐다', async () => {
        render(<HomeShows />);
        fireEvent.click(await screen.findByRole('button', { name: '세븐틴' }));
        expect(screen.getByRole('article', { name: '정한 × 조슈아 공연' })).toHaveTextContent('토 시간 확인 중');
    });
    test('로그인했으면 내가 저장한 아티스트가 먼저다', async () => {
        mockFetch(ROWS, { mine: [ROWS[2]], followed: [{ id: 20, name: '세븐틴' }] });
        render(<HomeShows />, { wrapper: signedIn });
        expect(await screen.findByRole('article', { name: '정한 × 조슈아 공연' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: '내 아티스트' })).toHaveAttribute('aria-pressed', 'true');
    });
    test.each([['공연이 없을 때', () => mockFetch([])], ['읽지 못했을 때', () => mockFetch([], { status: 500 })]])('%s 는 자리를 비워 원래 홈을 그대로 보여준다', async (_name, prepare) => {
        prepare();
        const { container } = render(<HomeShows />);
        await screen.findByRole('status');
        await new Promise((done) => setTimeout(done, 20));
        expect(container).toBeEmptyDOMElement();
    });
});

describe('공연 목록', () => {
    const list = () => render(<EventCatalogScreen screenId="KPOP_EVENTS" refId={null} />);
    test('주마다 나뉘고 줄마다 이름·가격·확인한 곳이 있다', async () => {
        list();
        const row = await screen.findByRole('link', { name: /태연/ });
        expect(row).toHaveTextContent('121,000원부터');
        expect(row).toHaveTextContent('공식 공지');
        expect(screen.getByRole('region', { name: '1월 11일부터 17일' })).toContainElement(row);
        expect(screen.getByRole('link', { name: /정한/ })).toHaveTextContent('예매처');
        expect(screen.getByRole('link', { name: /이영지/ })).toHaveTextContent('가격 확인 중');
        expect((fetch as jest.Mock).mock.calls[0][0]).toContain('geography=domestic&from=2027-01-01&to=2028-01-01&size=60');
        expect(screen.queryByText(KOPIS_SOURCE)).toBeNull();
    });
    test('KOPIS 공연이 보이면 맨 아래에 출처를 적는다', async () => {
        query = 'area=busan';
        mockFetch([ROWS[0], { ...ROWS[2], kopisId: 'PF1' }]);
        const view = list();
        expect(await screen.findByText(KOPIS_SOURCE)).toBeInTheDocument();
        view.unmount();
        query = 'area=seoul';
        list();
        expect(await screen.findByRole('link', { name: /태연/ })).toBeInTheDocument();
        expect(screen.queryByText(KOPIS_SOURCE)).toBeNull();
    });
    test('달·지역 단추는 주소에 남고 그 조건만 보여준다', async () => {
        list();
        fireEvent.click(await screen.findByRole('button', { name: '2월 1건' }));
        expect(mockReplace).toHaveBeenLastCalledWith('/view/KPOP_EVENTS?m=2027-02', { scroll: false });
    });
    test('주소의 지역 조건을 그대로 쓴다', async () => {
        query = 'area=busan';
        list();
        expect(await screen.findByRole('link', { name: /정한/ })).toBeInTheDocument();
        expect(screen.queryByRole('link', { name: /태연/ })).toBeNull();
    });
    test('내 아티스트는 로그인하지 않으면 묻지 않고 로그인으로 안내한다', async () => {
        query = 'mine=1';
        list();
        expect(await screen.findByRole('link', { name: '로그인하고 돌아오기' })).toHaveAttribute('href', expect.stringContaining(encodeURIComponent('mine=1')));
        expect(fetch).not.toHaveBeenCalled();
    });
    test('비었을 때와 읽지 못했을 때를 다르게 말한다', async () => {
        mockFetch([], { status: 500 });
        list();
        expect(await screen.findByRole('alert')).toHaveTextContent('연결이 안 된');
        mockFetch([]);
        fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
        expect(await screen.findByText(/지금 확인된 한국 공연이 없어요/)).toBeInTheDocument();
        expect(screen.getByRole('link', { name: '해외·온라인 일정까지 보기' })).toHaveAttribute('href', '/view/KPOP_EVENTS?scope=all');
    });
});

describe('아티스트 화면', () => {
    const artist = { id: 20, nameKo: '세븐틴(SEVENTEEN)' };
    const draw = () => render(<ArtistProfile artist={artist} backHref="/view/KPOP_EXPLORE" channels={<p>공식 채널</p>} />);
    test('한눈에: 다음 공연과 장소가 함께 나오고 탭에 수가 적힌다', async () => {
        mockFetch([ROWS[2]]);
        draw();
        expect(screen.getByRole('heading', { level: 1, name: '세븐틴(SEVENTEEN)' })).toBeInTheDocument();
        expect(await screen.findByRole('tab', { name: '공연 1' })).toBeInTheDocument();
        expect(await screen.findByRole('tab', { name: '장소 3' })).toBeInTheDocument();
        expect(screen.getByText('평창 송어축제').closest('.cx-place')).toHaveTextContent('강원 평창군확인된 장소');
        expect(screen.getByText('포동푸딩').closest('.cx-place')).toHaveTextContent('비공식');
        fireEvent.click(screen.getByRole('tab', { name: '소식' }));
        expect(mockReplace).toHaveBeenLastCalledWith('/view/KPOP_EVENTS?section=events', { scroll: false });
    });
    test('장소 탭은 지역으로 고른다', async () => {
        query = 'section=places';
        draw();
        fireEvent.click(await screen.findByRole('button', { name: '서울 2' }));
        expect(screen.queryByText('평창 송어축제')).toBeNull();
        expect(screen.getByText('URBAN81').closest('.cx-place')).toHaveTextContent('확인 필요');
    });
});
