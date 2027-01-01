import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useSessionStore } from '@kride/core';
import ShowCourseNativeScreen from '../screens/ShowCourseNativeScreen';
import ShowDetailNativeScreen from '../screens/ShowDetailNativeScreen';
import { resetTripsForTest, useTripStore } from '../travel/tripStore';

/** 2027-01-01 가이드 3단계: 공연 상세와 거꾸로 짠 하루. 계산은 웹 tests/lib/showCourse.test.ts 가 같은 파일로 시험한다. */
const API = 'https://api.example';
const about = (time: string) => `무대 정한 × 조슈아 (세븐틴 유닛) / 시작 ${time} / 가격 143,000원 / 예매처 NOL 티켓 https://nol.yanolja.com/a / 확인처 예매처 / 확인한 날 2027-01-01`;
const ROWS = [
  { id: 1, artistId: 20, artistNameKo: '세븐틴(SEVENTEEN)', titleKo: 'JOURNEY', date: '2027-01-30', region: '부산', venue: '벡스코 제1전시장', officialUrl: 'https://nol.yanolja.com/a', description: about('18:00') },
  { id: 2, artistId: 20, artistNameKo: '세븐틴(SEVENTEEN)', titleKo: 'JOURNEY', date: '2027-01-31', region: '부산', venue: '벡스코 제1전시장', officialUrl: 'https://nol.yanolja.com/a', description: about('17:00') },
];
const PLACES = [
  { contentId: 'museum', title: '부산시립미술관', addr: '부산 해운대구', mapY: 35.1667, mapX: 129.137, artist: '방탄소년단', verified: true },
  { contentId: 'cinema', title: '영화의전당', addr: '부산 해운대구', mapY: 35.171, mapX: 129.1271 },
  { contentId: 'gukbap', title: '수영 돼지국밥', addr: '부산 수영구', mapY: 35.165, mapX: 129.115, contentTypeId: 'HOLY_FOOD', verificationStatus: 'PENDING' },
];
const originalFetch = global.fetch;
const serve = (event: unknown = ROWS[0], status = 200) => {
  global.fetch = jest.fn(async (input: string) => {
    const url = String(input);
    const answer = (data: unknown, code = 200, extra = {}) => ({ ok: code === 200, status: code, headers: { get: (name: string) => (name === 'X-Kpop-Today' ? '2027-01-01' : null) }, json: async () => ({ data, ...extra }) });
    if (url.includes('/kpop/events/')) return answer(event, status);
    if (url.includes('event-feed')) return answer({ items: ROWS, totalCount: 2, artists: [] });
    if (url.includes('visit-hours')) return answer(null, 200, { hours: {} });
    return answer(url.includes('artistId=') ? [] : PLACES);
  }) as unknown as typeof fetch;
};
beforeEach(async () => {
  resetTripsForTest();
  serve();
  await act(async () => { useSessionStore.setState({ isHydrated: true }); });
});
afterEach(async () => {
  global.fetch = originalFetch;
  await act(async () => { await useSessionStore.getState().clearSession(); });
});

describe('show detail', () => {
  const open = (props = {}) => render(<ShowDetailNativeScreen apiBase={API} eventId={1} onNavigate={jest.fn()} onBack={jest.fn()} onAbroad={jest.fn()} {...props} />);

  it('leads with the day, the facts, and where they were checked', async () => {
    const go = jest.fn();
    open({ onNavigate: go });
    expect(await screen.findByLabelText('1월 31일 일요일 17:00')).toBeTruthy();
    expect(screen.getByText('D-29')).toBeTruthy();
    expect(screen.getByText('✓ 예매처에서 확인, 2027년 1월 1일')).toBeTruthy();
    expect(await screen.findByText('확인된 장소')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('1월 31일 일요일 17:00'));
    expect(go).toHaveBeenCalledWith('/KPOP_EVENT_DETAIL?eventId=2', true);
    fireEvent.press(screen.getByText('이 공연으로 코스 만들기'));
    expect(go).toHaveBeenCalledWith('/SHOW_COURSE?eventId=1');
  });

  it('never makes up a last train, and keeps the packing list on the phone', async () => {
    open();
    fireEvent.press(await screen.findByText('돌아오는 길'));
    expect(screen.getByText('막차 정보 없음')).toBeTruthy();
    fireEvent.press(screen.getByText('준비'));
    fireEvent.press(screen.getByLabelText('보조 배터리'));
    expect(screen.getByLabelText('보조 배터리').props.accessibilityState).toEqual({ checked: true });
  });

  it('hands an overseas date back to the old detail screen', async () => {
    serve({ ...ROWS[0], region: '일본', venue: '도쿄돔' });
    const onAbroad = jest.fn();
    open({ onAbroad });
    await waitFor(() => expect(onAbroad).toHaveBeenCalled());
  });

  it('tells a missing show from a failed read', async () => {
    serve(null, 404);
    const view = open();
    expect(await screen.findByText('공연을 찾을 수 없어요.')).toBeTruthy();
    view.unmount();
    serve(null, 500);
    open();
    expect(await screen.findByText('공연을 불러오지 못했어요.')).toBeTruthy();
  });
});

describe('a day planned backwards from the show', () => {
  it('fills the day, swaps a place, and saves a trip that ends at the show', async () => {
    const go = jest.fn();
    render(<ShowCourseNativeScreen apiBase={API} eventId={1} onNavigate={go} onBack={jest.fn()} />);
    expect(await screen.findByText('벡스코 도착')).toBeTruthy();
    expect(screen.getByText('16:30')).toBeTruthy();
    expect(screen.getByText('부산시립미술관')).toBeTruthy();
    fireEvent.press(screen.getByText('장소 바꾸기'));
    fireEvent.press(screen.getByLabelText('부산시립미술관 대신 다른 곳'));
    expect(screen.queryByText('부산시립미술관')).toBeNull();
    fireEvent.press(screen.getByText('이대로 저장'));
    await waitFor(() => expect(go).toHaveBeenCalledWith('/TRIP_LIVE'));
    const [trip] = useTripStore.getState().trips;
    expect(trip).toMatchObject({ title: '정한 × 조슈아 공연 날', travelDate: '2027-01-30' });
    expect(trip.stops[trip.stops.length - 1]).toMatchObject({ id: 'show-1', plannedTime: '18:00' });
  });

  it('says so when the start time is unknown', async () => {
    serve({ ...ROWS[0], id: 9, description: '가격 143,000원' });
    render(<ShowCourseNativeScreen apiBase={API} eventId={9} onNavigate={jest.fn()} onBack={jest.fn()} />);
    expect(await screen.findByText(/시작 시간이 아직 확인되지 않았어요/)).toBeTruthy();
  });
});
