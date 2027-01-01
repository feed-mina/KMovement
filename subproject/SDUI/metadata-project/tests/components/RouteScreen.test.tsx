import React from 'react';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import RouteScreen, { legLabel } from '@/components/plugins/travel/RouteScreen';
import { fetchHolyArtists, fetchHolyPois, fetchRestaurants } from '@/services/tourApi';
import { getActiveTrip } from '@/lib/travel/trips';

// 지도 SDK 로딩을 피하기 위해 RouteMap을 스텁 처리
jest.mock('@/components/fields/kride/maps/RouteMap', () => ({
    __esModule: true,
    default: () => <div data-testid="route-map" />,
}));

// 도착 카드는 자기 테스트(ArrivalCard.test.tsx)에서 본다. 여기서는 어느 장소에 붙는지만 확인하고 서버 호출 수에 섞이지 않게 스텁 처리
jest.mock('@/components/fields/kride/ArrivalCard', () => ({
    __esModule: true,
    default: ({ data }: { data: { name?: string } }) => <div data-testid="arrival-card" data-place={data?.name} />,
}));

jest.mock('@/services/tourApi', () => ({
    __esModule: true,
    fetchRestaurants: jest.fn(() => Promise.resolve([
        { contentId: '1', title: '가나돈까스', mapX: 127.0, mapY: 37.5 },
    ])),
    fetchHolyPois: jest.fn(() => Promise.resolve([])),
    fetchHolyArtists: jest.fn(() => Promise.resolve([])),
}));

const mockedFetch = jest.fn(() =>
    Promise.resolve({ ok: true, json: () => Promise.resolve({ itinerary: [{ day: 1, morning: { places: [{ name: '장소' }] } }], mapData: { markers: [] } }) }),
);
// @ts-expect-error jsdom global
global.fetch = mockedFetch;

const mockPush = jest.fn();
jest.mock('next/navigation', () => ({useRouter: () => ({push: mockPush})}));
beforeEach(() => { sessionStorage.clear(); mockPush.mockClear(); mockedFetch.mockClear(); mockAuth = {user:null,isLoggedIn:true}; });

let mockAuth: { user: { socialType?: string } | null; isLoggedIn: boolean } = { user: null, isLoggedIn: true };
jest.mock('@/context/AuthContext', () => ({ useAuth: () => mockAuth, AuthContext: jest.requireActual('react').createContext(undefined) }));

describe('RouteScreen — [동선] 기본/AI 코스 토글', () => {
    beforeEach(() => {
        mockedFetch.mockClear();
        (fetchRestaurants as jest.Mock).mockClear();
        mockAuth = { user: null, isLoggedIn: true };
    });

    it('로그인 여부와 관계없이 공유 버튼을 표시한다', async () => {
        render(<RouteScreen screenId="ROUTE_PLANNER" refId={null} />);
        await waitFor(() => expect(screen.getByTestId('route-map')).toBeInTheDocument());
        expect(screen.getByRole('button', { name: '공유' })).toBeInTheDocument();
    });

    it('기본은 tour 모드로 TourAPI POI를 불러와 지도를 그린다', async () => {
        render(<RouteScreen screenId="ROUTE_PLANNER" refId={null} />);
        await waitFor(() => expect(screen.getByTestId('route-map')).toBeInTheDocument());
        expect(fetchRestaurants).toHaveBeenCalledWith({ areaCode: '1', numOfRows: 40, pageNo: 1 });
        expect(mockedFetch).not.toHaveBeenCalled(); // AI는 아직 호출 안 함
    });

    it('좌표가 있는 코스 장소 아래에 도착 카드를 붙인다', async () => {
        render(<RouteScreen screenId="ROUTE_PLANNER" refId={null} />);
        expect(await screen.findByTestId('arrival-card')).toHaveAttribute('data-place', '가나돈까스');
    });

    it('AI 코스 클릭 시 FastAPI 일정 엔드포인트를 호출한다', async () => {
        render(<RouteScreen screenId="ROUTE_PLANNER" refId={null} />);
        await waitFor(() => expect(screen.getByTestId('route-map')).toBeInTheDocument());

        fireEvent.click(screen.getByText('AI 코스'));
        fireEvent.change(screen.getByLabelText('방문 날짜'),{target:{value:'2026-10-26'}});
        fireEvent.click(screen.getByRole('checkbox'));
        fireEvent.click(screen.getByRole('button', { name: '코스 만들기' }));

        await waitFor(() => expect(mockedFetch).toHaveBeenCalled());
        expect(mockedFetch).toHaveBeenCalledWith('/api/kride/recommend/itinerary', expect.objectContaining({ method: 'POST' }));
    });

    it('AI 코스는 한 번만 요청한다', async () => {
        render(<RouteScreen screenId="ROUTE_PLANNER" refId={null} />);
        await waitFor(() => expect(screen.getByTestId('route-map')).toBeInTheDocument());

        fireEvent.click(screen.getByText('AI 코스'));
        fireEvent.change(screen.getByLabelText('방문 날짜'),{target:{value:'2026-10-26'}});
        fireEvent.click(screen.getByRole('checkbox'));
        fireEvent.click(screen.getByRole('button', { name: '코스 만들기' }));
        await waitFor(() => expect(mockedFetch).toHaveBeenCalledTimes(1));
        fireEvent.click(screen.getByText('기본 코스'));
        fireEvent.click(screen.getByText('AI 코스'));
        fireEvent.change(screen.getByLabelText('방문 날짜'),{target:{value:'2026-10-26'}});
        fireEvent.click(screen.getByRole('button', { name: '코스 만들기' }));
        expect(mockedFetch).toHaveBeenCalledTimes(1);
    });
});

