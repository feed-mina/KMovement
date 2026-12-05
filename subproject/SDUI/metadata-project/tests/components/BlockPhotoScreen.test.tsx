import React from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';
import BlockPhotoScreen from '@/components/plugins/travel/BlockPhotoScreen';
import BlockBookScreen from '@/components/plugins/travel/BlockBookScreen';
import { AuthContext } from '@/context/AuthContext';
import { keepPhotoBlock, listPhotoBlocks } from '@/lib/blocks/photoBlock';
import { SAMPLE_GATE } from '@/lib/blocks/sampleBlocks';
import { resetAccountSyncForTest } from '@/lib/travel/accountSync';

const mockPush = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('@/lib/blocks/photoBlock', () => {
    const real = jest.requireActual('@/lib/blocks/photoBlock');
    return { ...real, shrinkPhoto: jest.fn(async () => 'small-photo') };
});

const mockedFetch = jest.fn();
global.fetch = mockedFetch as unknown as typeof fetch;
const answer = (status: number, body: unknown) => Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) });
const BLOCK = { id: 'photo', name: '작은 집', size: [2, 2, 1], palette: ['#aa3322'], voxels: [[0, 0, 0, 0], [1, 0, 0, 0], [0, 1, 0, 0]] };
const realGetContext = HTMLCanvasElement.prototype.getContext;

beforeEach(() => {
    localStorage.clear(); sessionStorage.clear(); mockedFetch.mockReset(); mockPush.mockClear(); resetAccountSyncForTest();
    HTMLCanvasElement.prototype.getContext = jest.fn(() => null) as unknown as typeof realGetContext;
});
afterAll(() => { HTMLCanvasElement.prototype.getContext = realGetContext; });

function show(loggedIn = true) {
    const auth = { isLoggedIn: loggedIn, isLoading: false, user: loggedIn ? { userSqno: 7 } : null };
    return render(<AuthContext.Provider value={auth as never}><BlockPhotoScreen screenId="BLOCK_PHOTO" refId={null} /></AuthContext.Provider>);
}
/** 남은 횟수 답 다음에 블록 만들기 답을 차례로 준다. */
function server(quota: [number, unknown], make?: [number, unknown]) {
    mockedFetch.mockImplementation((_url: string, init?: RequestInit) => (init?.method === 'POST' && make ? answer(...make) : answer(...quota)));
}
const pick = (type = 'image/jpeg') => fireEvent.change(screen.getByLabelText(/사진 고르기/), { target: { files: [new File(['x'.repeat(50)], 'a.jpg', { type })] } });

