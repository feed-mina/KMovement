import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import FocusFooterBar from '@/components/layout/FocusFooterBar';

const push = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

describe('FocusFooterBar', () => {
    beforeEach(() => push.mockClear());

    it('홈 버튼만 보이고 커뮤니티·시간 설정은 우선 숨긴다(display:none)', () => {
        render(<FocusFooterBar />);
        expect(screen.getByRole('button', { name: /홈/ })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /커뮤니티/ })).toBeNull();
        expect(screen.queryByRole('button', { name: /시간 설정/ })).toBeNull();
        const hidden = document.querySelectorAll('button[hidden].kride-entry-hidden');
        expect(hidden).toHaveLength(2);
        expect(Array.from(hidden).map((b) => b.textContent)).toEqual(['💬커뮤니티', '⏰시간 설정']);
    });

    it('홈 버튼은 그대로 이동한다', () => {
        render(<FocusFooterBar />);
        fireEvent.click(screen.getByRole('button', { name: /홈/ }));
        expect(push).toHaveBeenCalledWith('/');
    });
});