// 벤치마킹 H2: 기본 코스 조회 실패는 텍스트가 아니라 공용 오류 패널 + 재시도(새로고침 없음)
describe('RouteScreen — 상태 패널', () => {
    beforeEach(() => {
        mockedFetch.mockClear();
        (fetchRestaurants as jest.Mock).mockClear();
        (fetchHolyPois as jest.Mock).mockReset().mockResolvedValue([]);
    });

    /** 처음 화면(성지순례)을 다 불러온 뒤 맛집투어로 바꾼다. 맛집 코스의 대체 순서를 보는 시험에서 쓴다. */
    const openFoodCourse = async (prepare: () => void) => {
        render(<RouteScreen screenId="ROUTE_PLANNER" refId={null} />);
        await screen.findByRole('button', { name: '가나돈까스 지도에서 선택' });
        (fetchHolyPois as jest.Mock).mockClear();
        prepare();
        fireEvent.click(screen.getByRole('button', { name: '맛집투어' }));
    };

    it.each(['요청 실패', '빈 응답'])('맛집투어에서 TourAPI %s 시 같은 지역 성지 맛집을 보여 준다', async (result) => {
        await openFoodCourse(() => {
            if (result === '요청 실패') {
                (fetchRestaurants as jest.Mock).mockRejectedValueOnce(new Error('LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS'));
            } else {
                (fetchRestaurants as jest.Mock).mockResolvedValueOnce([]);
            }
            (fetchHolyPois as jest.Mock).mockResolvedValueOnce([{ contentId: 'h1', title: '성지 식당', mapX: 127.0, mapY: 37.5 }]);
        });
        expect(await screen.findByText(/관광공사 자료를 지금 받지 못해서/)).toBeInTheDocument();
        expect(fetchHolyPois).toHaveBeenCalledTimes(1);
        expect(fetchHolyPois).toHaveBeenCalledWith({ areaCode: '1', kind: 'FOOD' });
        expect(screen.getByRole('button', { name: '성지 식당 지도에서 선택' })).toBeInTheDocument();
        expect(screen.getByTestId('route-map')).toBeInTheDocument();
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('맛집투어에서 TourAPI와 성지 맛집이 비어 있으면 같은 지역의 일반 성지를 보여 준다', async () => {
        await openFoodCourse(() => {
            (fetchRestaurants as jest.Mock).mockResolvedValueOnce([]);
            (fetchHolyPois as jest.Mock)
                .mockResolvedValueOnce([])
                .mockResolvedValueOnce([{ contentId: 'h2', title: '촬영지 공원', mapX: 127.0, mapY: 37.5 }]);
        });

        expect(await screen.findByRole('button', { name: '촬영지 공원 지도에서 선택' })).toBeInTheDocument();
        expect(fetchHolyPois).toHaveBeenNthCalledWith(1, { areaCode: '1', kind: 'FOOD' });
        expect(fetchHolyPois).toHaveBeenNthCalledWith(2, { areaCode: '1' });
        expect(screen.getByText(/관광공사 자료를 지금 받지 못해서/)).toBeInTheDocument();
    });

    it('성지순례는 고른 지역의 성지를 먼저 보여 주고 맛집은 부르지 않는다', async () => {
        (fetchHolyPois as jest.Mock).mockResolvedValueOnce([{ contentId: 'h3', title: '뮤비 촬영지', mapX: 127.0, mapY: 37.5 }]);
        render(<RouteScreen screenId="ROUTE_PLANNER" refId={null} />);

        expect(await screen.findByRole('button', { name: '뮤비 촬영지 지도에서 선택' })).toBeInTheDocument();
        expect(fetchHolyPois).toHaveBeenCalledWith({ areaCode: '1' });
        expect(fetchRestaurants).not.toHaveBeenCalled();
        expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    it('성지가 없는 지역은 맛집으로 바꿔 보여 주고 그 사실을 적는다', async () => {
        render(<RouteScreen screenId="ROUTE_PLANNER" refId={null} />);

        expect(await screen.findByRole('button', { name: '가나돈까스 지도에서 선택' })).toBeInTheDocument();
        expect(screen.getByText('서울에는 성지 장소가 아직 없어서, 이 지역 맛집으로 보여 드려요.')).toBeInTheDocument();
    });

    it('아티스트를 고르면 그 아티스트의 장소만 부르고, 없으면 다른 성지로 바꿔 알려 준다', async () => {
        (fetchHolyArtists as jest.Mock).mockResolvedValueOnce([{ artistId: 18, name: '태연(Taeyeon)', poiCount: 31, regionCount: 8 }]);
        (fetchHolyPois as jest.Mock).mockResolvedValue([{ contentId: 'h4', title: '다른 성지', mapX: 127.0, mapY: 37.5 }]);
        render(<RouteScreen screenId="ROUTE_PLANNER" refId={null} />);
        const select = await screen.findByLabelText('아티스트');
        expect(screen.getByRole('option', { name: '태연(Taeyeon) (31곳 · 8개 지역)' })).toBeInTheDocument();

        (fetchHolyPois as jest.Mock).mockResolvedValueOnce([{ contentId: 'h5', title: '앨범 촬영지', mapX: 127.0, mapY: 37.5 }]);
        fireEvent.change(select, { target: { value: '18' } });
        expect(await screen.findByRole('button', { name: '앨범 촬영지 지도에서 선택' })).toBeInTheDocument();
        expect(fetchHolyPois).toHaveBeenLastCalledWith({ areaCode: '1', artistId: 18 });

        (fetchHolyPois as jest.Mock).mockResolvedValueOnce([]);
        fireEvent.click(screen.getByRole('button', { name: '부산' }));
        expect(await screen.findByText('부산에는 태연(Taeyeon) 장소가 아직 없어서, 이 지역의 다른 성지를 보여 드려요.')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: '다른 성지 지도에서 선택' })).toBeInTheDocument();
    });

    it('모든 장소 목록이 비어 있으면 오류 패널을 보이고 다시 시도로 복구한다', async () => {
        (fetchRestaurants as jest.Mock).mockResolvedValueOnce([]);
        render(<RouteScreen screenId="ROUTE_PLANNER" refId={null} />);

        expect(await screen.findByRole('alert')).toHaveTextContent('장소를 불러오지 못했어요');
        expect(screen.queryByTestId('route-map')).not.toBeInTheDocument();
        expect(fetchHolyPois).toHaveBeenCalledTimes(1);
        fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));

        expect(await screen.findByRole('button', { name: '가나돈까스 지도에서 선택' })).toBeInTheDocument();
        expect(fetchRestaurants).toHaveBeenCalledTimes(2);
        expect(fetchHolyPois).toHaveBeenCalledTimes(2);
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        expect(screen.queryByText(/관광공사 자료를 지금 받지 못해서/)).not.toBeInTheDocument();
    });

    it('기본 코스 조회 실패 시 오류 패널을 보이고 다시 시도로 복구한다', async () => {
        (fetchRestaurants as jest.Mock)
            .mockRejectedValueOnce(new Error('TourAPI down'))
            .mockResolvedValueOnce([{ contentId: '1', title: '가나돈까스', mapX: 127.0, mapY: 37.5 }]);
        render(<RouteScreen screenId="ROUTE_PLANNER" refId={null} />);
        const alert = await screen.findByRole('alert');
        expect(alert).toHaveTextContent('장소를 불러오지 못했어요');
        fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
        await waitFor(() => expect(screen.getByTestId('route-map')).toBeInTheDocument());
        expect(fetchRestaurants).toHaveBeenCalledTimes(2);
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('AI 코스 서버 오류는 고른 조건을 보여주고 같은 조건으로 재시도한다', async () => {
        mockedFetch.mockResolvedValueOnce({ ok: false, status: 500, json: () => Promise.resolve({}) } as never);
        render(<RouteScreen screenId="ROUTE_PLANNER" refId={null} />);
        await waitFor(() => expect(screen.getByTestId('route-map')).toBeInTheDocument());
        fireEvent.click(screen.getByText('AI 코스'));
        fireEvent.change(screen.getByLabelText('방문 날짜'),{target:{value:'2026-10-26'}});
        fireEvent.click(screen.getByRole('checkbox'));
        fireEvent.click(screen.getByRole('button', { name: '코스 만들기' }));
        const alert = await screen.findByRole('alert');
        expect(alert).toHaveTextContent('AI 코스를 불러오지 못했어요');
        expect(alert).toHaveTextContent('성지순례');
        fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
        await waitFor(() => expect(mockedFetch).toHaveBeenCalledTimes(2));
        expect(JSON.parse((mockedFetch.mock.calls[1] as unknown as [string, RequestInit])[1].body as string)).toEqual(
            JSON.parse((mockedFetch.mock.calls[0] as unknown as [string, RequestInit])[1].body as string),
        );
    });
});

// 벤치마킹 H5: 조건 카드가 항상 위에 있고 기본 코스도 지역을 쓴다 · segmented 2개 · 하단 액션 바 · 구간 이동 한 줄
describe('RouteScreen — H5 조건 → 결과', () => {
    beforeEach(() => {
        mockedFetch.mockClear();
        (fetchRestaurants as jest.Mock).mockClear();
        (fetchRestaurants as jest.Mock).mockResolvedValue([
            { contentId: '1', title: '가나돈까스', mapX: 127.0, mapY: 37.5 },
            { contentId: '2', title: '광장시장', mapX: 127.01, mapY: 37.51 },
        ]);
    });

    it('기본 코스에서 지역 칩을 바꾸면 그 지역 코드로 다시 불러온다', async () => {
        render(<RouteScreen screenId="ROUTE_PLANNER" refId={null} />);
        await waitFor(() => expect(screen.getByTestId('route-map')).toBeInTheDocument());
        expect(screen.getByRole('group', { name: '지역' })).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: '부산' }));
        await waitFor(() => expect(fetchRestaurants).toHaveBeenLastCalledWith({ areaCode: '6', numOfRows: 40, pageNo: 1 }));
        expect(mockedFetch).not.toHaveBeenCalled();
    });

    it('모드는 기본/AI/저장한 장소 세 개이고 길 찾기·공유는 하단 액션 바에 있다(약속 시간은 우선 숨김)', async () => {
        render(<RouteScreen screenId="ROUTE_PLANNER" refId={null} />);
        await waitFor(() => expect(screen.getByTestId('route-map')).toBeInTheDocument());
        const modes = screen.getByRole('group', { name: '코스 방식' });
        expect(modes.querySelectorAll('button')).toHaveLength(3);
        expect(within(modes).getByRole('button', { name: /저장한 장소/ })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /길 찾기/ })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: '공유' })).toBeInTheDocument();
        expect(screen.queryByRole('link', { name: /약속 시간/ })).toBeNull();
        const timeLink = document.querySelector('a.route-actions__link[href="/view/SET_TIME_PAGE"]');
        expect(timeLink).toHaveAttribute('hidden');
        expect(timeLink).toHaveClass('kride-entry-hidden');
        fireEvent.click(screen.getByRole('button', { name: /길 찾기/ }));
        expect(screen.getByRole('button', { name: '코스로 돌아가기' })).toBeInTheDocument();
    });

    it('연속한 방문지 사이에 구간 이동 한 줄을 보여준다', async () => {
        render(<RouteScreen screenId="ROUTE_PLANNER" refId={null} />);
        await waitFor(() => expect(screen.getByText('가나돈까스')).toBeInTheDocument());
        const legs = screen.getAllByText(/다음까지 .*km · (도보|이동) 약 \d+분/);
        expect(legs).toHaveLength(1); // 방문지 2곳 → 구간 1개
        expect(legLabel(0.8)).toBe('다음까지 0.8km · 도보 약 12분');
        expect(legLabel(4.26)).toBe('다음까지 4.3km · 이동 약 64분');
    });
});