describe('사진으로 블록 만들기', () => {
    it('로그인 전에는 안내와 로그인 길만 보이고 서버를 부르지 않는다', async () => {
        show(false);
        expect(await screen.findByRole('heading', { name: '사진으로 블록 만들기' })).toBeInTheDocument();
        expect(screen.getByRole('link', { name: '로그인' })).toHaveAttribute('href', '/view/LOGIN_PAGE?returnTo=%2Fview%2FBLOCK_PHOTO');
        expect(screen.queryByLabelText(/사진 고르기/)).not.toBeInTheDocument();
        expect(mockedFetch).not.toHaveBeenCalled();
        expect(screen.getByText(/사람이 주인공인 사진/)).toBeInTheDocument();
        expect(screen.getByText(/저장하지 않아요/)).toBeInTheDocument();
    });

    it('사진을 고르고 만들면 블록이 쌓이며 열리고, 남은 횟수가 줄고, 이 기기에 보관된다', async () => {
        server([200, { remainingToday: 3, dailyLimit: 3 }], [200, { block: BLOCK, remainingToday: 2, dailyLimit: 3 }]);
        show();
        expect(await screen.findByText('오늘 3번 남았어요')).toBeInTheDocument();
        const go = screen.getByRole('button', { name: '블록 만들기' });
        expect(go).toBeDisabled();
        pick();
        expect(go).toBeEnabled();

        fireEvent.click(go);

        const detail = await screen.findByRole('region', { name: '작은 집 블록' });
        expect(within(detail).getByText('작은 집 블록을 만들었어요!')).toBeInTheDocument();
        expect(detail.querySelector('.block-viewer__fallback--assemble')).not.toBeNull();
        expect(screen.getByText('오늘 2번 남았어요')).toBeInTheDocument();
        expect(listPhotoBlocks().map((b) => b.model.name)).toEqual(['작은 집']);
        const sent = mockedFetch.mock.calls.find(([, init]) => init?.method === 'POST');
        expect(JSON.parse(sent[1].body)).toEqual({ image: 'small-photo' });
        expect(screen.getByText('1개')).toBeInTheDocument();
    });

    it('사진이 아닌 파일은 고를 수 없다', async () => {
        server([200, { remainingToday: 3, dailyLimit: 3 }]);
        show();
        await screen.findByText('오늘 3번 남았어요');
        pick('image/gif');
        expect(screen.getByRole('alert')).toHaveTextContent('JPEG · PNG · WEBP 사진만 쓸 수 있어요.');
        expect(screen.getByRole('button', { name: '블록 만들기' })).toBeDisabled();
    });

    it('사람 사진처럼 거절된 요청은 이유를 보여 주고 아무것도 보관하지 않는다', async () => {
        server([200, { remainingToday: 3, dailyLimit: 3 }], [422, { detail: { code: 'refused_person', message: '사람이 주인공인 사진은 블록으로 만들지 않아요.' } }]);
        show();
        await screen.findByText('오늘 3번 남았어요');
        pick();
        fireEvent.click(screen.getByRole('button', { name: '블록 만들기' }));
        expect(await screen.findByRole('alert')).toHaveTextContent('사람이 주인공인 사진은 블록으로 만들지 않아요.');
        expect(listPhotoBlocks()).toEqual([]);
        expect(screen.getByText('오늘 3번 남았어요')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: '블록 만들기' })).toBeEnabled();
    });

    it('오늘 횟수를 다 쓰면 단추가 잠긴다', async () => {
        server([200, { remainingToday: 1, dailyLimit: 3 }], [429, { detail: { code: 'daily_limit', message: '오늘 만들 수 있는 횟수(3번)를 모두 썼어요. 내일 다시 만들 수 있어요.' } }]);
        show();
        await screen.findByText('오늘 1번 남았어요');
        pick();
        fireEvent.click(screen.getByRole('button', { name: '블록 만들기' }));
        expect(await screen.findByRole('alert')).toHaveTextContent('모두 썼어요');
        expect(screen.getByText('오늘 0번 남았어요')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: '블록 만들기' })).toBeDisabled();
    });

    it('기능이 닫혀 있거나 시험 계정이 아니면 이유만 보여 준다', async () => {
        server([503, { detail: { code: 'not_ready', message: '사진 블록 기능을 준비 중이에요.' } }]);
        const first = show();
        expect(await screen.findByText('사진 블록 기능을 준비 중이에요.')).toBeInTheDocument();
        expect(screen.queryByLabelText(/사진 고르기/)).not.toBeInTheDocument();
        first.unmount();
        server([403, { detail: '현재 테스트 계정에만 공개된 기능입니다.' }]);
        show();
        expect(await screen.findByText('지금은 허용된 시험 계정만 쓸 수 있는 기능이에요.')).toBeInTheDocument();
    });

    it('보관한 블록을 열어 보고 지울 수 있다', async () => {
        keepPhotoBlock(SAMPLE_GATE, Date.UTC(2026, 11, 5, 3));
        server([200, { remainingToday: 3, dailyLimit: 3 }]);
        show();
        const slot = await screen.findByRole('button', { name: /전통 대문/ });
        expect(slot).toHaveTextContent('2026년 12월 5일');
        fireEvent.click(slot);
        const detail = screen.getByRole('region', { name: '전통 대문 블록' });
        expect(within(detail).queryByText(/블록을 만들었어요!/)).not.toBeInTheDocument();
        fireEvent.click(within(detail).getByRole('button', { name: '이 블록 지우기' }));
        expect(screen.queryByRole('region', { name: '전통 대문 블록' })).not.toBeInTheDocument();
        expect(listPhotoBlocks()).toEqual([]);
        expect(screen.getByText('아직 만든 블록이 없어요.')).toBeInTheDocument();
    });
});

describe('도감 화면', () => {
    it('사진으로 블록 만들기로 가는 길이 있다', async () => {
        render(<BlockBookScreen screenId="BLOCK_BOOK" refId={null} />);
        fireEvent.click(await screen.findByRole('button', { name: '사진으로 블록 만들기' }));
        expect(mockPush).toHaveBeenCalledWith('/view/BLOCK_PHOTO');
    });
});
