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
const BAR = { name: '방탄소년단 · 서울 채움률' };

const realGeo = Object.getOwnPropertyDescriptor(navigator, 'geolocation');
type Answer = { at: { lat: number; lng: number }; accuracy?: number } | { error: number };
/** 기기의 위치 답을 정한다. 뒤에 answer.current 를 바꾸면 다음 확인부터 그 답이 나온다. */
function gps(first: Answer) {
    const answer = { current: first };
    Object.defineProperty(navigator, 'geolocation', {
        configurable: true,
        value: {
            getCurrentPosition: (done: (p: unknown) => void, fail: (e: unknown) => void) => {
                const a = answer.current;
                if ('error' in a) fail({ code: a.error });
                else done({ coords: { latitude: a.at.lat, longitude: a.at.lng, accuracy: a.accuracy ?? 8 } });
            },
        },
    });
    return answer;
}
/** 장소에서 북쪽으로 meters 떨어진 곳 */
const near = (place: typeof FIRST, meters: number) => ({ lat: place.lat + meters / 111_195, lng: place.lng });
afterEach(() => { if (realGeo) Object.defineProperty(navigator, 'geolocation', realGeo); else delete (navigator as unknown as Record<string, unknown>).geolocation; });

async function checkLocation(name = '내 위치 확인') {
    fireEvent.click(await screen.findByRole('button', { name }));
    await screen.findByRole('button', { name: '위치 다시 확인' });
}

