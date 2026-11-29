import React from 'react';
import { render, screen } from '@testing-library/react';
import RouteNode from '@/components/fields/kride/atoms/RouteNode';

/** 공공데이터 영업시간만 있는 장소는 방문 전 확인이 필요하고, 방문비는 아직 모른다. */
describe('RouteNode — 확인 필요 장소', () => {
    it('확인 필요 표시를 붙이고 방문비를 0원 대신 확인 필요로 보여 준다', () => {
        render(<RouteNode id="u1" meta={{}} data={{ name: '카페', address: '서울 성동구', lat: 37.5, lng: 127.0,
            visitStatus: 'unverified', visitTime: '10:00–12:00', visitCostKrw: null }} />);
        expect(screen.getByText('영업시간·방문비 확인 필요')).toBeInTheDocument();
        expect(screen.getByText(/1인 방문비 확인 필요/)).toBeInTheDocument();
        expect(screen.queryByText(/0원/)).toBeNull();
    });

    it('검수된 장소는 표시 없이 방문비 금액을 보여 준다', () => {
        render(<RouteNode id="v1" meta={{}} data={{ name: '박물관', address: '서울 종로구', lat: 37.5, lng: 127.0,
            visitStatus: 'verified', visitTime: '10:00–12:00', visitCostKrw: 3000 }} />);
        expect(screen.queryByText('영업시간·방문비 확인 필요')).toBeNull();
        expect(screen.getByText(/1인 방문비 3,000원/)).toBeInTheDocument();
    });
});
