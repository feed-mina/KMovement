import { act, renderHook } from '@testing-library/react';
import { useBusinessActions } from '@/components/DynamicEngine/hook/useBusinessActions';
import axios from '@/services/axios';

const push = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
jest.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ invalidateQueries: jest.fn() }) }));
jest.mock('@/context/AuthContext', () => ({ useAuth: () => ({ checkAccess: () => true }) }));
jest.mock('@/services/axios', () => ({ __esModule: true, default: { post: jest.fn() } }));

const input = (componentId: string, refDataId = componentId) => ({ componentId, refDataId, componentType: 'INPUT' });
const metadata = [{
    componentId: 'DETAIL_SECTION',
    componentType: 'GROUP',
    children: [
        input('selected_times'), input('contentTitle', 'title'), input('content'), input('daily_slots'),
        input('emotion'), input('is_private'), input('day_tag1'), input('day_tag2'), input('day_tag3'),
    ],
}];
// 상세 조회가 돌려주는 모양: 표시용 값과 풀어 놓은 시간대 값이 섞여 있다.
const loaded = {
    content_id: 34, user_id: 'demo', title: '옛 제목', content: '본문', date: null, emotion: 1,
    day_tag1: null, day_tag2: null, day_tag3: null, content_status: null, role_nm: null,
    selected_times: [7], daily_slots: { morning: '산책' }, reg_dt: '2026-12-30', is_private: true,
    morning: '산책', lunch: '', evening: '',
};
const post = axios.post as jest.Mock;

describe('SUBMIT 액션', () => {
    beforeEach(() => {
        post.mockReset().mockResolvedValue({ status: 200 });
        window.alert = jest.fn();
    });

    const submit = async (meta: any, initial: any) => {
        const { result, rerender } = renderHook(({ data }) => useBusinessActions('CONTENT_MODIFY', metadata, data),
            { initialProps: { data: {} as any } });
        rerender({ data: initial });
        act(() => result.current.handleChange('title', '고친 제목'));
        await act(() => result.current.handleAction(meta));
    };

    it('등록된 조회문에는 화면의 입력값과 글 번호만 보낸다', async () => {
        await submit({ actionType: 'SUBMIT', dataSqlKey: 'UPDATE_CONTENT_DETAIL' }, loaded);

        expect(post).toHaveBeenCalledWith('/api/execute/UPDATE_CONTENT_DETAIL', {
            content_id: 34, title: '고친 제목', content: '본문', emotion: 1,
            day_tag1: null, day_tag2: null, day_tag3: null,
            selected_times: [7], daily_slots: { morning: '산책' }, is_private: true,
        });
        expect(push).toHaveBeenCalledWith('/view/CONTENT_LIST');
    });

    it('전용 주소로 보내는 화면은 값을 줄이지 않는다', async () => {
        await submit({ actionType: 'SUBMIT', actionUrl: '/api/arrival/check' }, { extra: 'keep' });

        expect(post.mock.calls[0][1]).toMatchObject({ extra: 'keep', title: '고친 제목' });
    });
});
