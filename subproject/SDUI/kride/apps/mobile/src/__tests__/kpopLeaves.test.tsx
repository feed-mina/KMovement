import React from 'react';
import { Linking } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { ArtistCardLeaf, EventCardLeaf } from '../leaves';

jest.mock('@kride/core', () => ({
  authFetch: (url: string, init: RequestInit = {}) =>
    global.fetch(url, { ...init, headers: { Authorization: 'Bearer test-token', ...(init.headers as Record<string, string>) } }),
}));

// The first NativeWind/React Native render is cold and can take well over the
// Jest default on Windows even though the interaction itself completes fast.
jest.setTimeout(30000);

describe('K-POP mobile cards', () => {
  beforeEach(() => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ status: 'success' }),
    }) as jest.Mock;
  });

  it('opens the selected artist detail and follows with the mobile bearer token', async () => {
    const onAction = jest.fn();
    const screen = render(
      <ArtistCardLeaf
        data={{ id: 7, nameKo: 'BTS' }}
        meta={{ actionType: 'ROUTE' }}
        onAction={onAction}
        apiBase="https://api.example.com"
      />,
    );

    // The website ships BTS.jpg, so the card finds it by name even without an address.
    expect(screen.getByLabelText('BTS 아티스트 이미지').props.source.uri).toContain('https://api.example.com/_next/image');
    fireEvent.press(screen.getByLabelText('BTS 상세 보기'));
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({ actionUrl: '/kpop/artists?artistId=7' }),
      expect.objectContaining({ id: 7 }),
    );

    expect(screen.getByLabelText('BTS 팔로우').props.accessibilityState.selected).toBe(false);
    fireEvent.press(screen.getByLabelText('BTS 팔로우'));
    await waitFor(() => expect(screen.getByText('팔로우했습니다.')).toBeTruthy());
    expect(screen.getByLabelText('BTS 팔로우 취소').props.accessibilityState.selected).toBe(true);
    expect(global.fetch).toHaveBeenCalledWith(
      'https://api.example.com/api/v1/kpop/artists/7/follow',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ Authorization: 'Bearer test-token' }),
      }),
    );
  });

  it('shows initials when there is no photo of the artist', () => {
    const screen = render(<ArtistCardLeaf data={{ id: 8, nameKo: '새 그룹' }} apiBase="https://api.example.com" />);
    expect(screen.getByLabelText('새 그룹 아티스트 이미지 없음')).toBeTruthy();
  });

  it('shows an authentication message when event bookmarking returns 401', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: false, status: 401 });
    const screen = render(
      <EventCardLeaf data={{ id: 9, titleKo: 'Seoul fan route' }} apiBase="https://api.example.com" />,
    );

    fireEvent.press(screen.getByLabelText('Seoul fan route 저장'));

    await waitFor(() => expect(screen.getByText('로그인 후 이용해 주세요.')).toBeTruthy());
  });

  it('announces the event saved state with text and accessibility state', async () => {
    const screen = render(
      <EventCardLeaf data={{ id: 9, titleKo: 'Seoul fan route' }} apiBase="https://api.example.com" />,
    );

    const saveButton = screen.getByLabelText('Seoul fan route 저장');
    expect(saveButton.props.accessibilityState).toEqual({ disabled: false, selected: false });
    fireEvent.press(saveButton);

    await waitFor(() => expect(screen.getByText('이벤트를 저장했습니다.')).toBeTruthy());
    expect(screen.getByText('저장됨')).toBeTruthy();
    // Saved is a toggle now (like follow): stays pressable so it can be undone.
    expect(screen.getByLabelText('Seoul fan route 저장 취소').props.accessibilityState).toEqual({
      disabled: false,
      selected: true,
    });
  });

  it('cancels a saved event with DELETE when pressed again', async () => {
    const screen = render(
      <EventCardLeaf data={{ id: 9, titleKo: 'Seoul fan route', bookmarked: true }} apiBase="https://api.example.com" />,
    );

    fireEvent.press(screen.getByLabelText('Seoul fan route 저장 취소'));

    await waitFor(() => expect(screen.getByText('이벤트 저장을 취소했습니다.')).toBeTruthy());
    expect(global.fetch).toHaveBeenCalledWith(
      'https://api.example.com/api/v1/kpop/events/9/bookmark',
      expect.objectContaining({ method: 'DELETE' }),
    );
    expect(screen.getByLabelText('Seoul fan route 저장').props.accessibilityState.selected).toBe(false);
  });

  // 상세 화면도 목록과 같은 카드를 쓴다. 상세에서 「상세 보기」가 나오면 눌러도 같은 화면만 다시 열린다.
  it('shows channels and events instead of a 상세 보기 button on the artist detail screen', () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as never);
    const onAction = jest.fn();
    const screen = render(
      <ArtistCardLeaf
        data={{
          id: 7,
          nameKo: 'BTS',
          officialUrl: 'https://example.com/bts',
          xUrl: 'javascript:alert(1)',
          events: [
            { id: 31, titleKo: '서울 공연', date: '2999-01-02', region: '서울' },
            { id: 30, titleKo: '지난 팬미팅', date: '2020-01-02' },
          ],
        }}
        meta={{ componentId: 'kpop_artist_detail' }}
        onAction={onAction}
      />,
    );

    expect(screen.queryByText('상세 보기')).toBeNull();
    expect(screen.getByLabelText('BTS 팔로우')).toBeTruthy();
    expect(screen.queryByLabelText('BTS X 열기')).toBeNull();
    fireEvent.press(screen.getByLabelText('BTS 공식 사이트 열기'));
    expect(openURL).toHaveBeenCalledWith('https://example.com/bts');

    expect(screen.getByText('2999-01-02 · 서울')).toBeTruthy();
    expect(screen.getByText('지난 일정 · 2020-01-02')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('서울 공연 일정 보기'));
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({ actionType: 'ROUTE', actionUrl: '/kpop/event?eventId=31' }),
      expect.objectContaining({ id: 31 }),
    );
    openURL.mockRestore();
  });

  it('says so when the artist has no channels or events, and folds a long event list', () => {
    const meta = { componentId: 'kpop_artist_detail' };
    const empty = render(<ArtistCardLeaf data={{ id: 7, nameKo: 'BTS', events: [] }} meta={meta} />);
    expect(empty.getByText('등록된 공식 채널이 아직 없습니다.')).toBeTruthy();
    expect(empty.getByText('아직 확인된 일정이 없어요.')).toBeTruthy();
    empty.unmount();

    const events = Array.from({ length: 7 }, (_, i) => ({ id: i + 1, titleKo: `일정 ${i + 1}`, date: '2999-01-02' }));
    const long = render(<ArtistCardLeaf data={{ id: 7, nameKo: 'BTS', events }} meta={meta} />);
    expect(long.queryByText('일정 6')).toBeNull();
    fireEvent.press(long.getByText('일정 2개 더 보기'));
    expect(long.getByText('일정 7')).toBeTruthy();
  });

  it('shows the full event instead of a 상세 보기 button on the event detail screen', () => {
    const data = { id: 9, titleKo: 'Seoul fan route', description: '행사 설명', ended: true, officialUrl: 'https://example.com/e' };
    const detail = render(<EventCardLeaf data={data} meta={{ componentId: 'kpop_event_detail' }} />);
    expect(detail.queryByText('상세 보기')).toBeNull();
    expect(detail.getByText('행사 설명')).toBeTruthy();
    expect(detail.getByText('종료된 일정 · 행사 날짜 지남')).toBeTruthy();
    expect(detail.getByText('일정 출처 확인')).toBeTruthy();
    detail.unmount();

    const onAction = jest.fn();
    const list = render(<EventCardLeaf data={data} meta={{ componentId: 'kpop_event_card' }} onAction={onAction} />);
    expect(list.queryByText('행사 설명')).toBeNull();
    fireEvent.press(list.getByLabelText('Seoul fan route 상세 보기'));
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({ actionUrl: '/kpop/event?eventId=9' }),
      expect.objectContaining({ id: 9 }),
    );
  });
});
