import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ArrivalCard from '@/components/fields/kride/ArrivalCard';
import ItineraryPanel from '@/components/fields/kride/ItineraryPanel';
import { liveEta, readTransitCoords, spareMessage } from '@/lib/transit/arrival';

// 서버가 열쇠 없이 돌려주는 가상 정보와 같은 모양 (SDUI-server TransitControllerTest 참고)
const NEARBY_MOCK = {
  subway: [{ station: '가상역 가', lines: ['가상선'], dist: 330, walk: 5 }],
  bus: [{ id: '900001', name: '가상 정류장 A', no: '00001', dist: 210, walk: 3 }],
  mode: { subway: 'mock', bus: 'mock' },
};
const ARRIVALS_MOCK = {
  mode: 'mock',
  at: 0,
  rows: [
    { kind: 'T', name: '가상종점행', line: '가상선', toward: '가상역 나 방면', eta: '6분', etaSec: 360, pos: 25, status: '3역 전', extra: '가상선', msg: '지금 나가요', gone: false },
    { kind: 'T', name: '가상기점행', line: '가상선', toward: '가상역 가 방면', eta: '9분', etaSec: 540, pos: 0, status: '5역 전', extra: '가상선', msg: '여유 있어요', gone: false },
  ],
};

function mockTransitFetch() {
  const fetchMock = jest.fn((url: string) => Promise.resolve({
    ok: true,
    json: async () => (String(url).startsWith('/api/transit/nearby') ? NEARBY_MOCK : ARRIVALS_MOCK),
  }));
  global.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
}

describe('도착 카드 계산', () => {
  it('좌표는 한국 안일 때만 읽는다', () => {
    expect(readTransitCoords({ lat: 37.53, lng: 126.96 })).toEqual({ lat: 37.53, lng: 126.96 });
    expect(readTransitCoords({ latitude: '37.5', longitude: '127' })).toEqual({ lat: 37.5, lng: 127 });
    expect(readTransitCoords({ name: '좌표 없음' })).toBeNull();
    expect(readTransitCoords({ lat: 0, lng: 0 })).toBeNull();
  });

  it('흐른 시간만큼 남은 시간을 줄이고 걷는 시간으로 한마디를 정한다', () => {
    const row = ARRIVALS_MOCK.rows[0] as any;
    expect(liveEta(row, 0)).toEqual({ eta: '6분', minutes: 6 });
    expect(liveEta(row, 340)).toEqual({ eta: '곧', minutes: 0 });
    expect(spareMessage(6, 5, '')).toBe('지금 나가요');
    expect(spareMessage(4, 5, '')).toBe('다음 차 타요');
    expect(spareMessage(20, 5, '')).toBe('여유 있어요');
  });
});

describe('ArrivalCard', () => {
  afterEach(() => jest.restoreAllMocks());

  it('좌표가 있으면 가까운 역과 가장 빠른 차, 가상 정보 표시를 보여 준다', async () => {
    const fetchMock = mockTransitFetch();
    render(<ArrivalCard data={{ name: '하이브 사옥', lat: 37.5299, lng: 126.9648 }} />);

    expect(await screen.findByText('가상역 가 · 가상종점행')).toBeInTheDocument();
    expect(screen.getByLabelText('남은 시간 6분')).toBeInTheDocument();
    expect(screen.getByText('지금 나가요')).toBeInTheDocument();
    expect(screen.getByText('가상 정보')).toBeInTheDocument();
    expect(screen.getByText(/다음 차 가상기점행 9분/)).toBeInTheDocument();
    expect(String(fetchMock.mock.calls[1][0])).toContain('type=subway');
  });

  it('좌표가 없는 장소에는 아무것도 그리지 않고 서버에 묻지도 않는다', () => {
    const fetchMock = mockTransitFetch();
    const { container } = render(<ArrivalCard data={{ name: '좌표 없는 장소' }} />);
    expect(container).toBeEmptyDOMElement();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('서버가 실패하면 조용한 안내 한 줄만 남긴다', async () => {
    global.fetch = jest.fn(() => Promise.resolve({ ok: false, status: 502, json: async () => ({}) })) as unknown as typeof fetch;
    render(<ArrivalCard data={{ lat: 37.5, lng: 127 }} />);
    expect(await screen.findByText('가까운 역의 차 정보를 지금 받지 못했어요')).toBeInTheDocument();
  });
});

describe('ItineraryPanel 도착 카드', () => {
  it('좌표 있는 장소에만 카드가 붙는다', async () => {
    mockTransitFetch();
    const { container } = render(
      <ItineraryPanel id="panel" data={{
        duration: '당일치기',
        itinerary: [{ day: 1, morning: { places: [{ name: '하이브 사옥', lat: 37.5299, lng: 126.9648 }] }, afternoon: { places: [{ name: '좌표 없는 카페' }] } }],
      }} />,
    );
    fireEvent.click(screen.getByText('오전'));
    fireEvent.click(screen.getByText('오후'));
    expect(screen.getByText('좌표 없는 카페')).toBeInTheDocument();
    await waitFor(() => expect(container.querySelectorAll('.arrival-card').length).toBe(1));
    expect(container.querySelector('#day0-morning-0-arrival')).not.toBeNull();
    expect(container.querySelector('#day0-afternoon-0-arrival')).toBeNull();
  });
});
