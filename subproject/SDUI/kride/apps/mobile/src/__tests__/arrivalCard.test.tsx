import React from 'react';
import { act, render, waitFor } from '@testing-library/react-native';
import { ArrivalCardLeaf, readTransitCoords } from '../arrivalCard';
import { ItineraryPanelLeaf } from '../composites';

jest.mock('@kride/core', () => ({
  useOnboardingStore: (selector: (state: any) => unknown) => selector({}),
}));

// 서버가 열쇠 없이 돌려주는 가상 정보와 같은 모양 (SDUI-server TransitControllerTest 참고)
const NEARBY_MOCK = {
  subway: [{ station: '가상역 가', lines: ['가상선'], dist: 330, walk: 5 }],
  bus: [],
  mode: { subway: 'mock', bus: 'mock' },
};
const ARRIVALS_MOCK = {
  mode: 'mock',
  rows: [
    { kind: 'T', name: '가상종점행', line: '가상선', toward: '가상역 나 방면', eta: '6분', etaSec: 360, pos: 25, status: '3역 전', extra: '가상선', msg: '지금 나가요', gone: false },
  ],
};

describe('ArrivalCardLeaf', () => {
  beforeEach(() => {
    global.fetch = jest.fn((url: string) => Promise.resolve({
      ok: true,
      json: async () => (String(url).includes('/api/transit/nearby') ? NEARBY_MOCK : ARRIVALS_MOCK),
    })) as unknown as typeof fetch;
  });

  it('좌표가 있으면 가까운 역·남은 시간·가상 정보 표시를 그린다', async () => {
    const screen = render(<ArrivalCardLeaf data={{ name: '하이브 사옥', lat: 37.5299, lng: 126.9648 }} apiBase="https://example.com" />);
    expect(await screen.findByText('가상역 가 · 가상종점행')).toBeTruthy();
    expect(screen.getByText('6분')).toBeTruthy();
    expect(screen.getByText('지금 나가요')).toBeTruthy();
    expect(screen.getByText('가상 정보')).toBeTruthy();
    expect(String((global.fetch as jest.Mock).mock.calls[0][0])).toBe('https://example.com/api/transit/nearby?lat=37.5299&lng=126.9648');
  });

  it('진짜 정보만 그리라고 하면 가상 정보는 숨기고, 실시간 정보는 그린다', async () => {
    const place = { lat: 37.5, lng: 127 };
    const fake = render(<ArrivalCardLeaf realOnly data={place} apiBase="https://example.com" />);
    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2));
    await act(async () => {});
    expect(fake.toJSON()).toBeNull();
    global.fetch = jest.fn((url: string) => Promise.resolve({
      ok: true,
      json: async () => (String(url).includes('/api/transit/nearby') ? { ...NEARBY_MOCK, mode: { subway: 'live' } } : { ...ARRIVALS_MOCK, mode: 'live' }),
    })) as unknown as typeof fetch;
    const real = render(<ArrivalCardLeaf realOnly data={place} apiBase="https://example.com" />);
    expect(await real.findByText('실시간')).toBeTruthy();
  });

  it('도착 카드 서버 주소가 따로 있으면 그쪽으로 묻는다', async () => {
    process.env.EXPO_PUBLIC_TRANSIT_API_BASE = 'https://transit.example';
    try {
      const screen = render(<ArrivalCardLeaf data={{ lat: 37.5, lng: 127 }} apiBase="https://old.example" />);
      expect(await screen.findByText('가상 정보')).toBeTruthy();
      expect(String((global.fetch as jest.Mock).mock.calls[0][0])).toMatch(/^https:\/\/transit\.example\/api\/transit\/nearby/);
    } finally {
      delete process.env.EXPO_PUBLIC_TRANSIT_API_BASE;
    }
  });

  it('좌표가 없으면 아무것도 그리지 않고 묻지도 않는다', () => {
    const screen = render(<ArrivalCardLeaf data={{ name: '좌표 없음' }} />);
    expect(screen.toJSON()).toBeNull();
    expect(global.fetch).not.toHaveBeenCalled();
    expect(readTransitCoords({ lat: 0, lng: 0 })).toBeNull();
  });

  it('일정 패널에서는 좌표 있는 장소에만 카드가 붙는다', async () => {
    const screen = render(
      <ItineraryPanelLeaf apiBase="" data={{
        duration: 'day',
        itinerary: [{ morning: { places: [{ name: '하이브 사옥', lat: 37.5299, lng: 126.9648 }] }, afternoon: { places: [{ name: '좌표 없는 카페' }] } }],
      }} />,
    );
    await waitFor(() => expect(screen.getByTestId('arrival-card-0-morning-0')).toBeTruthy());
    expect(screen.getByText('좌표 없는 카페')).toBeTruthy();
    expect(screen.queryByTestId('arrival-card-0-afternoon-0')).toBeNull();
  });
});
