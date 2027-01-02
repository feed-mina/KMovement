import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import AdminShowsPage from '@/app/admin/shows/page';
import api from '@/services/axios';
import type { Diff, Overview, ShowForm, ShowItem } from '@/services/adminShowService';

let mockAuth: { user: { role: string } | null; isLoading: boolean };
jest.mock('@/context/AuthContext', () => ({ useAuth: () => mockAuth }));
jest.mock('@/services/axios', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn(), delete: jest.fn() } }));

const get = api.get as jest.Mock, post = api.post as jest.Mock, remove = api.delete as jest.Mock;
const ok = (data: unknown = null) => ({ status: 200, data: { status: 'success', data } });

const form: ShowForm = {
    artistId: 3, title: '2027 KAI CONCERT', titleEn: null, kind: '콘서트', actKo: '카이', actEn: 'KAI', actNote: 'EXO 멤버', region: '서울', venue: '예스24 라이브홀',
    venueAddress: '서울특별시 광진구 구천면로 20', venueLat: 37.5458, venueLng: 127.108, priceMin: 77000, priceMax: 77000, priceText: '전석 77,000원', ageLimit: '만 7세 이상',
    ticketSeller: '예스24', ticketUrl: 'https://ticket.yes24.com/1', ticketUrlGlobal: null, saleOpens: [], sourceKind: 'PUBLIC', officialUrl: 'https://www.kopis.or.kr/show/PF1', checkedOn: '2027-01-02',
    rounds: [{ eventId: null, date: '2027-01-12', time: '20:00' }],
};
const diff = (key: string, label: string, ours: string, kopis: string, more: Partial<Diff> = {}): Diff => ({ key, label, now: ours, kopis, note: null, blank: false, takeable: true, ...more });
const item = (changes: Partial<ShowItem>): ShowItem => ({
    id: 1, kopisId: 'PF1', tab: 'new', status: 'NEW', match: 'SURE', reason: '공연 이름에 KAI, 출연자에 김종인(카이의 본명)', version: '100', title: '2027 KAI CONCERT', startsOn: '2027-01-12', endsOn: '2027-01-12',
    artistName: 'EXO', kopisUrl: 'https://www.kopis.or.kr/show/PF1', linked: false, now: null, kopis: form, diffs: [], notes: [], twins: [], ...changes,
});
const fresh = item({});
const open: ShowForm = { ...form, title: 'NCT WISH 콘서트', actKo: null, priceMin: 154000, priceMax: 154000, priceText: null, ageLimit: null, sourceKind: 'OFFICIAL', officialUrl: 'https://weverse.io/1', rounds: [{ eventId: 51, date: '2027-01-14', time: '19:00' }, { eventId: 52, date: '2027-01-15', time: '19:00' }] };
const changed = item({
    id: 2, tab: 'changed', status: 'CHANGED', version: '200', title: 'NCT WISH 콘서트', linked: true, now: open,
    kopis: { ...form, title: 'NCT WISH 콘서트', priceMin: 165000, priceMax: 165000, priceText: '전석 165,000원', ageLimit: '만 6세 이상', rounds: [{ eventId: null, date: '2027-01-15', time: '19:00' }] },
    diffs: [diff('round:2027-01-14', '1월 14일 회차', '19:00', '없음', { takeable: false, note: 'KOPIS에는 없어요. 지우지 않고 그대로 둡니다.' }), diff('price', '가격', '154,000원', '165,000원')],
});
const overview = (items: ShowItem[], more: Partial<Overview> = {}): Overview => ({
    keyReady: true, running: null, waitingDetails: 0, items, artists: [{ id: 3, name: 'EXO' }, { id: 4, name: '(여자)아이들' }],
    lastRun: { id: 9, status: 'DONE', startedAt: '2027-01-02T21:10:00Z', finishedAt: '2027-01-02T21:10:40Z', listed: 1200, detailed: 30, waiting: 0, message: '대중음악 공연 1,200건을 확인했어요.' }, ...more,
});
const answer = (pages: Record<string, unknown>) => get.mockImplementation(async (url: string) => ok(pages[url]));
const open_ = async (items: ShowItem[], more?: Partial<Overview>) => {
    answer({ '/api/admin/shows': overview(items, more) });
    render(<AdminShowsPage />);
    await screen.findByRole('heading', { name: '공연 확인' });
};
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const sent = (path: string) => post.mock.calls.filter(([url]) => url === `/api/admin/shows/${path}`).map(([, body]) => body);

beforeEach(() => {
    jest.resetAllMocks();
    mockAuth = { user: { role: 'ROLE_ADMIN' }, isLoading: false };
    post.mockResolvedValue(ok());
    remove.mockResolvedValue(ok());
});

