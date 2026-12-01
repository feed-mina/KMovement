import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import SavedCourseView from '@/components/plugins/travel/SavedCourseView';
import TripLiveScreen from '@/components/plugins/travel/TripLiveScreen';
import TripLogScreen from '@/components/plugins/travel/TripLogScreen';
import BenefitsScreen from '@/components/plugins/travel/BenefitsScreen';
import AdSlot from '@/components/ads/AdSlot';
import { createTrip } from '@/lib/travel/trips';
import { rememberSavedPlace, writeSavedIds } from '@/lib/travel/savedPlaces';
import { fetchRestaurants } from '@/services/tourApi';

jest.mock('@/services/tourApi', () => ({
    __esModule: true,
    fetchRestaurants: jest.fn(() => Promise.resolve([
        { contentId: 'r1', title: '가까운 국밥', mapX: 127.0005, mapY: 37.5005 },
        { contentId: 'r2', title: '먼 식당', mapX: 127.2, mapY: 37.7 },
    ])),
    fetchHolyPois: jest.fn(() => Promise.resolve([])),
    fetchTourPois: jest.fn(() => Promise.resolve([])),
}));

const mockPush = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ push: mockPush }) }));

const mockedFetch = jest.fn();
global.fetch = mockedFetch as unknown as typeof fetch;

beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    mockPush.mockClear();
    mockedFetch.mockReset();
});

const monday = (iv: number[][]) => Object.fromEntries(Array.from({ length: 7 }, (_, d) => [String(d), iv]));

describe('저장한 장소 코스 화면', () => {
    it('저장 장소가 없으면 탐색으로 안내한다', async () => {
        render(<SavedCourseView />);
        expect(await screen.findByText('아직 코스로 보낼 저장 장소가 없어요')).toBeInTheDocument();
    });

    it('운영시간을 받아 순서·영업 표시를 보여 주고, 여행 시작하기로 여행 중 모드에 간다', async () => {
        writeSavedIds(['a', 'b']);
        rememberSavedPlace({ contentId: 'a', title: '남산 전망대', mapX: 126.988, mapY: 37.551 });
        rememberSavedPlace({ contentId: 'b', title: '광장시장', mapX: 126.999, mapY: 37.570 });
        mockedFetch.mockResolvedValue({ ok: true, json: () => Promise.resolve({ hours: {
            a: { status: 'verified', weekly: monday([[600, 1380]]) },
            b: { status: 'unverified', weekly: monday([]) },
        } }) });
        render(<SavedCourseView />);
        expect(await screen.findByText(/1곳이 이날 휴무/)).toBeInTheDocument();
        expect(mockedFetch).toHaveBeenCalledWith('/api/kride/visit-hours', expect.objectContaining({ method: 'POST' }));
        expect(screen.getByText('1. 남산 전망대')).toBeInTheDocument();
        expect(screen.getByText('검수 완료')).toBeInTheDocument();
        expect(screen.getByText('이날 휴무')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: /근처 숙소 예약/ })).toHaveAttribute('target', '_blank');
        fireEvent.click(screen.getByRole('button', { name: /여행 시작하기/ }));
        expect(mockPush).toHaveBeenCalledWith('/view/TRIP_LIVE');
    });
});

describe('여행 중 모드', () => {
    it('진행 중인 여행이 없으면 코스 만들기로 안내한다', async () => {
        render(<TripLiveScreen screenId="TRIP_LIVE" refId={null} />);
        expect(await screen.findByText('진행 중인 여행이 없어요')).toBeInTheDocument();
    });

    it('다음 장소를 보여 주고, 날씨가 대체값이면 날씨 카드를 숨기며, 웨이팅이면 1km 안 맛집으로 바꾼다', async () => {
        createTrip({ title: '테스트', travelDate: '2026-12-01', source: 'saved', places: [
            { id: 'p1', title: '광장시장 빈대떡', lat: 37.5, lng: 127.0, savedAt: 0 },
            { id: 'p2', title: '남산', lat: 37.55, lng: 126.98, savedAt: 0 },
        ] });
        mockedFetch.mockResolvedValue({ ok: true, json: () => Promise.resolve({ fallback: true, weather_label: 'API 키 없음' }) });
        render(<TripLiveScreen screenId="TRIP_LIVE" refId={null} />);
        expect(await screen.findByRole('heading', { name: '다음: 광장시장 빈대떡' })).toBeInTheDocument();
        await waitFor(() => expect(mockedFetch).toHaveBeenCalledWith(expect.stringContaining('/api/kride/route/weather?lat=37.5&lon=127')));
        expect(screen.queryByText(/API 키 없음/)).not.toBeInTheDocument();
        expect(screen.getByText(/실시간 지하철·버스 지연 정보는 아직 연결 전/)).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: '웨이팅 길어요' }));
        expect(await screen.findByText('가까운 국밥')).toBeInTheDocument();
        expect(screen.queryByText('먼 식당')).not.toBeInTheDocument();
        expect(fetchRestaurants).toHaveBeenCalledWith({ areaCode: '1', numOfRows: 48, pageNo: 1 });
        fireEvent.click(screen.getByRole('button', { name: '여기로 바꾸기' }));
        expect(await screen.findByRole('heading', { name: '다음: 가까운 국밥' })).toBeInTheDocument();
        expect(screen.getByRole('link', { name: /화장실/ }).getAttribute('href')).toContain('google.com/maps/search/');
    });
});

describe('내 여행 기록 · 혜택함 · 광고 칸', () => {
    it('여행 기록을 보여 주고 다시 쓰기로 동선 화면에 넘긴다', async () => {
        createTrip({ title: '서울 성지순례', travelDate: '2026-11-28', source: 'saved', places: [
            { id: 'p1', title: '남산', lat: 37.55, lng: 126.98, savedAt: 0 },
        ] });
        render(<TripLogScreen screenId="TRIP_LOG" refId={null} />);
        expect(await screen.findByText('서울 성지순례')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: '이 코스 다시 쓰기' }));
        expect(mockPush).toHaveBeenCalledWith('/view/ROUTE_PLANNER?from=saved');
        expect(sessionStorage.getItem('kride:saved-course-draft')).toContain('남산');
    });

    it('혜택이 없으면 빈 상태를 보여 준다 (없는 혜택은 띄우지 않는다)', async () => {
        render(<BenefitsScreen screenId="BENEFITS" refId={null} />);
        expect(await screen.findByText('아직 진행 중인 혜택이 없어요')).toBeInTheDocument();
    });

    it('광고 칸에는 안내 글자가 붙는다', async () => {
        render(<AdSlot placement="EXPLORE_LIST" />);
        expect(await screen.findByText('KRIDE 추천')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: /K-POP 성지 권역 코스/ })).toHaveAttribute('href', '/travel/kpop');
    });
});