test('AI view never enables optional fallback or sends on view or preference changes', async () => {
    mockedFetch.mockClear();
    render(<RouteScreen screenId="ROUTE_PLANNER" refId={null} />);
    fireEvent.click(screen.getByText('AI 코스'));
        fireEvent.change(screen.getByLabelText('방문 날짜'),{target:{value:'2026-10-26'}});
    expect(screen.getByRole('checkbox')).not.toBeChecked();
    expect(screen.getByRole('button', {name: '코스 만들기'})).toBeEnabled();
    fireEvent.click(screen.getByRole('button', {name: '부산'}));
    expect(mockedFetch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('checkbox'));
    expect(mockedFetch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', {name: '서울'}));
    fireEvent.change(screen.getByRole('combobox', {name: '안내 언어'}), {target: {value: 'en'}});
    fireEvent.click(screen.getByRole('button', {name: '코스 만들기'}));
    await waitFor(() => expect(mockedFetch).toHaveBeenCalledTimes(1));
    expect(JSON.parse((mockedFetch.mock.calls[0] as unknown as [string, RequestInit])[1].body as string)).toMatchObject({regions: ['서울'], duration: '당일치기', responseLocale: 'en', acknowledgeUnverifiedConditions: true, budget: {min: 0, max: 2000000}});
});

test('empty AI result can be retried with identical conditions', async () => {
    mockedFetch.mockClear();
    mockedFetch.mockResolvedValueOnce({ok: true, status: 200, json: async () => ({itinerary: []})} as never);
    render(<RouteScreen screenId="ROUTE_PLANNER" refId={null} />);
    fireEvent.click(screen.getByText('AI 코스'));
        fireEvent.change(screen.getByLabelText('방문 날짜'),{target:{value:'2026-10-26'}});
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', {name: '코스 만들기'}));
    await screen.findByText('조건에 맞는 코스를 찾지 못했어요. 여행 목적을 바꿔 다시 시도해 주세요.');
    fireEvent.click(screen.getByRole('button', {name: '코스 만들기'}));
    await waitFor(() => expect(mockedFetch).toHaveBeenCalledTimes(2));
});

test('Busan directions preserve the region, the selected stop, and the course on return', async () => {
    mockedFetch.mockClear();
    (fetchRestaurants as jest.Mock).mockImplementation(({areaCode}: {areaCode: string}) => Promise.resolve([
        areaCode === '6'
            ? {contentId: 'busan-1', title: '부산 카페', addr: '부산 중구', mapX: 129.04, mapY: 35.11}
            : {contentId: 'seoul-1', title: '서울 카페', mapX: 127, mapY: 37.5},
    ]));
    render(<RouteScreen screenId="ROUTE_PLANNER" refId={null} />);
    await screen.findByText('서울 카페');
    fireEvent.click(screen.getByRole('button', {name: '부산'}));
    await screen.findByText('부산 카페');
    fireEvent.click(screen.getByRole('button', {name: '부산 카페 길찾기'}));
    expect(screen.getByRole('heading', {name: '부산 길찾기'})).toBeInTheDocument();
    expect(screen.getByLabelText('도착 장소·주소')).toHaveValue('부산 카페');
    expect(screen.queryByText('서울 도로 길 찾기')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', {name: '코스로 돌아가기'}));
    expect(screen.getByRole('button', {name: '부산'})).toHaveAttribute('aria-pressed', 'true');
    expect(mockedFetch).not.toHaveBeenCalled();
});

test.each([['부산', '당일치기'], ['제주', '1박2일'], ['충북', '당일치기'], ['경남', '1박2일'], ['세종', '당일치기']])('%s · %s 는 동의 체크 후에만 AI 코스를 요청한다', async (region, duration) => {
    mockedFetch.mockClear();
    render(<RouteScreen screenId="ROUTE_PLANNER" refId={null} />);
    fireEvent.click(screen.getByText('AI 코스'));
    fireEvent.change(screen.getByLabelText('방문 날짜'),{target:{value:'2026-10-26'}});
    fireEvent.click(screen.getByRole('button', {name: region}));
    fireEvent.click(screen.getByRole('button', {name: duration}));
    expect(screen.getByRole('checkbox')).not.toBeChecked();
    expect(screen.getByText('필수')).toBeInTheDocument();
    const submit = screen.getByRole('button', {name: '코스 만들기'});
    expect(submit).toBeDisabled();
    fireEvent.click(submit);
    expect((mockedFetch.mock.calls as any[]).some((c) => String(c[0]).includes('itinerary'))).toBe(false);
    fireEvent.click(screen.getByRole('checkbox'));
    expect(submit).toBeEnabled();
    fireEvent.click(submit);
    await waitFor(() => expect((mockedFetch.mock.calls as any[]).some((c) => String(c[0]).includes('itinerary'))).toBe(true));
    const body = JSON.parse((mockedFetch.mock.calls as any[]).find((c) => String(c[0]).includes('itinerary'))[1].body);
    expect(body.regions).toEqual([region]);
    expect(body.duration).toBe(duration);
    expect(body.acknowledgeUnverifiedConditions).toBe(true);
});

test('서울 · 1박2일 은 동의 없이도 요청할 수 있고 동의는 자동으로 켜지지 않는다', async () => {
    mockedFetch.mockClear();
    render(<RouteScreen screenId="ROUTE_PLANNER" refId={null} />);
    fireEvent.click(screen.getByText('AI 코스'));
    fireEvent.change(screen.getByLabelText('방문 날짜'),{target:{value:'2026-10-26'}});
    fireEvent.click(screen.getByRole('button', {name: '1박2일'}));
    expect(screen.getByText('선택 사항')).toBeInTheDocument();
    const submit = screen.getByRole('button', {name: '코스 만들기'});
    expect(submit).toBeEnabled();
    fireEvent.click(submit);
    await waitFor(() => expect((mockedFetch.mock.calls as any[]).some((c) => String(c[0]).includes('itinerary'))).toBe(true));
    const body = JSON.parse((mockedFetch.mock.calls as any[]).find((c) => String(c[0]).includes('itinerary'))[1].body);
    expect(body.regions).toEqual(['서울']);
    expect(body.acknowledgeUnverifiedConditions).toBe(false);
});

test('17개 시·도 지역 버튼이 모두 있다', () => {
    render(<RouteScreen screenId="ROUTE_PLANNER" refId={null} />);
    const group = screen.getByRole('group', {name: '지역'});
    for (const r of ['서울', '부산', '제주', '경기', '인천', '강원', '대구', '대전', '광주', '울산', '세종', '충북', '충남', '전북', '전남', '경북', '경남']) {
        expect(within(group).getByRole('button', {name: r})).toBeInTheDocument();
    }
});


describe('RouteScreen login entry and draft', () => {
 test('anonymous users can open login without a date or generation request', async () => {
  mockAuth={user:null,isLoggedIn:false};render(<RouteScreen screenId="ROUTE_PLANNER" refId={null}/>);fireEvent.click(screen.getByText('AI 코스'));
  const login=screen.getByRole('button',{name:'로그인하고 코스 만들기'});expect(login).toBeEnabled();fireEvent.click(login);
  expect(mockPush).toHaveBeenCalledWith('/view/LOGIN_PAGE?returnTo=%2Fview%2FROUTE_PLANNER');expect(sessionStorage.getItem('kride.route-draft.v1')).toBeTruthy();expect(mockedFetch).not.toHaveBeenCalled();await act(async () => { await Promise.resolve(); });
 });
 test('login return restores choices without automatically generating', async () => {
  sessionStorage.setItem('kride.route-draft.v1',JSON.stringify({at:Date.now(),draft:{region:'서울',purpose:'맛집투어',duration:'당일치기',budgetMin:12000,budgetMax:45000,visitDate:'2026-11-04',acknowledged:false,responseLocale:'en'}}));
  render(<RouteScreen screenId="ROUTE_PLANNER" refId={null}/>);expect(screen.getByLabelText('방문 날짜')).toHaveValue('2026-11-04');expect(screen.getByLabelText('최소 방문비(원)')).toHaveValue(12000);expect(screen.getByLabelText('안내 언어')).toHaveValue('en');expect(screen.getByRole('checkbox')).not.toBeChecked();expect(mockedFetch).not.toHaveBeenCalled();await act(async () => { await Promise.resolve(); });
 });
});

// 추천 → 여행 → 결과: AI 코스도 여행으로 시작할 수 있어야 다녀옴·건너뜀 기록이 남는다.
describe('AI 코스로 여행 시작하기', () => {
    const spot = (n: number, slot: string) => ({ poiId: `poi:${n}`, name: `장소 ${n}`, address: '서울 종로구', visitTime: slot === 'morning' ? '09:00–09:30' : '13:00–13:30' });
    const marker = (n: number, slot: string) => ({ id: `poi:${n}`, name: `장소 ${n}`, address: '서울 종로구', lat: 37.5 + n / 100, lng: 127, day: 1, slot, index: n - 1 });

    const makeCourse = async (body: unknown) => {
        mockedFetch.mockResolvedValueOnce({ ok: true, status: 200, json: async () => body } as never);
        render(<RouteScreen screenId="ROUTE_PLANNER" refId={null} />);
        fireEvent.click(screen.getByText('AI 코스'));
        fireEvent.change(screen.getByLabelText('방문 날짜'), { target: { value: '2026-10-26' } });
        fireEvent.click(screen.getByRole('checkbox'));
        fireEvent.click(screen.getByRole('button', { name: '코스 만들기' }));
    };

    it('추천받은 장소 번호와 시각을 그대로 여행 기록으로 남기고 여행 중 모드로 간다', async () => {
        await makeCourse({
            itinerary: [{ day: 1, morning: { places: [spot(1, 'morning')] }, afternoon: { places: [spot(2, 'afternoon')] }, evening: { places: [] } }],
            mapData: { markers: [marker(1, 'morning'), marker(2, 'afternoon')] },
        });
        const button = await screen.findByRole('button', { name: '이 코스로 여행 시작하기' });
        await waitFor(() => expect(button).toBeEnabled());
        fireEvent.click(button);
        expect(mockPush).toHaveBeenCalledWith('/view/TRIP_LIVE');
        const trip = getActiveTrip();
        expect(trip).toMatchObject({ source: 'route', travelDate: '2026-10-26', title: '2026-10-26 서울 AI 코스' });
        expect(trip?.stops.map(({ id, plannedTime, status }) => ({ id, plannedTime, status }))).toEqual([
            { id: 'poi:1', plannedTime: '09:00', status: 'PLANNED' },
            { id: 'poi:2', plannedTime: '13:00', status: 'PLANNED' },
        ]);
    });

    it('코스가 나오기 전에는 시작 버튼이 없다', () => {
        render(<RouteScreen screenId="ROUTE_PLANNER" refId={null} />);
        fireEvent.click(screen.getByText('AI 코스'));
        expect(screen.queryByRole('button', { name: '이 코스로 여행 시작하기' })).not.toBeInTheDocument();
    });
});
