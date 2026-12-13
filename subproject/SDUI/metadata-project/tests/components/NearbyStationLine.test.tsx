import { render, screen, waitFor } from '@testing-library/react';
import NearbyStationLine from '@/components/marketing/NearbyStationLine';

describe('NearbyStationLine', () => {
  afterEach(() => jest.restoreAllMocks());

  it('좌표가 없으면 아무것도 그리지 않고 서버도 부르지 않는다', () => {
    const fetchSpy = jest.fn();
    global.fetch = fetchSpy as unknown as typeof fetch;
    const { container } = render(<NearbyStationLine />);
    expect(container).toBeEmptyDOMElement();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('가까운 역 2곳과 걷는 시간을 보여 준다', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        subway: [{ station: '성수', walk: 4 }, { station: '뚝섬역', walk: 9 }, { station: '서울숲', walk: 12 }],
        mode: { subway: 'mock' },
      }),
    }) as unknown as typeof fetch;
    render(<NearbyStationLine lat={37.54} lng={127.05} />);
    await waitFor(() => expect(screen.getByText(/성수역 걸어서 4분/)).toBeInTheDocument());
    expect(screen.getByText(/뚝섬역 걸어서 9분/)).toBeInTheDocument();
    expect(screen.queryByText(/서울숲/)).not.toBeInTheDocument();
    expect(screen.getByText(/가상 정보/)).toBeInTheDocument();
    expect((global.fetch as jest.Mock).mock.calls[0][0]).toContain('/api/transit/nearby?lat=37.54&lng=127.05');
  });

  it('실패하거나 역이 없으면 숨긴다', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, json: async () => ({}) }) as unknown as typeof fetch;
    const { container } = render(<NearbyStationLine lat={37.5} lng={127} />);
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});
