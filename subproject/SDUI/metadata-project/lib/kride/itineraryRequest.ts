/** Shared request contract for the quick planner and onboarding result screen. */
export type ItineraryErrorKind = 'no-route' | 'budget' | 'no-open-slot' | 'catalog-changed' | 'server' | 'timeout' | 'offline' | 'network' | 'login' | 'forbidden' | 'consent' | 'unsupported' | 'validation' | 'limit' | 'upstream' | 'unavailable' | 'candidates' | 'unknown';

export class ItineraryRequestError extends Error {
    constructor(public kind: ItineraryErrorKind, public status?: number, public detail?: string) {
        super(kind);
    }
}

const DURATIONS: Record<string, string> = { day: '당일치기', onenight: '1박2일', twonight: '2박3일' };
export interface ItineraryRequest {
    duration: string;
    artists: string[];
    artistIds: number[];
    visitDate?: string;
    regions: string[];
    purposes: string[];
    budget: Record<string, unknown>;
    responseLocale: 'ko' | 'en' | 'ja';
    acknowledgeUnverifiedConditions: boolean;
}

function names(value: unknown, limit: number): string[] {
    if (value === undefined) return [];
    if (!Array.isArray(value) || value.length > limit) throw new ItineraryRequestError('validation');
    return value.map(item => {
        const name = typeof item === 'string' ? item : item?.name;
        if (typeof name !== 'string' || !name.trim() || name.length > 100) throw new ItineraryRequestError('validation');
        return name;
    });
}

export function buildItineraryRequest(form: Record<string, unknown>): ItineraryRequest {
    const rawDuration = form.duration ?? 'day';
    if (typeof rawDuration !== 'string') throw new ItineraryRequestError('validation');
    const locale = form.responseLocale ?? 'ko';
    if (locale !== 'ko' && locale !== 'en' && locale !== 'ja') throw new ItineraryRequestError('validation');
    let budget = form.budget ?? { min: 0, max: 2000000 };
    if (Array.isArray(budget)) {
        if (budget.length !== 2) throw new ItineraryRequestError('validation');
        budget = { min: budget[0], max: budget[1] };
    }
    if (!budget || typeof budget !== 'object') throw new ItineraryRequestError('validation');
    const selected = form.selectedArtists ?? form.artists ?? [];
    const rawIds = form.artistIds ?? (Array.isArray(selected) ? selected.map(item => typeof item === 'object' && item !== null ? item.artistId : undefined) : []);
    const artistIds = Array.isArray(rawIds) ? rawIds.filter((id): id is number => Number.isSafeInteger(id) && id > 0) : [];
    return {
        artistIds,
        visitDate: typeof form.visitDate === 'string' ? form.visitDate : undefined,
        duration: DURATIONS[rawDuration] ?? rawDuration,
        artists: names(form.selectedArtists ?? form.artists, 5),
        regions: names(form.selectedRegions ?? form.regions, 3),
        purposes: names(form.purposes, 5),
        budget: budget as Record<string, unknown>,
        responseLocale: locale,
        acknowledgeUnverifiedConditions: form.acknowledgeUnverifiedConditions === true,
    };
}

/** Match server policy without removing budget/artist preferences to bypass consent. */
export function validateItineraryRequest(body: ItineraryRequest): void {
    // 지역은 한 곳(서울·부산·제주 등), 기간은 당일치기·1박2일·2박3일.
    if (!Object.values(DURATIONS).includes(body.duration) || body.regions.length !== 1) {
        throw new ItineraryRequestError('unsupported', 422);
    }
    if (body.artists.length && body.artists.length !== body.artistIds.length) {
        throw new ItineraryRequestError('validation', 422);
    }
    if (!body.visitDate || !/^\d{4}-\d{2}-\d{2}$/.test(body.visitDate)
        || !Number.isFinite(Date.parse(body.visitDate)) || new Date(body.visitDate).toISOString().slice(0, 10) !== body.visitDate) {
        throw new ItineraryRequestError('validation', 422);
    }
    const { min, max } = body.budget;
    if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || (min as number) < 0
        || (min as number) > (max as number) || (max as number) > 100000000) {
        throw new ItineraryRequestError('validation', 422);
    }
}

