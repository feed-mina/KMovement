import api from '@/services/axios';

/**
 * 관리자 화면 "공연 확인"(/admin/shows)이 서버와 주고받는 값과 요청.
 * 서버 쪽: SDUI-server domain/kpop/show/controller/AdminShowController.java
 */
export interface SaleOpen { label: string; date: string; time: string }

/** 공연 한 회. eventId 가 있으면 이미 공개 표에 있는 줄이다. */
export interface FormRound { eventId: number | null; date: string; time: string | null }

export type SourceCode = 'OFFICIAL' | 'SELLER' | 'PUBLIC' | 'REFERENCE';

/** 공연 하나의 공개할 값. 모르는 값은 null 이고 화면은 "확인 중"이라고 적는다. */
export interface ShowForm {
    artistId: number | null;
    title: string;
    titleEn: string | null;
    kind: string | null;
    actKo: string | null;
    actEn: string | null;
    actNote: string | null;
    region: string | null;
    venue: string | null;
    venueAddress: string | null;
    venueLat: number | null;
    venueLng: number | null;
    priceMin: number | null;
    priceMax: number | null;
    priceText: string | null;
    ageLimit: string | null;
    ticketSeller: string | null;
    ticketUrl: string | null;
    ticketUrlGlobal: string | null;
    saleOpens: SaleOpen[];
    sourceKind: SourceCode | null;
    officialUrl: string | null;
    checkedOn: string | null;
    rounds: FormRound[];
}

/** 지금 공개된 값과 KOPIS 값이 다른 항목 하나. blank 는 공개된 값이 비어 있다는 뜻, takeable 이 아니면 보여 주기만 한다. */
export interface Diff { key: string; label: string; now: string; kopis: string; note: string | null; blank: boolean; takeable: boolean }

export type ShowStatus = 'UNMATCHED' | 'NEW' | 'APPROVED' | 'CHANGED' | 'REJECTED' | 'MERGED' | 'HIDDEN';

/** 화면의 카드 하나. now 는 지금 공개된 값(없으면 null), kopis 는 KOPIS 값으로 채운 것이다. */
export interface ShowItem {
    id: number;
    kopisId: string;
    tab: 'new' | 'changed' | 'unsure' | 'find';
    status: ShowStatus;
    match: 'SURE' | 'UNSURE' | 'NAME_ONLY' | 'NONE';
    reason: string | null;
    version: string;
    title: string;
    startsOn: string;
    endsOn: string;
    artistName: string | null;
    kopisUrl: string;
    /** 공개된 공연과 이미 이어져 있는지. */
    linked: boolean;
    now: ShowForm | null;
    kopis: ShowForm;
    diffs: Diff[];
    notes: string[];
    twins: Array<{ id: number; title: string; startsOn: string; endsOn: string; status: ShowStatus }>;
}

export interface Run {
    id: number;
    status: 'RUNNING' | 'DONE' | 'PARTIAL' | 'FAILED';
    startedAt: string;
    finishedAt: string | null;
    listed: number;
    detailed: number;
    waiting: number;
    message: string | null;
}

export interface Artist { id: number; name: string }

export interface Overview { keyReady: boolean; running: Run | null; lastRun: Run | null; waitingDetails: number; items: ShowItem[]; artists: Artist[] }

export type AliasKind = 'TEAM' | 'UNIT' | 'MEMBER' | 'REAL';
export interface Alias { id: number; artistId: number; artistName: string; kind: AliasKind; actKo: string; name: string; weak: boolean }

const BASE = '/api/admin/shows';
/**
 * 실패한 까닭을 화면 안에 적으려고 실패도 답으로 받는다. 그대로 두면 공용 요청 도구가 실패마다 알림창을 띄운다.
 * 로그인이 끝난 401 만은 공용 도구가 다시 로그인하게 둔다.
 */
const quiet = { validateStatus: (status: number) => status !== 401 };

async function answer<T>(request: Promise<{ status: number; data?: { data?: T; message?: string } }>): Promise<T> {
    const response = await request.catch(() => null);
    if (!response) throw new Error('서버에 닿지 못했어요. 잠시 뒤에 다시 해 주세요.');
    if (response.status < 200 || response.status > 299) throw new Error(response.data?.message || '서버가 답하지 못했어요. 잠시 뒤에 다시 해 주세요.');
    return response.data?.data as T;
}

const decide = (id: number, what: string, body: object = {}) => answer<null>(api.post(`${BASE}/${id}/${what}`, body, quiet));

export const adminShowService = {
    overview: () => answer<Overview>(api.get(BASE, quiet)),
    latestRun: () => answer<Run | null>(api.get(`${BASE}/run`, quiet)),
    fetchNow: () => answer<Run | null>(api.post(`${BASE}/fetch`, {}, quiet)),
    find: (words: string) => answer<ShowItem[]>(api.get(`${BASE}/find`, { ...quiet, params: { q: words } })),
    /** 보낸 값 그대로 공개한다. version 은 화면에서 본 KOPIS 값의 표시라서, 그 사이에 바뀌었으면 서버가 거절한다. */
    publish: (id: number, version: string, form: ShowForm) => decide(id, 'publish', { version, form }),
    keep: (id: number, version: string) => decide(id, 'keep', { version }),
    reject: (id: number) => decide(id, 'reject'),
    merge: (id: number, into: number) => decide(id, 'merge', { into }),
    hide: (id: number) => decide(id, 'hide'),
    show: (id: number) => decide(id, 'show'),
    restore: (id: number) => decide(id, 'restore'),
    aliases: () => answer<Alias[]>(api.get(`${BASE}/aliases`, quiet)),
    addAlias: (alias: { artistId: number; kind: AliasKind; act: string; name: string; weak: boolean }) => answer<null>(api.post(`${BASE}/aliases`, alias, quiet)),
    deleteAlias: (id: number) => answer<null>(api.delete(`${BASE}/aliases/${id}`, quiet)),
};
