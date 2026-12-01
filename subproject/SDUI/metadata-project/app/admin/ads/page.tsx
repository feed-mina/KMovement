'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import api from '@/services/axios';
import { useAuth } from '@/context/AuthContext';
import { AD_CREATIVES, AD_PLACEMENTS, type AdCreative, type AdPlacement, adLabel, isAdLive, PLACEMENT_LABEL } from '@/lib/ads/placements';
import { CLAIM_STATUS_LABEL, type ClaimStatus, type Promotion } from '@/lib/ads/promotions';
import { seoulToday } from '@/lib/travel/savedCourse';
import { clearServerAdCache, fetchServerAd } from '@/components/ads/AdSlot';

/**
 * 관리자 · 광고·프로모션 관리 (프로토타입 07). 모두 서버(V131)와 연결돼 있다.
 * - 광고: 파트너 신청 칸 + 관리자가 직접 등록한 광고(b2b_exposure_slot). 등록·켜기·끄기·반려·삭제, 노출/클릭.
 * - 자리 배치: 자리마다 지금 실제로 나오는 것(서버 광고가 있으면 그것, 없으면 KRIDE 자체 안내).
 * - 프로모션: 쿠폰·샘플(promotion) 등록·켜기·끄기·삭제, 남은 수량.
 * - 신청 처리: 받은 내역(promotion_claim). 샘플은 승인 → 발송, 또는 반려(수량 되돌림).
 */

type AdminAd = {
    slotId: number; title: string; status: string; adType: string | null; placement: AdPlacement | null; body: string | null;
    cta: string | null; href: string | null; imageUrl: string | null; advertiser: string | null; priority: number;
    startsAt: string | null; endsAt: string | null; impressions: number; clicks: number;
};
type BookingStats = { total: number; stay: number; tour: number; transport: number; converted: number };
type AdminClaim = { claimId: number; promotionId: number; promotionTitle: string; kind: 'COUPON' | 'SAMPLE'; userSqno: number; status: ClaimStatus; claimedAt: string; processedAt: string | null };
type Envelope<T> = { data: T };
type Tab = 'ads' | 'placements' | 'promotions' | 'claims';
const TABS: { id: Tab; label: string }[] = [
    { id: 'ads', label: '광고' }, { id: 'placements', label: '자리 배치' },
    { id: 'promotions', label: '프로모션' }, { id: 'claims', label: '신청 처리' },
];
const STATUS_LABEL: Record<string, string> = { PENDING: '승인 대기', ACTIVE: '켜짐', PAUSED: '꺼짐', REJECTED: '반려' };
const AD_TYPE_LABEL: Record<string, string> = { BANNER: '배너', POPUP: '팝업', COURSE: '코스 카드' };
const input = 'mt-1 w-full rounded-lg border px-3 py-2 text-sm';
const label = 'block text-xs font-semibold text-gray-600';

function unwrap<T>(payload: Envelope<T> | T): T {
    return payload && typeof payload === 'object' && 'data' in payload ? (payload as Envelope<T>).data : (payload as T);
}

async function getData<T>(url: string): Promise<T> {
    const response = await api.get<Envelope<T> | T>(url);
    return unwrap(response.data);
}

function errorText(error: unknown, fallback: string): string {
    const message = (error as { response?: { data?: { message?: string } } })?.response?.data?.message;
    return message ? `${fallback} (${message})` : fallback;
}

function rate(clicks: number, impressions: number): string {
    return impressions === 0 ? '0%' : `${Math.round((clicks * 1000) / impressions) / 10}%`;
}

function emptyAd(today: string) {
    return { title: '', adType: 'BANNER', placement: 'MAIN_TOP_BANNER' as AdPlacement, body: '', cta: '자세히 보기', href: '', advertiser: '',
        priority: 10, startsAt: today, endsAt: '', status: 'PAUSED' };
}

function emptyPromotion(today: string) {
    return { kind: 'COUPON', title: '', partnerName: '', benefit: '', howToUse: '', startsAt: today, endsAt: '', totalQty: 100, status: 'PAUSED' };
}