export function itineraryHttpError(status: number, payload: unknown): ItineraryRequestError {
    const problem = payload as { detail?: unknown; error?: unknown } | null;
    const detail = typeof problem?.detail === 'string' ? problem.detail : typeof problem?.error === 'string' ? problem.error : undefined;
    const code = typeof problem?.detail === 'object' && problem.detail ? (problem.detail as { code?: string }).code : undefined;
    const kind = status === 401 ? 'login' : status === 403 ? 'forbidden'
        : status === 429 ? 'limit' : status === 502 ? 'upstream' : status === 503 ? 'unavailable'
        : status === 504 ? 'timeout' : status === 422 ? code === 'consent_required' ? 'consent' : code === 'unsupported_conditions' ? 'unsupported' : 'validation'
        : status === 400 || status === 413 ? 'validation' : 'server';
    return new ItineraryRequestError(kind, status, detail);
}

export function itineraryResultError(result: { status?: string; reasonCode?: string }): ItineraryRequestError | undefined {
    if (result.reasonCode === 'budget_no_combination') return new ItineraryRequestError('budget');
    if (result.reasonCode === 'no_open_slot') return new ItineraryRequestError('no-open-slot');
    if (result.reasonCode === 'catalog_changed') return new ItineraryRequestError('catalog-changed');
    if (result.status === 'empty_candidates') return new ItineraryRequestError('candidates');
    if (result.status === 'empty_result') return new ItineraryRequestError('no-route');
}

export function classifyItineraryError(error: unknown): ItineraryErrorKind {
    if (error instanceof ItineraryRequestError) return error.kind;
    const { name = '', message = '' } = (error ?? {}) as { name?: string; message?: string };
    if (message === 'login_required') return 'login';
    if (message === 'empty_candidates') return 'candidates';
    if (message === 'empty_result') return 'no-route';
    if (name === 'AbortError' || name === 'TimeoutError' || /abort/i.test(message)) return 'timeout';
    if (/failed to fetch|network|load failed/i.test(message)) return typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'network';
    if (message.includes('응답 오류')) return 'server';
    return 'unknown';
}

export function itineraryErrorMessage(error: unknown): string {
    const messages: Record<ItineraryErrorKind, string> = {
        consent: '확인된 후보가 부족해요. 아티스트 관계나 영업시간·방문비를 아직 확인하지 않은 장소로 받으려면 아래 확인 칸에 직접 동의해 주세요.',
        unsupported: '지역은 한 곳만 고르고, 기간은 당일치기·1박2일·2박3일 중에서 골라 주세요.',
        validation: '요청 조건을 확인해 주세요. 지역·기간·예산·안내 언어 입력이 올바르지 않습니다.',
        login: '로그인 후 AI 코스를 이용해 주세요.',
        forbidden: '현재 허용된 테스트 계정만 AI 코스를 이용할 수 있습니다.',
        limit: '추천 요청 또는 사용 한도에 도달했습니다. 잠시 후 다시 시도해 주세요.',
        upstream: '추천 서버 응답을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.',
        unavailable: '추천 서버 또는 자료를 준비 중입니다. 잠시 후 다시 시도해 주세요.',
        timeout: '추천 서버 응답이 늦어요. 잠시 후 다시 시도해 주세요.',
        offline: '인터넷 연결이 끊겼어요. 연결을 확인한 뒤 다시 시도해 주세요.',
        network: '추천 서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.',
        candidates: '선택한 아티스트·휴무일·영업시간·방문비 조건을 확인한 후보가 아직 없습니다.',
        'no-route': '조건에 맞는 코스를 찾지 못했어요. 여행 목적을 바꿔 다시 시도해 주세요.',
        budget: '선택한 방문비 범위에 맞는 코스가 없어요. 최소 방문비를 낮추거나 최대 방문비를 높여 주세요.',
        'no-open-slot': '선택한 날짜의 오전·오후·저녁 방문 시간에 맞는 장소가 없어요. 날짜를 바꿔 주세요.',
        'catalog-changed': '코스를 만드는 중에 방문 조건이 바뀌었어요. 한 번 더 찾아 주세요.',
        server: '추천 서버에 문제가 있어요. 잠시 후 다시 시도해 주세요.',
        unknown: '코스를 만들지 못했어요. 잠시 후 다시 시도해 주세요.',
    };
    return messages[classifyItineraryError(error)];
}
