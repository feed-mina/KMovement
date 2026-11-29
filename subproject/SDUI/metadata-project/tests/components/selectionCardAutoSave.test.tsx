import { act, fireEvent, render, screen } from '@testing-library/react';
import SelectionCard from '@/components/fields/kride/SelectionCard';
import { AuthContext } from '@/context/AuthContext';

const artist = { id: 1, artistId: 1, name: 'BTS', imageUrl: '' };
const meta = { cssClass: 'circle' };

function renderCard(auth: any, formData: any = { selectedArtists: [] }) {
  const onChange = jest.fn();
  render(
    <AuthContext.Provider value={auth}>
      <SelectionCard id="c" meta={meta} data={artist} formData={formData} onChange={onChange} />
    </AuthContext.Provider>,
  );
  return onChange;
}

describe('코스 만들기 아티스트 선택 → 저장한 아티스트 자동 저장', () => {
  const originalFetch = global.fetch;
  let fetchMock: jest.Mock;
  beforeEach(() => {
    fetchMock = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ data: { saved: true } }) });
    global.fetch = fetchMock as any;
  });
  afterEach(() => { global.fetch = originalFetch; });

  it('로그인 사용자가 고르면 저장 API를 부르고 알림을 띄운다', async () => {
    const seen: string[] = [];
    const listener = (e: Event) => seen.push((e as CustomEvent).detail.msg);
    window.addEventListener('kride-warning', listener);
    const onChange = renderCard({ isLoggedIn: true, isLoading: false, user: { userId: 'mina' } });
    await act(async () => { fireEvent.click(screen.getByRole('button')); });
    expect(onChange).toHaveBeenCalledWith('selectedArtists', [artist]);
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/kpop/me/saved/artists/1', expect.objectContaining({ method: 'POST', credentials: 'include' }));
    expect(seen).toContain('BTS을(를) 내 아티스트에 저장했어요');
    window.removeEventListener('kride-warning', listener);
  });

  it('로그인하지 않았으면 저장하지 않는다', async () => {
    renderCard({ isLoggedIn: false, isLoading: false, user: null });
    await act(async () => { fireEvent.click(screen.getByRole('button')); });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('선택 해제는 저장 목록에서 지우지 않는다', async () => {
    renderCard({ isLoggedIn: true, isLoading: false, user: { userId: 'mina' } }, { selectedArtists: [artist] });
    await act(async () => { fireEvent.click(screen.getByRole('button')); });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
