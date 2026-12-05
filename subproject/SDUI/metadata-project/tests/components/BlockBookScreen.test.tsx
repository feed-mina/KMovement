import React from 'react';
import { render, screen, fireEvent, within, act } from '@testing-library/react';
import BlockBookScreen from '@/components/plugins/travel/BlockBookScreen';
import TripLogScreen from '@/components/plugins/travel/TripLogScreen';
import { BLOCK_SETS } from '@/lib/blocks/blockCatalog';
import { listCollected, replaceCollected } from '@/lib/blocks/blockBook';
import { createTrip, updateStop } from '@/lib/travel/trips';
import { resetAccountSyncForTest } from '@/lib/travel/accountSync';

const mockPush = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ push: mockPush }) }));

const [FIRST, SECOND] = BLOCK_SETS[0].places;
const realGetContext = HTMLCanvasElement.prototype.getContext;

beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    mockPush.mockClear();
    resetAccountSyncForTest();
    // 이 화면 테스트에서는 3D 대신 앞모습 그림이 나오게 한다.
    HTMLCanvasElement.prototype.getContext = jest.fn(() => null) as unknown as typeof realGetContext;
});
afterAll(() => { HTMLCanvasElement.prototype.getContext = realGetContext; });

function visit(place: typeof FIRST) {
    const trip = createTrip({ title: '서울', travelDate: '2026-12-05', source: 'saved', places: [{ id: place.placeKey, title: place.title, lat: place.lat, lng: place.lng, savedAt: 0 }] });
    updateStop(trip, place.placeKey, { status: 'VISITED' });
}

const show = () => render(<BlockBookScreen screenId="BLOCK_BOOK" refId={null} />);

describe('내 성지 도감', () => {
    it('처음에는 9칸이 모두 잠겨 있고 채움률이 0이다', async () => {
        show();
        expect(await screen.findByRole('heading', { name: '내 성지 도감' })).toBeInTheDocument();
        expect(screen.getByText('9곳 중 0곳')).toBeInTheDocument();
        expect(screen.getByRole('progressbar', { name: '방탄소년단 · 서울 채움률' })).toHaveAttribute('aria-valuenow', '0');
        expect(screen.getAllByText('아직 못 받았어요')).toHaveLength(9);
        expect(screen.queryByRole('button', { name: /북악팔각정/ })).not.toBeInTheDocument();
        expect(screen.getByText(/이 기기에만 저장돼요/)).toBeInTheDocument();
    });

    it('방문 표시한 성지는 받을 수 있고, 받으면 칸이 채워지며 블록이 열린다', async () => {
        visit(FIRST);
        show();
        const slot = await screen.findByRole('button', { name: /북악팔각정/ });
        expect(slot).toHaveTextContent('방문했어요 · 블록 받기');

        fireEvent.click(slot);

        expect(screen.getByText('9곳 중 1곳')).toBeInTheDocument();
        expect(screen.getByRole('progressbar', { name: '방탄소년단 · 서울 채움률' })).toHaveAttribute('aria-valuenow', '11');
        expect(listCollected().map((b) => b.placeKey)).toEqual([FIRST.placeKey]);
        const detail = screen.getByRole('region', { name: '북악팔각정 블록' });
        expect(within(detail).getByText('팔각정')).toBeInTheDocument();
        expect(within(detail).getByText('서울특별시 종로구 북악산로 267')).toBeInTheDocument();
        expect(await within(detail).findByText('이 기기에서는 3D로 볼 수 없어 앞모습만 보여 드려요')).toBeInTheDocument();
        expect(screen.getAllByText('아직 못 받았어요')).toHaveLength(8);
    });

    it('받은 칸을 누르면 블록을 열고, 다시 누르거나 닫기를 누르면 닫는다', async () => {
        replaceCollected([{ placeKey: SECOND.placeKey, blockId: 'gate', title: '조계사', collectedAt: Date.UTC(2026, 11, 5, 3) }]);
        show();
        const slot = await screen.findByRole('button', { name: /조계사/ });
        expect(slot).toHaveTextContent('2026년 12월 5일에 받음');
        expect(slot).toHaveAttribute('aria-expanded', 'false');

        fireEvent.click(slot);
        expect(slot).toHaveAttribute('aria-expanded', 'true');
        expect(screen.getByRole('region', { name: '조계사 블록' })).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: '닫기' }));
        expect(screen.queryByRole('region', { name: '조계사 블록' })).not.toBeInTheDocument();
    });

    it('다른 기기에서 받은 블록이 뒤늦게 도착하면 화면이 따라온다', async () => {
        show();
        await screen.findByText('9곳 중 0곳');
        act(() => { replaceCollected([{ placeKey: FIRST.placeKey, blockId: 'pavilion', title: '북악팔각정', collectedAt: 1_800_000_000_000 }]); });
        expect(await screen.findByText('9곳 중 1곳')).toBeInTheDocument();
    });

    it('탐색과 내 여행으로 가는 길이 있다', async () => {
        show();
        fireEvent.click(await screen.findByRole('button', { name: '탐색에서 성지 찾기' }));
        expect(mockPush).toHaveBeenCalledWith('/view/TOUR_EXPLORE');
        fireEvent.click(screen.getByRole('button', { name: '내 여행 보기' }));
        expect(mockPush).toHaveBeenCalledWith('/view/TRIP_LOG');
    });
});

describe('내 여행 화면', () => {
    it('도감으로 가는 길이 있다', async () => {
        render(<TripLogScreen screenId="TRIP_LOG" refId={null} />);
        expect(await screen.findByRole('link', { name: '내 성지 도감' })).toHaveAttribute('href', '/view/BLOCK_BOOK');
    });
});