export default function AdminAdsPage() {
    const { user, isLoading } = useAuth();
    const isAdmin = user?.role === 'ROLE_ADMIN';
    const today = seoulToday();
    const [tab, setTab] = useState<Tab>('ads');
    const [notice, setNotice] = useState('');
    const [busy, setBusy] = useState(false);

    const [ads, setAds] = useState<AdminAd[] | null>(null);
    const [stats, setStats] = useState<BookingStats | null>(null);
    const [adsError, setAdsError] = useState(false);
    const [adForm, setAdForm] = useState(() => emptyAd(today));

    const [live, setLive] = useState<Partial<Record<AdPlacement, AdCreative | null>>>({});

    const [promotions, setPromotions] = useState<Promotion[] | null>(null);
    const [promotionForm, setPromotionForm] = useState(() => emptyPromotion(today));

    const [claims, setClaims] = useState<AdminClaim[] | null>(null);
    const [claimFilter, setClaimFilter] = useState<'' | ClaimStatus>('REQUESTED');

    const loadAds = useCallback(async () => {
        if (!isAdmin) return;
        try {
            const [list, booking] = await Promise.all([getData<AdminAd[]>('/api/admin/travel/ads'), getData<BookingStats>('/api/admin/travel/booking-stats')]);
            setAds(list ?? []);
            setStats(booking);
            setAdsError(false);
        } catch {
            setAdsError(true);
            setAds((current) => current ?? []);
        }
    }, [isAdmin]);

    const loadLive = useCallback(async () => {
        clearServerAdCache();
        const entries = await Promise.all(AD_PLACEMENTS.map(async (p) => [p, await fetchServerAd(p)] as const));
        setLive(Object.fromEntries(entries));
    }, []);

    const loadPromotions = useCallback(async () => {
        if (!isAdmin) return;
        try { setPromotions(await getData<Promotion[]>('/api/admin/travel/promotions') ?? []); } catch { setPromotions([]); setNotice('프로모션을 불러오지 못했어요.'); }
    }, [isAdmin]);

    const loadClaims = useCallback(async () => {
        if (!isAdmin) return;
        const query = claimFilter ? `?status=${claimFilter}` : '';
        try { setClaims(await getData<AdminClaim[]>(`/api/admin/travel/promotion-claims${query}`) ?? []); } catch { setClaims([]); setNotice('신청 내역을 불러오지 못했어요.'); }
    }, [isAdmin, claimFilter]);

    useEffect(() => {
        if (!isAdmin) return;
        queueMicrotask(() => {
            if (tab === 'ads') void loadAds();
            if (tab === 'placements') void loadLive();
            if (tab === 'promotions') void loadPromotions();
            if (tab === 'claims') void loadClaims();
        });
    }, [isAdmin, tab, loadAds, loadLive, loadPromotions, loadClaims]);

    const run = async (work: () => Promise<unknown>, done: string, failed: string, reload: () => Promise<void>) => {
        if (busy) return;
        setBusy(true);
        setNotice('');
        try {
            await work();
            setNotice(done);
        } catch (error) {
            setNotice(errorText(error, failed));
        } finally {
            setBusy(false);
            await reload();
        }
    };

    const setAdStatus = (ad: AdminAd, status: 'ACTIVE' | 'PAUSED' | 'REJECTED') => run(
        () => api.post(`/api/admin/b2b/slots/${ad.slotId}/review`, { status }),
        `'${ad.title}'을(를) ${STATUS_LABEL[status]}(으)로 바꿨어요.`, '상태를 바꾸지 못했어요.', loadAds);

    const deleteAd = (ad: AdminAd) => run(
        () => api.delete(`/api/admin/travel/ads/${ad.slotId}`),
        `'${ad.title}'을(를) 지웠어요. 노출 기록은 남아요.`, '지우지 못했어요.', loadAds);

    const createAd = (event: FormEvent) => {
        event.preventDefault();
        void run(() => api.post('/api/admin/travel/ads', {
            ...adForm,
            startsAt: adForm.startsAt ? `${adForm.startsAt}T00:00:00` : null,
            endsAt: adForm.endsAt ? `${adForm.endsAt}T23:59:59` : null,
        }), `'${adForm.title}' 광고를 등록했어요.`, '광고를 등록하지 못했어요.', async () => {
            await loadAds();
            setAdForm(emptyAd(today));
        });
    };

    const savePromotion = (p: Promotion, status: 'ACTIVE' | 'PAUSED') => run(
        () => api.put(`/api/admin/travel/promotions/${p.id}`, { ...p, status }),
        `'${p.title}'을(를) ${status === 'ACTIVE' ? '켰어요' : '껐어요'}.`, '바꾸지 못했어요.', loadPromotions);

    const deletePromotion = (p: Promotion) => run(
        () => api.delete(`/api/admin/travel/promotions/${p.id}`),
        `'${p.title}'을(를) 지웠어요.`, '지우지 못했어요.', loadPromotions);

    const createPromotion = (event: FormEvent) => {
        event.preventDefault();
        void run(() => api.post('/api/admin/travel/promotions', promotionForm),
            `'${promotionForm.title}' 프로모션을 등록했어요.`, '프로모션을 등록하지 못했어요.', async () => {
                await loadPromotions();
                setPromotionForm(emptyPromotion(today));
            });
    };

    const moveClaim = (c: AdminClaim, status: 'APPROVED' | 'SHIPPED' | 'REJECTED') => run(
        () => api.post(`/api/admin/travel/promotion-claims/${c.claimId}/status`, { status }),
        `신청 #${c.claimId}을(를) ${CLAIM_STATUS_LABEL[status]}(으)로 바꿨어요.`, '바꾸지 못했어요.', loadClaims);

    if (isLoading) return <main className="min-h-screen bg-[#f6f7f9] p-8"><p role="status">계정 권한을 확인하는 중…</p></main>;
    if (!isAdmin) {
        return (
            <main className="min-h-screen bg-[#f6f7f9] px-5 py-12 text-[#15171a]">
                <section className="mx-auto max-w-xl rounded-2xl bg-white p-8 text-center shadow-sm">
                    <h1 className="text-2xl font-bold">관리자만 볼 수 있어요.</h1>
                    <p className="mt-3 text-sm text-gray-600">관리자 계정으로 로그인해 주세요.</p>
                </section>
            </main>
        );
    }

    return (
        <main className="min-h-screen bg-[#f6f7f9] px-5 py-8 text-[#15171a] md:px-10">
            <div className="mx-auto max-w-6xl">
                <p className="text-sm font-bold tracking-[.16em] text-red-600">KRIDE ADMIN</p>
                <h1 className="mt-2 text-3xl font-bold">광고·프로모션 관리</h1>
                <div className="mt-5 flex flex-wrap gap-2" role="tablist" aria-label="관리 메뉴">
                    {TABS.map((t) => (
                        <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
                            className={`rounded-full px-4 py-2 text-sm font-semibold ${tab === t.id ? 'bg-red-600 text-white' : 'bg-white text-gray-700 shadow-sm'}`}>
                            {t.label}
                        </button>
                    ))}
                </div>
                {notice && <p className="mt-4 rounded-xl bg-white px-4 py-3 text-sm shadow-sm" role="status">{notice}</p>}

                {tab === 'ads' && (
                    <>
                        {stats && (
                            <section className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-5" aria-label="예약 이동">
                                {[['예약 이동', stats.total], ['숙박', stats.stay], ['관광상품', stats.tour], ['교통', stats.transport], ['예약 완료', stats.converted]].map(([name, value]) => (
                                    <div key={name as string} className="rounded-2xl bg-white p-4 shadow-sm">
                                        <p className="text-xs text-gray-500">{name}</p>
                                        <p className="mt-1 text-xl font-bold">{(value as number).toLocaleString()}</p>
                                    </div>
                                ))}
                            </section>
                        )}
                        <section className="mt-5 overflow-hidden rounded-2xl bg-white shadow-sm">
                            <div className="flex flex-wrap items-center justify-between gap-3 border-b px-6 py-5">
                                <div>
                                    <h2 className="text-lg font-bold">광고 목록</h2>
                                    <p className="mt-1 text-sm text-gray-500">파트너 신청 칸과 직접 등록한 광고예요. 켜진 광고만 화면에 나오고 노출·클릭이 기록돼요.</p>
                                </div>
                                <button type="button" className="rounded-xl border px-4 py-2 text-sm font-semibold" onClick={() => void loadAds()}>새로고침</button>
                            </div>
                            {ads === null && <p className="p-8 text-sm" role="status">불러오는 중…</p>}
                            {adsError && <div className="p-8 text-sm" role="alert">광고를 불러오지 못했어요. <button type="button" className="underline" onClick={() => void loadAds()}>다시 시도</button></div>}
                            {ads && !adsError && (ads.length === 0 ? (
                                <p className="p-10 text-center text-sm text-gray-500">아직 광고가 없어요. 아래에서 등록해 주세요.</p>
                            ) : (
                                <div className="overflow-x-auto">
                                    <table className="w-full min-w-[860px] text-left text-sm">
                                        <thead className="bg-gray-50 text-gray-500">
                                            <tr>{['광고', '자리·종류', '기간', '상태', '노출 / 클릭', 'CTR', '관리'].map((h) => <th key={h} className="px-4 py-3">{h}</th>)}</tr>
                                        </thead>
                                        <tbody>
                                            {ads.map((ad) => (
                                                <tr key={ad.slotId} className="border-t align-top">
                                                    <td className="px-4 py-3 font-semibold">{ad.title}<div className="text-xs font-normal text-gray-400">#{ad.slotId} · {ad.advertiser ?? '-'} · {ad.href ?? '링크 없음'}</div></td>
                                                    <td className="px-4 py-3">{ad.placement ? PLACEMENT_LABEL[ad.placement] : '자리 미지정'}<div className="text-xs text-gray-400">{ad.adType ? AD_TYPE_LABEL[ad.adType] : '-'} · 우선순위 {ad.priority}</div></td>
                                                    <td className="px-4 py-3 text-xs">{ad.startsAt || ad.endsAt ? `${ad.startsAt?.slice(0, 10) ?? ''} ~ ${ad.endsAt?.slice(0, 10) ?? ''}` : '제한 없음'}</td>
                                                    <td className="px-4 py-3">{STATUS_LABEL[ad.status] ?? ad.status}</td>
                                                    <td className="px-4 py-3">{ad.impressions.toLocaleString()} / {ad.clicks.toLocaleString()}</td>
                                                    <td className="px-4 py-3">{rate(ad.clicks, ad.impressions)}</td>
                                                    <td className="px-4 py-3">
                                                        <div className="flex flex-wrap gap-1.5">
                                                            <button type="button" disabled={busy || ad.status === 'ACTIVE'} onClick={() => void setAdStatus(ad, 'ACTIVE')} className="rounded-lg bg-red-600 px-2.5 py-1 text-xs font-bold text-white disabled:opacity-40">켜기</button>
                                                            <button type="button" disabled={busy || ad.status === 'PAUSED'} onClick={() => void setAdStatus(ad, 'PAUSED')} className="rounded-lg border px-2.5 py-1 text-xs font-bold disabled:opacity-40">끄기</button>
                                                            <button type="button" disabled={busy || ad.status === 'REJECTED'} onClick={() => void setAdStatus(ad, 'REJECTED')} className="rounded-lg border px-2.5 py-1 text-xs font-bold text-gray-500 disabled:opacity-40">반려</button>
                                                            <button type="button" disabled={busy} onClick={() => void deleteAd(ad)} className="rounded-lg border px-2.5 py-1 text-xs font-bold text-gray-500 disabled:opacity-40">삭제</button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            ))}
                        </section>

                        <form className="mt-5 rounded-2xl bg-white p-6 shadow-sm" onSubmit={createAd} aria-label="광고 등록">
                            <h2 className="text-lg font-bold">광고 직접 등록</h2>
                            <p className="mt-1 text-sm text-gray-500">광고주를 “KRIDE”로 적으면 “KRIDE 추천”, 그 밖에는 “광고” 글자가 붙어요. 링크는 https:// 주소나 /로 시작하는 사이트 안 주소만 돼요.</p>
                            <div className="mt-4 grid gap-3 md:grid-cols-3">
                                <label className={label}>제목<input className={input} required maxLength={120} value={adForm.title} onChange={(e) => setAdForm({ ...adForm, title: e.target.value })} /></label>
                                <label className={label}>광고주<input className={input} required maxLength={120} value={adForm.advertiser} onChange={(e) => setAdForm({ ...adForm, advertiser: e.target.value })} /></label>
                                <label className={label}>링크<input className={input} required maxLength={500} placeholder="https://… 또는 /view/…" value={adForm.href} onChange={(e) => setAdForm({ ...adForm, href: e.target.value })} /></label>
                                <label className={label}>자리
                                    <select className={input} value={adForm.placement} onChange={(e) => setAdForm({ ...adForm, placement: e.target.value as AdPlacement, adType: e.target.value === 'MAIN_POPUP' ? 'POPUP' : adForm.adType === 'POPUP' ? 'BANNER' : adForm.adType })}>
                                        {AD_PLACEMENTS.map((p) => <option key={p} value={p}>{PLACEMENT_LABEL[p]}</option>)}
                                    </select>
                                </label>
                                <label className={label}>종류
                                    <select className={input} value={adForm.adType} onChange={(e) => setAdForm({ ...adForm, adType: e.target.value })}>
                                        {Object.entries(AD_TYPE_LABEL).map(([v, n]) => <option key={v} value={v}>{n}</option>)}
                                    </select>
                                </label>
                                <label className={label}>우선순위(0~100, 클수록 먼저)<input className={input} type="number" min={0} max={100} value={adForm.priority} onChange={(e) => setAdForm({ ...adForm, priority: Number(e.target.value) })} /></label>
                                <label className={`${label} md:col-span-2`}>본문<input className={input} maxLength={300} value={adForm.body} onChange={(e) => setAdForm({ ...adForm, body: e.target.value })} /></label>
                                <label className={label}>버튼 글자<input className={input} maxLength={40} value={adForm.cta} onChange={(e) => setAdForm({ ...adForm, cta: e.target.value })} /></label>
                                <label className={label}>시작일<input className={input} type="date" value={adForm.startsAt} onChange={(e) => setAdForm({ ...adForm, startsAt: e.target.value })} /></label>
                                <label className={label}>종료일(비우면 제한 없음)<input className={input} type="date" value={adForm.endsAt} onChange={(e) => setAdForm({ ...adForm, endsAt: e.target.value })} /></label>
                                <label className={label}>등록 후 상태
                                    <select className={input} value={adForm.status} onChange={(e) => setAdForm({ ...adForm, status: e.target.value })}>
                                        <option value="PAUSED">꺼 둔 채 등록</option><option value="ACTIVE">바로 켜기</option>
                                    </select>
                                </label>
                            </div>
                            <button type="submit" disabled={busy} className="mt-4 rounded-xl bg-red-600 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-40">광고 등록</button>
                        </form>
                    </>
                )}

                {tab === 'placements' && (
                    <section className="mt-5 overflow-hidden rounded-2xl bg-white shadow-sm">
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-6 py-5">
                            <div>
                                <h2 className="text-lg font-bold">자리 배치</h2>
                                <p className="mt-1 text-sm text-gray-500">자리마다 한 번에 1개만 나와요. 켜진 서버 광고가 있으면 그것, 없으면 KRIDE 자체 안내가 나와요.</p>
                            </div>
                            <button type="button" className="rounded-xl border px-4 py-2 text-sm font-semibold" onClick={() => void loadLive()}>새로고침</button>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[720px] text-left text-sm">
                                <thead className="bg-gray-50 text-gray-500">
                                    <tr>{['자리', '지금 나오는 것', '표시', '출처'].map((h) => <th key={h} className="px-6 py-3">{h}</th>)}</tr>
                                </thead>
                                <tbody>
                                    {AD_PLACEMENTS.map((placement) => {
                                        const server = live[placement];
                                        const house = AD_CREATIVES.find((ad) => ad.placement === placement && isAdLive(ad, today));
                                        const shown = server ?? house;
                                        return (
                                            <tr key={placement} className="border-t">
                                                <td className="px-6 py-4 font-semibold">{PLACEMENT_LABEL[placement]}</td>
                                                <td className="px-6 py-4">{shown ? <>{shown.title}<div className="text-xs text-gray-400">{shown.href}</div></> : <span className="text-gray-400">비어 있음</span>}</td>
                                                <td className="px-6 py-4">{shown ? adLabel(shown) : '-'}</td>
                                                <td className="px-6 py-4">{live[placement] === undefined ? '확인 중…' : server ? `서버 광고 #${server.slotId}` : house ? '자체 안내' : '-'}</td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </section>
                )}

                {tab === 'promotions' && (
                    <>
                        <section className="mt-5 overflow-hidden rounded-2xl bg-white shadow-sm">
                            <div className="border-b px-6 py-5">
                                <h2 className="text-lg font-bold">쿠폰·샘플 프로모션</h2>
                                <p className="mt-1 text-sm text-gray-500">켜져 있고 기간 안인 것만 혜택함에 나와요. 한 사람이 프로모션마다 한 번 받을 수 있어요.</p>
                            </div>
                            {promotions === null ? <p className="p-8 text-sm" role="status">불러오는 중…</p> : promotions.length === 0 ? (
                                <p className="p-10 text-center text-sm text-gray-500">등록된 프로모션이 없어요. 아래에서 첫 프로모션을 등록하면 혜택함에 나와요.</p>
                            ) : (
                                <div className="overflow-x-auto">
                                    <table className="w-full min-w-[760px] text-left text-sm">
                                        <thead className="bg-gray-50 text-gray-500">
                                            <tr>{['프로모션', '종류', '기간', '수량(남은/총)', '상태', '관리'].map((h) => <th key={h} className="px-4 py-3">{h}</th>)}</tr>
                                        </thead>
                                        <tbody>
                                            {promotions.map((p) => (
                                                <tr key={p.id} className="border-t">
                                                    <td className="px-4 py-3 font-semibold">{p.title}<div className="text-xs font-normal text-gray-400">{p.partnerName} · {p.benefit}</div></td>
                                                    <td className="px-4 py-3">{p.kind === 'COUPON' ? '쿠폰' : '샘플'}</td>
                                                    <td className="px-4 py-3 text-xs">{p.startsAt} ~ {p.endsAt}</td>
                                                    <td className="px-4 py-3">{p.remainingQty} / {p.totalQty}</td>
                                                    <td className="px-4 py-3">{p.status === 'ACTIVE' ? '켜짐' : '꺼짐'}</td>
                                                    <td className="px-4 py-3">
                                                        <div className="flex flex-wrap gap-1.5">
                                                            <button type="button" disabled={busy || p.status === 'ACTIVE'} onClick={() => void savePromotion(p, 'ACTIVE')} className="rounded-lg bg-red-600 px-2.5 py-1 text-xs font-bold text-white disabled:opacity-40">켜기</button>
                                                            <button type="button" disabled={busy || p.status === 'PAUSED'} onClick={() => void savePromotion(p, 'PAUSED')} className="rounded-lg border px-2.5 py-1 text-xs font-bold disabled:opacity-40">끄기</button>
                                                            <button type="button" disabled={busy} onClick={() => void deletePromotion(p)} className="rounded-lg border px-2.5 py-1 text-xs font-bold text-gray-500 disabled:opacity-40">삭제</button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </section>
                        <form className="mt-5 rounded-2xl bg-white p-6 shadow-sm" onSubmit={createPromotion} aria-label="프로모션 등록">
                            <h2 className="text-lg font-bold">프로모션 등록</h2>
                            <div className="mt-4 grid gap-3 md:grid-cols-3">
                                <label className={label}>종류
                                    <select className={input} value={promotionForm.kind} onChange={(e) => setPromotionForm({ ...promotionForm, kind: e.target.value })}>
                                        <option value="COUPON">쿠폰(바로 발급)</option><option value="SAMPLE">샘플(관리자 승인 후 발송)</option>
                                    </select>
                                </label>
                                <label className={label}>이름<input className={input} required maxLength={120} value={promotionForm.title} onChange={(e) => setPromotionForm({ ...promotionForm, title: e.target.value })} /></label>
                                <label className={label}>제휴처<input className={input} required maxLength={120} value={promotionForm.partnerName} onChange={(e) => setPromotionForm({ ...promotionForm, partnerName: e.target.value })} /></label>
                                <label className={label}>혜택(예: 10%, 음료 1잔)<input className={input} required maxLength={40} value={promotionForm.benefit} onChange={(e) => setPromotionForm({ ...promotionForm, benefit: e.target.value })} /></label>
                                <label className={`${label} md:col-span-2`}>사용 방법<input className={input} maxLength={300} value={promotionForm.howToUse} onChange={(e) => setPromotionForm({ ...promotionForm, howToUse: e.target.value })} /></label>
                                <label className={label}>시작일<input className={input} type="date" required value={promotionForm.startsAt} onChange={(e) => setPromotionForm({ ...promotionForm, startsAt: e.target.value })} /></label>
                                <label className={label}>종료일<input className={input} type="date" required value={promotionForm.endsAt} onChange={(e) => setPromotionForm({ ...promotionForm, endsAt: e.target.value })} /></label>
                                <label className={label}>총 수량<input className={input} type="number" min={1} max={100000} required value={promotionForm.totalQty} onChange={(e) => setPromotionForm({ ...promotionForm, totalQty: Number(e.target.value) })} /></label>
                                <label className={label}>등록 후 상태
                                    <select className={input} value={promotionForm.status} onChange={(e) => setPromotionForm({ ...promotionForm, status: e.target.value })}>
                                        <option value="PAUSED">꺼 둔 채 등록</option><option value="ACTIVE">바로 켜기</option>
                                    </select>
                                </label>
                            </div>
                            <button type="submit" disabled={busy} className="mt-4 rounded-xl bg-red-600 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-40">프로모션 등록</button>
                        </form>
                    </>
                )}

                {tab === 'claims' && (
                    <section className="mt-5 overflow-hidden rounded-2xl bg-white shadow-sm">
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-6 py-5">
                            <div>
                                <h2 className="text-lg font-bold">신청 처리</h2>
                                <p className="mt-1 text-sm text-gray-500">샘플은 신청 확인 → 승인 → 발송 순서로 바꿔요. 반려하면 수량 1개가 돌아가요. 쿠폰은 사용자가 매장에서 직접 사용 표시해요.</p>
                            </div>
                            <label className="text-sm">보기
                                <select className="ml-2 rounded-lg border px-2 py-1.5 text-sm" value={claimFilter} onChange={(e) => setClaimFilter(e.target.value as '' | ClaimStatus)}>
                                    <option value="">전체</option>
                                    {(Object.keys(CLAIM_STATUS_LABEL) as ClaimStatus[]).map((s) => <option key={s} value={s}>{CLAIM_STATUS_LABEL[s]}</option>)}
                                </select>
                            </label>
                        </div>
                        {claims === null ? <p className="p-8 text-sm" role="status">불러오는 중…</p> : claims.length === 0 ? (
                            <p className="p-10 text-center text-sm text-gray-500">이 상태의 신청이 없어요.</p>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full min-w-[720px] text-left text-sm">
                                    <thead className="bg-gray-50 text-gray-500">
                                        <tr>{['신청', '프로모션', '회원', '받은 시각', '상태', '처리'].map((h) => <th key={h} className="px-4 py-3">{h}</th>)}</tr>
                                    </thead>
                                    <tbody>
                                        {claims.map((c) => (
                                            <tr key={c.claimId} className="border-t">
                                                <td className="px-4 py-3">#{c.claimId}</td>
                                                <td className="px-4 py-3 font-semibold">{c.promotionTitle}<div className="text-xs font-normal text-gray-400">{c.kind === 'COUPON' ? '쿠폰' : '샘플'}</div></td>
                                                <td className="px-4 py-3">회원 {c.userSqno}</td>
                                                <td className="px-4 py-3 text-xs">{c.claimedAt.replace('T', ' ').slice(0, 16)}</td>
                                                <td className="px-4 py-3">{CLAIM_STATUS_LABEL[c.status]}</td>
                                                <td className="px-4 py-3">
                                                    {c.kind === 'SAMPLE' ? (
                                                        <div className="flex flex-wrap gap-1.5">
                                                            <button type="button" disabled={busy || c.status !== 'REQUESTED'} onClick={() => void moveClaim(c, 'APPROVED')} className="rounded-lg bg-red-600 px-2.5 py-1 text-xs font-bold text-white disabled:opacity-40">승인</button>
                                                            <button type="button" disabled={busy || c.status !== 'APPROVED'} onClick={() => void moveClaim(c, 'SHIPPED')} className="rounded-lg border px-2.5 py-1 text-xs font-bold disabled:opacity-40">발송 완료</button>
                                                            <button type="button" disabled={busy || !['REQUESTED', 'APPROVED'].includes(c.status)} onClick={() => void moveClaim(c, 'REJECTED')} className="rounded-lg border px-2.5 py-1 text-xs font-bold text-gray-500 disabled:opacity-40">반려</button>
                                                        </div>
                                                    ) : <span className="text-xs text-gray-400">사용자 표시</span>}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </section>
                )}
            </div>
        </main>
    );
}