describe('내 성지 도감', () => {
    it('처음에는 9칸이 모두 잠겨 있고 채움률이 0이며 위치 확인을 안내한다', async () => {
        visit(FIRST);
        show();
        expect(await screen.findByRole('heading', { name: '내 성지 도감' })).toBeInTheDocument();
        expect(screen.getByText('9곳 중 0곳')).toBeInTheDocument();
        expect(screen.getByRole('progressbar', BAR)).toHaveAttribute('aria-valuenow', '0');
        expect(screen.getAllByText('아직 못 받았어요')).toHaveLength(9);
        expect(screen.queryByRole('button', { name: /북악팔각정/ })).not.toBeInTheDocument();
        expect(screen.getByText(/이 기기에만 저장돼요/)).toBeInTheDocument();
        expect(screen.getByText(/성지 150m 안에 있으면 블록을 받을 수 있어요/)).toBeInTheDocument();
    });

    it('성지 150m 안에서 위치를 확인하면 받을 수 있고, 받으면 칸이 채워지며 블록이 쌓여 열린다', async () => {
        gps({ at: near(FIRST, 60) });
        show();
        await checkLocation();
        expect(screen.getByText('북악팔각정에 도착했어요. 블록을 받아 보세요.')).toBeInTheDocument();
        const slot = screen.getByRole('button', { name: /북악팔각정/ });
        expect(slot).toHaveTextContent('여기 있어요 · 블록 받기');
        expect(slot).not.toHaveTextContent('위치 확인 안 됨');

        fireEvent.click(slot);

        expect(screen.getByText('9곳 중 1곳')).toBeInTheDocument();
        expect(screen.getByRole('progressbar', BAR)).toHaveAttribute('aria-valuenow', '11');
        expect(listCollected().map((b) => [b.placeKey, b.proof])).toEqual([[FIRST.placeKey, 'location']]);
        const detail = screen.getByRole('region', { name: '북악팔각정 블록' });
        expect(within(detail).getByText('팔각정 블록을 받았어요!')).toBeInTheDocument();
        expect(detail.querySelector('.block-viewer__fallback--assemble')).not.toBeNull();
        expect(within(detail).getByText('위치 확인됨 (성지 150m 안)')).toBeInTheDocument();
        expect(within(detail).getByText('서울특별시 종로구 북악산로 267')).toBeInTheDocument();
        expect(await within(detail).findByText('이 기기에서는 3D로 볼 수 없어 앞모습만 보여 드려요')).toBeInTheDocument();

        // 닫았다 다시 열면 축하 연출은 되풀이하지 않는다.
        fireEvent.click(screen.getByRole('button', { name: '닫기' }));
        fireEvent.click(screen.getByRole('button', { name: /북악팔각정/ }));
        expect(screen.queryByText('팔각정 블록을 받았어요!')).not.toBeInTheDocument();
        expect(screen.getByRole('region', { name: '북악팔각정 블록' }).querySelector('.block-viewer__fallback--assemble')).toBeNull();
    });

    it('성지에서 멀면 방문 체크가 있어도 잠기고 거리를 보여 주며, 가까이 가서 다시 확인하면 열린다', async () => {
        visit(FIRST);
        const answer = gps({ at: near(FIRST, 480) });
        show();
        await checkLocation();
        expect(screen.queryByRole('button', { name: /북악팔각정/ })).not.toBeInTheDocument();
        expect(screen.getByText('약 480m 떨어져 있어요')).toBeInTheDocument();
        expect(screen.getByText('위치를 확인했어요. 가장 가까운 성지는 북악팔각정 · 약 480m')).toBeInTheDocument();

        answer.current = { at: near(FIRST, 149) };
        fireEvent.click(screen.getByRole('button', { name: '위치 다시 확인' }));
        expect(await screen.findByRole('button', { name: /북악팔각정/ })).toHaveTextContent('여기 있어요 · 블록 받기');
    });

    it('위치를 허락하지 않으면 방문 체크한 성지만 받을 수 있고 위치 확인 안 됨으로 표시된다', async () => {
        visit(FIRST);
        gps({ error: 1 });
        show();
        await checkLocation();
        expect(screen.getByText(/위치를 쓸 수 없어요\(허락되지 않음\).*위치 확인 안 됨/)).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /조계사/ })).not.toBeInTheDocument();
        const slot = screen.getByRole('button', { name: /북악팔각정/ });
        expect(slot).toHaveTextContent('방문 체크 · 블록 받기');
        expect(slot).toHaveTextContent('위치 확인 안 됨');

        fireEvent.click(slot);

        expect(listCollected().map((b) => [b.placeKey, b.proof])).toEqual([[FIRST.placeKey, 'visit']]);
        expect(screen.getByRole('button', { name: /북악팔각정/ })).toHaveTextContent('위치 확인 안 됨');
        expect(within(screen.getByRole('region', { name: '북악팔각정 블록' })).getByText('위치 확인 안 됨 (방문 체크로 받음)')).toBeInTheDocument();
    });

    it('위치가 부정확하면(오차가 큼) 오차를 알리고 방문 체크로 대신 받게 한다', async () => {
        visit(FIRST);
        gps({ at: near(FIRST, 0), accuracy: 1800 });
        show();
        await checkLocation();
        expect(screen.getByText(/위치가 정확하지 않아요\(오차 약 1800m\)/)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /북악팔각정/ })).toHaveTextContent('방문 체크 · 블록 받기');
    });

    it('받은 칸을 누르면 블록을 열고, 다시 누르거나 닫기를 누르면 닫는다', async () => {
        replaceCollected([{ placeKey: SECOND.placeKey, blockId: 'gate', title: '조계사', collectedAt: Date.UTC(2026, 11, 5, 3), proof: 'location' }]);
        show();
        const slot = await screen.findByRole('button', { name: /조계사/ });
        expect(slot).toHaveTextContent('2026년 12월 5일에 받음');
        expect(slot).not.toHaveTextContent('위치 확인 안 됨');
        expect(slot).toHaveAttribute('aria-expanded', 'false');

        fireEvent.click(slot);
        expect(slot).toHaveAttribute('aria-expanded', 'true');
        expect(screen.getByRole('region', { name: '조계사 블록' })).toBeInTheDocument();
        expect(screen.queryByText(/블록을 받았어요!/)).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: '닫기' }));
        expect(screen.queryByRole('region', { name: '조계사 블록' })).not.toBeInTheDocument();
    });

    it('다른 기기에서 받은 블록이 뒤늦게 도착하면 화면이 따라온다', async () => {
        show();
        await screen.findByText('9곳 중 0곳');
        act(() => { replaceCollected([{ placeKey: FIRST.placeKey, blockId: 'pavilion', title: '북악팔각정', collectedAt: 1_800_000_000_000, proof: 'visit' }]); });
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
