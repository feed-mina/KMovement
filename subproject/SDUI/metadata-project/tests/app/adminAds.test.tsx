import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import AdminAdsPage from '@/app/admin/ads/page';
import api from '@/services/axios';

let mockAuthState: { user: { role: string } | null; isLoading: boolean } = { user: { role: 'ROLE_ADMIN' }, isLoading: false };
jest.mock('@/context/AuthContext', () => ({ useAuth: () => mockAuthState }));
jest.mock('@/services/axios', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn() } }));

const ad = { slotId: 5, title: '제휴 숙소 특가', status: 'PAUSED', adType: 'BANNER', placement: 'MAIN_TOP_BANNER', body: null, cta: null,
    href: 'https://partner.example.com', imageUrl: null, advertiser: '제휴 호텔', priority: 3, startsAt: null, endsAt: null, impressions: 200, clicks: 10 };

beforeEach(() => {
    jest.clearAllMocks();
    mockAuthState = { user: { role: 'ROLE_ADMIN' }, isLoading: false };
    (api.get as jest.Mock).mockImplementation((url: string) => Promise.resolve({ data: { data:
        url.endsWith('/ads') ? [ad]
            : url.endsWith('/booking-stats') ? { total: 7, stay: 4, tour: 2, transport: 1, converted: 0 }
                : url.includes('/promotion-claims') ? [{ claimId: 9, promotionId: 1, promotionTitle: '여행 샘플', kind: 'SAMPLE', userSqno: 4, status: 'REQUESTED', claimedAt: '2026-12-01T10:00:00', processedAt: null }]
                    : [] } }));
    (api.post as jest.Mock).mockResolvedValue({ data: { data: 1 } });
});

test('광고 목록·예약 이동을 서버에서 읽고, 켜기와 새 광고 등록을 서버로 보낸다', async () => {
    render(<AdminAdsPage />);
    expect(await screen.findByText('제휴 숙소 특가')).toBeInTheDocument();
    expect(screen.getByText('5%')).toBeInTheDocument();
    expect(screen.getByText('7')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '켜기' }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/api/admin/b2b/slots/5/review', { status: 'ACTIVE' }));

    fireEvent.change(screen.getByLabelText('제목'), { target: { value: '겨울 축제' } });
    fireEvent.change(screen.getByLabelText('광고주'), { target: { value: 'KRIDE' } });
    fireEvent.change(screen.getByLabelText('링크'), { target: { value: '/view/BENEFITS' } });
    fireEvent.click(screen.getByRole('button', { name: '광고 등록' }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/api/admin/travel/ads', expect.objectContaining({
        title: '겨울 축제', advertiser: 'KRIDE', href: '/view/BENEFITS', placement: 'MAIN_TOP_BANNER', status: 'PAUSED',
    })));
});

test('샘플 신청은 승인으로 넘길 수 있고, 승인 전에는 발송 완료를 누를 수 없다', async () => {
    render(<AdminAdsPage />);
    fireEvent.click(screen.getByRole('tab', { name: '신청 처리' }));
    expect(await screen.findByText('여행 샘플')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '발송 완료' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '승인' }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/api/admin/travel/promotion-claims/9/status', { status: 'APPROVED' }));
});

test('관리자가 아니면 아무것도 부르지 않는다', () => {
    mockAuthState = { user: { role: 'ROLE_USER' }, isLoading: false };
    render(<AdminAdsPage />);
    expect(screen.getByText('관리자만 볼 수 있어요.')).toBeInTheDocument();
    expect(api.get).not.toHaveBeenCalled();
});
