'use client';

import { useCallback, useEffect, useState } from 'react';
import api from '@/services/axios';
import { useAuth } from '@/context/AuthContext';
import { AD_CREATIVES, AD_PLACEMENTS, adLabel, isAdLive, PLACEMENT_LABEL } from '@/lib/ads/placements';
import { PROMOTIONS } from '@/lib/ads/promotions';
import { seoulToday } from '@/lib/travel/savedCourse';

/**
 * 관리자 · 광고·프로모션 관리 (프로토타입 07).
 * - 광고 탭: 제휴 노출 칸(b2b_exposure_slot) 목록·노출/클릭과 켜기(ACTIVE)·끄기(PAUSED)·반려(REJECTED). 실제 서버 연결.
 * - 자리 배치 탭: 메인·탐색·상세·코스 자리에 지금 나오는 안내/광고 (코드 설정 lib/ads/placements.ts).
 * - 프로모션·신청 처리 탭: 서버 표(promotion, promotion_claim)가 생기면 여기서 등록·처리한다.
 */

type Slot = { slotId: number; title: string; status: string; impressions: number; clicks: number; conversions: number; ctr: number };
type Dashboard = { impressions: number; clicks: number; conversions: number; ctr: number; slots: Slot[] };
type Envelope<T> = { data: T };
type Tab = 'ads' | 'placements' | 'promotions' | 'claims';
const TABS: { id: Tab; label: string }[] = [
    { id: 'ads', label: '광고' }, { id: 'placements', label: '자리 배치' },
    { id: 'promotions', label: '프로모션' }, { id: 'claims', label: '신청 처리' },
];
const STATUS_LABEL: Record<string, string> = { PENDING: '승인 대기', ACTIVE: '켜짐', PAUSED: '꺼짐', REJECTED: '반려' };

function unwrap<T>(payload: Envelope<T> | T): T {
    return payload && typeof payload === 'object' && 'data' in payload ? (payload as Envelope<T>).data : (payload as T);
}