describe('공연 확인 화면', () => {
    it('관리자가 아니면 아무것도 묻지 않는다', () => {
        mockAuth = { user: { role: 'ROLE_USER' }, isLoading: false };
        render(<AdminShowsPage />);
        expect(screen.getByRole('heading', { name: '관리자만 볼 수 있는 화면이에요.' })).toBeInTheDocument();
        expect(get).not.toHaveBeenCalled();
    });

    it('새 공연을 승인하면 받은 값 그대로 공개하고, 다시 숨길 수 있다', async () => {
        await open_([fresh, changed]);
        expect(screen.getByText('마지막으로 받은 때 1월 3일 06:10, 성공')).toBeInTheDocument();
        expect(screen.getByRole('tab', { name: '새 공연 1' })).toHaveAttribute('aria-selected', 'true');
        expect(screen.getByRole('tab', { name: '바뀐 공연 1' })).toBeInTheDocument();
        const card = screen.getByRole('article', { name: '2027 KAI CONCERT' });
        ['확실', 'EXO, 카이', '1월 12일 화요일 20:00, 예스24 라이브홀 (서울)', '전석 77,000원, 만 7세 이상, 예매처 예스24', '찾은 이유: 공연 이름에 KAI, 출연자에 김종인(카이의 본명)'].forEach((text) => expect(within(card).getByText(text)).toBeInTheDocument());
        expect(screen.getByText('출처: (재)예술경영지원센터 공연예술통합전산망(www.kopis.or.kr)')).toBeInTheDocument();

        answer({ '/api/admin/shows': overview([changed]) });
        press('승인');
        expect(await screen.findByRole('status')).toHaveTextContent('‘2027 KAI CONCERT’ 공연을 공개했어요.');
        expect(sent('1/publish')).toEqual([{ version: '100', form }]);
        expect(await screen.findByText('확인할 새 공연이 없어요. 매일 아침 6시 10분에 새로 받아 와요.')).toBeInTheDocument();
        press('다시 숨기기');
        await waitFor(() => expect(sent('1/hide')).toHaveLength(1));
    });

    it('바뀐 공연은 고르기 전까지 그대로 두고, 고른 항목만 KOPIS 값으로 바꾼다', async () => {
        await open_([changed]);
        expect(screen.getByRole('tab', { name: '바뀐 공연 1' })).toHaveAttribute('aria-selected', 'true');
        expect(screen.getByText('KOPIS에는 없어요. 지우지 않고 그대로 둡니다.')).toBeInTheDocument();
        const price = screen.getByRole('group', { name: '가격 고르기' });
        expect(within(price).getByRole('button', { name: '그대로 두기' })).toHaveAttribute('aria-pressed', 'true');

        fireEvent.click(within(price).getByRole('button', { name: 'KOPIS 값으로' }));
        press('고른 대로 바꾸기');
        await waitFor(() => expect(sent('2/publish')).toEqual([{ version: '200', form: { ...open, priceMin: 165000, priceMax: 165000, priceText: '전석 165,000원' } }]));

        await waitFor(() => expect(within(price).getByRole('button', { name: '그대로 두기' })).toBeEnabled());
        fireEvent.click(within(price).getByRole('button', { name: '그대로 두기' }));
        fireEvent.click(screen.getAllByRole('button', { name: '그대로 두기' })[1]);
        await waitFor(() => expect(sent('2/keep')).toEqual([{ version: '200' }]));
    });

    it('이미 공개한 공연은 빈칸만 채우면 되는 것끼리 한꺼번에 잇고, 못 이은 것은 까닭을 적는다', async () => {
        const blank = [diff('age', '나이 제한', '확인 중', '만 6세 이상', { blank: true })];
        const link = (id: number, title: string) => item({ id, title, tab: 'changed', now: { ...open, title }, kopis: changed.kopis, diffs: blank });
        await open_([link(21, '하나'), link(22, '둘'), item({ id: 23, title: '값이 다른 공연', tab: 'changed', now: open, kopis: changed.kopis, diffs: [diff('price', '가격', '1원', '2원')] })]);
        post.mockImplementation(async (url: string) => (url.includes('/22/') ? { status: 409, data: { message: '고른 회차가 그 사이에 바뀌었어요.' } } : ok()));
        press('빈칸만 채우면 되는 2건 한꺼번에 잇기');
        expect(await screen.findByRole('alert')).toHaveTextContent('1건을 이었고 1건은 못 이었어요. ‘둘’ 고른 회차가 그 사이에 바뀌었어요.');
        expect(sent('21/publish')).toEqual([{ version: '100', form: { ...open, title: '하나', ageLimit: '만 6세 이상' } }]);
        expect(sent('23/publish')).toHaveLength(0);
    });

    it('고쳐서 승인할 때 KOPIS에 없는 값을 더해 보낸다', async () => {
        await open_([fresh]);
        press('고치고 승인');
        fireEvent.change(screen.getByLabelText('해외 팬용 예매 주소'), { target: { value: 'https://world.nol.com/1' } });
        press('회차 더하기');
        fireEvent.change(screen.getByLabelText('2회 날짜'), { target: { value: '2027-01-13' } });
        press('예매 열리는 때 더하기');
        fireEvent.change(screen.getByLabelText('예매 1 이름'), { target: { value: '일반 예매' } });
        fireEvent.change(screen.getByLabelText('예매 1 날짜'), { target: { value: '2027-01-05' } });
        fireEvent.change(screen.getByLabelText('예매 1 시각'), { target: { value: '20:00' } });
        fireEvent.change(screen.getByLabelText('가장 낮은 가격'), { target: { value: '칠만원' } });
        press('고친 값으로 승인');
        expect(screen.getByRole('alert')).toHaveTextContent('가격은 77000처럼 숫자로 적어 주세요.');
        expect(post).not.toHaveBeenCalled();

        fireEvent.change(screen.getByLabelText('가장 낮은 가격'), { target: { value: '66,000' } });
        press('고친 값으로 승인');
        await waitFor(() => expect(sent('1/publish')).toEqual([{ version: '100', form: {
            ...form, priceMin: 66000, ticketUrlGlobal: 'https://world.nol.com/1', saleOpens: [{ label: '일반 예매', date: '2027-01-05', time: '20:00' }],
            rounds: [{ eventId: null, date: '2027-01-12', time: '20:00' }, { eventId: null, date: '2027-01-13', time: null }],
        } }]));
    });

    it('고치는 사이에 KOPIS 값이 바뀌면 적던 값을 남기고, 다시 보고 누르게 한다', async () => {
        await open_([fresh]);
        press('고치고 승인');
        fireEvent.change(screen.getByLabelText('공연 이름 (영어)'), { target: { value: 'KAI in Seoul' } });
        post.mockResolvedValueOnce({ status: 409, data: { message: '그 사이에 KOPIS 값이 새로 들어왔어요. 다시 보고 눌러 주세요.' } });
        answer({ '/api/admin/shows': overview([{ ...fresh, version: '101' }]) });
        press('고친 값으로 승인');
        expect(await screen.findByRole('alert')).toHaveTextContent('그 사이에 KOPIS 값이 새로 들어왔어요.');
        expect(await screen.findByText(/고치는 사이에 KOPIS 값이 새로 들어왔어요/)).toBeInTheDocument();
        expect(screen.getByLabelText('공연 이름 (영어)')).toHaveValue('KAI in Seoul');
        await waitFor(() => expect(screen.getByRole('button', { name: '고친 값으로 승인' })).toBeEnabled());
        press('고친 값으로 승인');
        await waitFor(() => expect(sent('1/publish')[1]).toMatchObject({ version: '101', form: { titleEn: 'KAI in Seoul' } }));
    });

    it('애매한 공연은 묶거나 아님으로 할 수 있고, 아티스트를 모르면 승인 단추가 없다', async () => {
        await open_([item({ tab: 'unsure', match: 'UNSURE', kopis: { ...form, artistId: null, actKo: null }, artistName: null, twins: [{ id: 8, title: '2027 KAI 콘서트', startsOn: '2027-01-12', endsOn: '2027-01-13', status: 'APPROVED' }] })]);
        expect(screen.getByText('아티스트를 아직 몰라요')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: '승인' })).not.toBeInTheDocument();
        expect(screen.getByText('KOPIS에 같은 공연이 또 있는 것 같아요: 2027 KAI 콘서트 (1월 12일~1월 13일, 공개 중)')).toBeInTheDocument();
        press('이 공연과 묶기');
        await waitFor(() => expect(sent('1/merge')).toEqual([{ into: 8 }]));
        await waitFor(() => expect(screen.getByRole('button', { name: '아님' })).toBeEnabled());
        press('아님');
        expect(await screen.findByText('‘2027 KAI CONCERT’ 공연은 ‘아님’으로 했어요. 다시 올라오지 않아요.')).toBeInTheDocument();
        await waitFor(() => expect(screen.getByRole('button', { name: '되돌리기' })).toBeEnabled());
        press('되돌리기');
        await waitFor(() => expect(sent('1/restore')).toHaveLength(1));
    });

    it('찾기에서 아님으로 한 공연을 되돌린다', async () => {
        await open_([]);
        answer({ '/api/admin/shows': overview([]), '/api/admin/shows/find': [item({ tab: 'find', status: 'REJECTED' })] });
        fireEvent.click(screen.getByRole('tab', { name: '찾기' }));
        expect(await screen.findByText('아님', { selector: '.cx-status' })).toBeInTheDocument();
        fireEvent.change(screen.getByLabelText('공연 찾기'), { target: { value: ' KAI ' } });
        press('찾기');
        await waitFor(() => expect(get).toHaveBeenLastCalledWith('/api/admin/shows/find', expect.objectContaining({ params: { q: 'KAI' } })));
        press('되돌리기');
        await waitFor(() => expect(sent('1/restore')).toHaveLength(1));
    });

    it('별명표에서 이름을 더하고 지운다', async () => {
        await open_([]);
        const aliases = [{ id: 1, artistId: 3, artistName: 'EXO', kind: 'REAL', actKo: '카이', name: '김종인', weak: false }, { id: 2, artistId: 4, artistName: '(여자)아이들', kind: 'TEAM', actKo: '', name: '아이들', weak: true }];
        answer({ '/api/admin/shows': overview([]), '/api/admin/shows/aliases': aliases });
        fireEvent.click(screen.getByRole('tab', { name: '별명표' }));
        expect(await screen.findByText('아티스트를 고르거나 이름을 적어 보세요.')).toBeInTheDocument();
        fireEvent.change(screen.getByLabelText('아티스트'), { target: { value: '3' } });
        expect(screen.getByText('본명, 카이')).toBeInTheDocument();
        expect(screen.queryByText('보통 말과 같은 이름', { exact: false })).not.toBeInTheDocument();

        fireEvent.change(screen.getByLabelText('종류'), { target: { value: 'MEMBER' } });
        fireEvent.change(screen.getByLabelText('이름'), { target: { value: 'KAI' } });
        fireEvent.change(screen.getByLabelText('누구의 이름인가요'), { target: { value: '카이' } });
        fireEvent.submit(screen.getByRole('form', { name: '이름 더하기' }));
        await waitFor(() => expect(sent('aliases')).toEqual([{ artistId: 3, kind: 'MEMBER', act: '카이', name: 'KAI', weak: false }]));
        await waitFor(() => expect(screen.getByLabelText('이름')).toHaveValue(''));
        press('김종인 지우기');
        await waitFor(() => expect(remove).toHaveBeenCalledWith('/api/admin/shows/aliases/1', expect.anything()));
    });

    it('열쇠가 없으면 받아 오기를 막고 어디서 넣는지 알려 준다', async () => {
        await open_([], { keyReady: false, lastRun: null });
        expect(screen.getByText('아직 받은 적이 없어요')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: '지금 받아 오기' })).toBeDisabled();
        expect(screen.getByRole('link', { name: /KOPIS 열쇠 넣기/ })).toHaveAttribute('href', expect.stringContaining('hostinger-kopis-key.yml'));
    });

    it('지금 받아 오기를 누르면 끝날 때까지 몇 건 받았는지 묻고, 끝나면 목록을 새로 읽는다', async () => {
        await open_([]);
        const running = { id: 10, status: 'RUNNING' as const, startedAt: '2027-01-03T01:00:00Z', finishedAt: null, listed: 0, detailed: 0, waiting: 0, message: null };
        answer({ '/api/admin/shows': overview([], { running }), '/api/admin/shows/run': { ...running, listed: 1200, detailed: 40 } });
        jest.useFakeTimers();
        try {
            await act(async () => { press('지금 받아 오기'); await jest.advanceTimersByTimeAsync(0); });
            await act(async () => { await jest.advanceTimersByTimeAsync(5000); });
            expect(screen.getByText('받는 중이에요. 목록 1,200건을 확인했고, 자세한 값은 40건을 받았어요.')).toBeInTheDocument();
            get.mockResolvedValueOnce({ status: 500, data: {} });
            await act(async () => { await jest.advanceTimersByTimeAsync(5000); });
            answer({ '/api/admin/shows': overview([fresh]), '/api/admin/shows/run': { ...running, status: 'DONE' } });
            await act(async () => { await jest.advanceTimersByTimeAsync(5000); });
            expect(screen.getByRole('tab', { name: '새 공연 1' })).toBeInTheDocument();
            expect(screen.getByRole('button', { name: '지금 받아 오기' })).toBeEnabled();
        } finally {
            jest.useRealTimers();
        }
    });

    it('예전 서버라서 열리지 않으면 까닭을 적고 다시 시도하게 한다', async () => {
        get.mockResolvedValueOnce({ status: 500, data: { message: '서버 오류가 발생했습니다.' } });
        render(<AdminShowsPage />);
        const alert = await screen.findByRole('alert');
        expect(alert).toHaveTextContent('서버 오류가 발생했습니다.');
        expect(alert).toHaveTextContent('서버를 새 버전으로 바꾸기 전이면 이 화면은 아직 열리지 않아요.');
        answer({ '/api/admin/shows': overview([fresh]) });
        press('다시 시도');
        expect(await screen.findByRole('article', { name: '2027 KAI CONCERT' })).toBeInTheDocument();
    });
});
