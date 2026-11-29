import React from 'react';
import {act, render, screen, waitFor} from '@testing-library/react';
import PoiImage from '@/components/plugins/travel/PoiImage';
import {loadKakaoMaps} from '@/components/fields/kride/maps/loadKakaoMaps';

jest.mock('@/components/fields/kride/maps/loadKakaoMaps', () => ({loadKakaoMaps: jest.fn()}));

const mockedLoad = loadKakaoMaps as jest.MockedFunction<typeof loadKakaoMaps>;

describe('사진 없는 카드의 지도 그림', () => {
    let observerCallback: ((entries: Array<{isIntersecting: boolean}>) => void) | null = null;
    const originalObserver = (global as any).IntersectionObserver;

    beforeEach(() => {
        observerCallback = null;
        mockedLoad.mockReset();
        (global as any).IntersectionObserver = jest.fn((callback) => {
            observerCallback = callback;
            return {observe: jest.fn(), disconnect: jest.fn()};
        });
    });

    afterAll(() => {
        (global as any).IntersectionObserver = originalObserver;
    });

    it('화면에 들어오면 카카오 StaticMap 으로 위치를 그린다', async () => {
        const StaticMap = jest.fn();
        const LatLng = jest.fn((lat, lng) => ({lat, lng}));
        mockedLoad.mockResolvedValue({maps: {StaticMap, LatLng}});

        render(<PoiImage title="성수동 카페거리" variant="card" mapX={127.0558} mapY={37.5444}/>);
        // 들어오기 전에는 지금처럼 첫 글자 카드
        expect(screen.getByRole('img', {name: '성수동 카페거리 이미지 없음'})).toBeInTheDocument();
        expect(mockedLoad).not.toHaveBeenCalled();

        await act(async () => observerCallback?.([{isIntersecting: true}]));

        await waitFor(() => expect(screen.getByRole('img', {name: '성수동 카페거리 위치 지도'})).toBeInTheDocument());
        expect(LatLng).toHaveBeenCalledWith(37.5444, 127.0558);
        expect(StaticMap).toHaveBeenCalledWith(expect.any(HTMLElement), expect.objectContaining({level: 4}));
        expect(screen.queryByRole('img', {name: '성수동 카페거리 이미지 없음'})).not.toBeInTheDocument();
    });

    it('지도를 못 불러오면 첫 글자 카드를 그대로 둔다', async () => {
        mockedLoad.mockRejectedValue(new Error('no key'));

        render(<PoiImage title="반포한강공원" variant="card" mapX={126.9963} mapY={37.51}/>);
        await act(async () => observerCallback?.([{isIntersecting: true}]));

        expect(screen.getByRole('img', {name: '반포한강공원 이미지 없음'})).toBeInTheDocument();
    });

    it('사진이 있거나 좌표가 이상하거나 상세 화면이면 지도를 쓰지 않는다', () => {
        const {rerender} = render(<PoiImage src="https://images.example.com/a.jpg" title="북촌" variant="card" mapX={126.98} mapY={37.58}/>);
        expect(screen.queryByTestId('poi-map-thumbnail')).not.toBeInTheDocument();

        rerender(<PoiImage title="북촌" variant="card" mapX={0} mapY={0}/>);
        expect(screen.queryByTestId('poi-map-thumbnail')).not.toBeInTheDocument();

        rerender(<PoiImage title="북촌" variant="modal" mapX={126.98} mapY={37.58}/>);
        expect(screen.queryByTestId('poi-map-thumbnail')).not.toBeInTheDocument();
    });
});