export default function AdminAdsPage() {
    const { user, isLoading } = useAuth();
    const isAdmin = user?.role === 'ROLE_ADMIN';
    const [tab, setTab] = useState<Tab>('ads');
    const [data, setData] = useState<Dashboard | null>(null);
    const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
    const [busy, setBusy] = useState<number | null>(null);
    const [notice, setNotice] = useState('');
    const today = seoulToday();

    const load = useCallback(async () => {
        if (!isAdmin) return;
        setState('loading');
        try {
            const response = await api.get<Envelope<Dashboard> | Dashboard>('/api/admin/b2b/dashboard');
            const next = unwrap(response.data);
            if (!next || !Array.isArray(next.slots)) throw new Error('invalid');
            setData(next);
            setState('ready');
        } catch {
            setData(null);
            setState('error');
        }
    }, [isAdmin]);

    useEffect(() => { void load(); }, [load]);

    const review = async (slot: Slot, status: 'ACTIVE' | 'PAUSED' | 'REJECTED') => {
        if (busy !== null) return;
        setBusy(slot.slotId);
        setNotice('');
        try {
            await api.post(`/api/admin/b2b/slots/${slot.slotId}/review`, { status });
            setData((current) => current && { ...current, slots: current.slots.map((s) => (s.slotId === slot.slotId ? { ...s, status } : s)) });
            setNotice(`'${slot.title}'을(를) ${STATUS_LABEL[status]}(으)로 바꿨어요.`);
        } catch {
            setNotice('상태를 바꾸지 못했어요. 잠시 후 다시 시도해 주세요.');
        } finally {
            setBusy(null);
        }
    };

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
                    <section className="mt-5 overflow-hidden rounded-2xl bg-white shadow-sm">
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-6 py-5">
                            <div>
                                <h2 className="text-lg font-bold">제휴 광고 칸</h2>
                                <p className="mt-1 text-sm text-gray-500">파트너가 신청한 칸을 켜고 끄고 반려해요. 켜진 칸만 노출·클릭이 기록돼요.</p>
                            </div>
                            <button type="button" className="rounded-xl border px-4 py-2 text-sm font-semibold" onClick={() => void load()}>새로고침</button>
                        </div>
                        {state === 'loading' && <p className="p-8 text-sm" role="status">불러오는 중…</p>}
                        {state === 'error' && (
                            <div className="p-8 text-sm" role="alert">광고 칸을 불러오지 못했어요. <button type="button" className="underline" onClick={() => void load()}>다시 시도</button></div>
                        )}
                        {state === 'ready' && data && (data.slots.length === 0 ? (
                            <p className="p-10 text-center text-sm text-gray-500">아직 신청된 제휴 광고 칸이 없어요.</p>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full min-w-[720px] text-left text-sm">
                                    <thead className="bg-gray-50 text-gray-500">
                                        <tr>{['광고', '상태', '노출 / 클릭', 'CTR', '켜기·끄기'].map((h) => <th key={h} className="px-6 py-3">{h}</th>)}</tr>
                                    </thead>
                                    <tbody>
                                        {data.slots.map((slot) => (
                                            <tr key={slot.slotId} className="border-t">
                                                <td className="px-6 py-4 font-semibold">{slot.title}<span className="ml-2 text-xs text-gray-400">#{slot.slotId}</span></td>
                                                <td className="px-6 py-4">{STATUS_LABEL[slot.status] ?? slot.status}</td>
                                                <td className="px-6 py-4">{slot.impressions.toLocaleString()} / {slot.clicks.toLocaleString()}</td>
                                                <td className="px-6 py-4">{slot.ctr}%</td>
                                                <td className="px-6 py-4">
                                                    <div className="flex flex-wrap gap-2">
                                                        <button type="button" disabled={busy !== null || slot.status === 'ACTIVE'} onClick={() => void review(slot, 'ACTIVE')} className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-40">켜기</button>
                                                        <button type="button" disabled={busy !== null || slot.status === 'PAUSED'} onClick={() => void review(slot, 'PAUSED')} className="rounded-lg border px-3 py-1.5 text-xs font-bold disabled:opacity-40">끄기</button>
                                                        <button type="button" disabled={busy !== null || slot.status === 'REJECTED'} onClick={() => void review(slot, 'REJECTED')} className="rounded-lg border px-3 py-1.5 text-xs font-bold text-gray-500 disabled:opacity-40">반려</button>
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        ))}
                        <p className="border-t px-6 py-4 text-xs text-gray-500">
                            광고 종류·자리·그림·기간을 화면에서 등록하는 기능은 서버 표 확장(b2b_exposure_slot에 종류·자리·그림 칸 추가) 뒤에 열려요. 지금은 승인된 칸의 연결 번호를 자리 배치에 넣어 노출해요.
                        </p>
                    </section>
                )}

                {tab === 'placements' && (
                    <section className="mt-5 overflow-hidden rounded-2xl bg-white shadow-sm">
                        <div className="border-b px-6 py-5">
                            <h2 className="text-lg font-bold">자리 배치</h2>
                            <p className="mt-1 text-sm text-gray-500">자리마다 한 번에 1개만 나와요. 모든 칸에 “광고” 또는 “KRIDE 추천” 글자가 붙어요.</p>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[720px] text-left text-sm">
                                <thead className="bg-gray-50 text-gray-500">
                                    <tr>{['자리', '지금 나오는 것', '표시', '기간', '상태'].map((h) => <th key={h} className="px-6 py-3">{h}</th>)}</tr>
                                </thead>
                                <tbody>
                                    {AD_PLACEMENTS.map((placement) => {
                                        const ads = AD_CREATIVES.filter((ad) => ad.placement === placement);
                                        if (ads.length === 0) {
                                            return <tr key={placement} className="border-t"><td className="px-6 py-4 font-semibold">{PLACEMENT_LABEL[placement]}</td><td className="px-6 py-4 text-gray-400" colSpan={4}>비어 있음</td></tr>;
                                        }
                                        return ads.map((ad) => (
                                            <tr key={ad.id} className="border-t">
                                                <td className="px-6 py-4 font-semibold">{PLACEMENT_LABEL[placement]}</td>
                                                <td className="px-6 py-4">{ad.title}<div className="text-xs text-gray-400">{ad.href}</div></td>
                                                <td className="px-6 py-4">{adLabel(ad)}</td>
                                                <td className="px-6 py-4">{ad.startsAt || ad.endsAt ? `${ad.startsAt ?? ''}~${ad.endsAt ?? ''}` : '제한 없음'}</td>
                                                <td className="px-6 py-4">{isAdLive(ad, today) ? '켜짐' : '꺼짐'}</td>
                                            </tr>
                                        ));
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </section>
                )}

                {tab === 'promotions' && (
                    <section className="mt-5 rounded-2xl bg-white p-6 shadow-sm">
                        <h2 className="text-lg font-bold">쿠폰·샘플 프로모션</h2>
                        {PROMOTIONS.length === 0 ? (
                            <p className="mt-3 text-sm text-gray-500">등록된 프로모션이 없어요. 첫 프로모션(이름·기간·수량)을 정하면 혜택함에 나와요.</p>
                        ) : (
                            <ul className="mt-3 space-y-2 text-sm">
                                {PROMOTIONS.map((p) => <li key={p.id} className="rounded-xl border px-4 py-3"><b>{p.title}</b> · {p.kind === 'COUPON' ? '쿠폰' : '샘플'} · {p.startsAt}~{p.endsAt} · 총 {p.totalQty}개</li>)}
                            </ul>
                        )}
                        <p className="mt-4 text-xs text-gray-500">화면에서 등록·수정하는 기능과 남은 수량 관리는 서버 표(promotion) 생성 뒤에 열려요.</p>
                    </section>
                )}

                {tab === 'claims' && (
                    <section className="mt-5 rounded-2xl bg-white p-6 shadow-sm">
                        <h2 className="text-lg font-bold">신청 처리</h2>
                        <p className="mt-3 text-sm text-gray-500">사용자의 쿠폰 발급·사용과 샘플 신청 내역은 서버 표(promotion_claim)가 생기면 여기서 “확인 중 → 사용 확인/발송 완료”로 바꿔요. 지금은 사용자 브라우저에만 남아 관리자 화면에서 볼 수 없어요.</p>
                    </section>
                )}
            </div>
        </main>
    );
}
