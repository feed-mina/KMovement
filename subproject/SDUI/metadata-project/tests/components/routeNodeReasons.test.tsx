import React from 'react';
import { render, screen } from '@testing-library/react';
import RouteNode from '@/components/fields/kride/atoms/RouteNode';

describe('RouteNode — 추천 이유', () => {
    it('선정 이유와 AI 설명을 구분해서 보여 준다', () => {
        render(<RouteNode id="r1" meta={{}} data={{ name: '식당', address: '서울 중구', lat: 37.5, lng: 127,
            reason: '고정 문구', selectionReason: '선택한 테마(맛집)에 맞는 곳 · 오전에 문을 여는 곳', aiReason: '촬영지 식당이라 골랐어요' }} />);
        expect(screen.getByText(/선정 이유 · 선택한 테마\(맛집\)/)).toBeInTheDocument();
        expect(screen.getByText('AI 설명 · 촬영지 식당이라 골랐어요')).toBeInTheDocument();
        expect(screen.queryByText('고정 문구')).toBeNull();
    });
    it('이유가 없으면 기존 문구를 보여 준다', () => {
        render(<RouteNode id="r2" meta={{}} data={{ name: '박물관', address: '서울', reason: '기존 이유' }} />);
        expect(screen.getByText('기존 이유')).toBeInTheDocument();
        expect(screen.queryByText(/AI 설명/)).toBeNull();
    });
});
