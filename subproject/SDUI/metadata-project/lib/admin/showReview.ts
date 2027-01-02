import { priceRange, weekday } from '@/lib/kpop/concerts';
import { shortDay } from '@/lib/kpop/showText';
import type { Diff, FormRound, Run, SaleOpen, ShowForm, ShowItem, SourceCode } from '@/services/adminShowService';

/** 관리자 화면 "공연 확인"의 규칙. 화면도 요청도 모르는 순수한 함수만 둔다. */

// ── 고르기 ──────────────────────────────────────────────────
export type Choice = 'now' | 'kopis';
export type Choices = Record<string, Choice>;

/** 처음 고른 값: 공개된 값은 그대로 두고, 비어 있던 칸만 KOPIS 값으로 채운다. */
export const firstChoices = (diffs: Diff[]): Choices =>
    Object.fromEntries(diffs.filter((diff) => diff.takeable).map((diff) => [diff.key, diff.blank ? 'kopis' : 'now']));

const order = (a: FormRound, b: FormRound) => a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? '');

/** 그날의 회차를 KOPIS 회차로 바꾼다. 시간이 같은 줄부터 잇고 남은 줄은 순서대로 이어서, 공개된 줄의 번호를 잃지 않는다. */
const takeDay = (ours: FormRound[], theirs: FormRound[]): FormRound[] => {
    const left = ours.filter((round) => !theirs.some((other) => other.time === round.time));
    return theirs.map((round) => ({ ...round, eventId: (ours.find((other) => other.time === round.time) ?? left.shift())?.eventId ?? null }));
};

/** 비어 있지 않던 날짜나 공연장을 KOPIS 값으로 바꾸면, 전에 확인한 곳에 적힌 것과 달라지므로 확인한 곳도 KOPIS 로 바꾼다. */
export const sourceMoves = (diffs: Diff[], choices: Choices): boolean =>
    diffs.some((diff) => choices[diff.key] === 'kopis' && !diff.blank && (diff.key === 'venue' || diff.key.startsWith('round:')));

/** 지금 공개된 값에서, 고른 항목만 KOPIS 값으로 바꾼 것. */
export const mergeForm = (now: ShowForm, kopis: ShowForm, diffs: Diff[], choices: Choices): ShowForm => {
    const take = (key: string) => choices[key] === 'kopis';
    const days = diffs.filter((diff) => diff.key.startsWith('round:') && take(diff.key)).map((diff) => diff.key.slice(6));
    const on = (rounds: FormRound[], day: string) => rounds.filter((round) => round.date === day);
    return {
        ...now,
        ...(take('title') ? { title: kopis.title, titleEn: kopis.titleEn ?? now.titleEn } : {}),
        ...(take('venue') ? { venue: kopis.venue, region: kopis.region ?? now.region } : {}),
        // 공연장이 바뀌면 주소와 좌표도 그곳의 것이어야 한다.
        ...(take('venue') || take('address') ? { venueAddress: kopis.venueAddress, venueLat: kopis.venueLat, venueLng: kopis.venueLng } : {}),
        ...(take('price') ? { priceMin: kopis.priceMin, priceMax: kopis.priceMax } : {}),
        ...(take('price') || take('priceText') ? { priceText: kopis.priceText } : {}),
        ...(take('age') ? { ageLimit: kopis.ageLimit } : {}),
        ...(take('seller') ? { ticketSeller: kopis.ticketSeller, ticketUrl: kopis.ticketUrl } : {}),
        ...(sourceMoves(diffs, choices) ? { sourceKind: kopis.sourceKind, officialUrl: kopis.officialUrl, checkedOn: kopis.checkedOn } : {}),
        rounds: [...now.rounds.filter((round) => !days.includes(round.date)), ...days.flatMap((day) => takeDay(on(now.rounds, day), on(kopis.rounds, day)))].sort(order),
    };
};

/** 사람이 고를 것 없이 빈칸만 채우면 이어지는 공연. 한꺼번에 이을 수 있다. */
export const fillsOnlyBlanks = (item: ShowItem): item is ShowItem & { now: ShowForm } =>
    !item.linked && item.now !== null && item.match === 'SURE' && item.twins.length === 0 && item.diffs.every((diff) => diff.blank || !diff.takeable);

// ── 고치기 칸 ───────────────────────────────────────────────
const TEXTS = ['title', 'titleEn', 'kind', 'actKo', 'actEn', 'actNote', 'region', 'venue', 'venueAddress', 'priceText', 'ageLimit', 'ticketSeller', 'ticketUrl', 'ticketUrlGlobal', 'sourceKind', 'officialUrl', 'checkedOn'] as const;
export type DraftText = (typeof TEXTS)[number] | 'artistId' | 'priceMin' | 'priceMax' | 'spot';
/** 입력칸에 적힌 글자 그대로. spot 은 "위도, 경도"다. */
export type Draft = Record<DraftText, string> & { rounds: FormRound[]; saleOpens: SaleOpen[] };

export const toDraft = (form: ShowForm): Draft => ({
    ...(Object.fromEntries(TEXTS.map((key) => [key, form[key] ?? ''])) as Record<(typeof TEXTS)[number], string>),
    artistId: form.artistId === null ? '' : String(form.artistId),
    priceMin: form.priceMin === null ? '' : String(form.priceMin),
    priceMax: form.priceMax === null ? '' : String(form.priceMax),
    spot: form.venueLat === null || form.venueLng === null ? '' : `${form.venueLat}, ${form.venueLng}`,
    rounds: form.rounds,
    saleOpens: form.saleOpens,
});

const won = (text: string): number | null => {
    const clean = text.replace(/[,\s원]/g, '');
    if (!clean) return null;
    if (!/^\d+$/.test(clean)) throw new Error('가격은 77000처럼 숫자로 적어 주세요.');
    return Number(clean);
};

/** 서버가 마지막에 모두 검사한다. 여기서는 숫자로 바꿀 수 없는 것만 알려 준다. */
export const fromDraft = (draft: Draft): ShowForm => {
    const spot = draft.spot.trim() ? /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/.exec(draft.spot.trim()) : undefined;
    if (spot === null) throw new Error('지도 좌표는 37.5458, 127.1080처럼 적어 주세요.');
    const texts = Object.fromEntries(TEXTS.map((key) => [key, draft[key].trim() || null])) as Record<(typeof TEXTS)[number], string | null>;
    return {
        ...texts,
        title: texts.title ?? '',
        sourceKind: texts.sourceKind as SourceCode | null,
        artistId: draft.artistId ? Number(draft.artistId) : null,
        priceMin: won(draft.priceMin),
        priceMax: won(draft.priceMax),
        venueLat: spot ? Number(spot[1]) : null,
        venueLng: spot ? Number(spot[2]) : null,
        rounds: draft.rounds.map((round) => ({ ...round, time: round.time || null })),
        saleOpens: draft.saleOpens,
    };
};

// ── 화면에 적는 말 ──────────────────────────────────────────
const SHOWN_ROUNDS = 4;
const day = (date: string) => `${shortDay(date)} ${weekday(date)}요일`;

/** "1월 12일 화요일 20:00". 회차가 많으면 넷까지만 적고 나머지는 수만 적는다. */
export const roundsText = (rounds: FormRound[]): string => {
    if (rounds.length === 0) return '날짜 확인 중';
    const shown = rounds.slice(0, SHOWN_ROUNDS).map((round) => `${day(round.date)} ${round.time ?? '시간 확인 중'}`).join(', ');
    return rounds.length > SHOWN_ROUNDS ? `${shown} 외 ${rounds.length - SHOWN_ROUNDS}회` : shown;
};

export const placeText = (form: ShowForm): string => `${form.venue ?? '공연장 확인 중'}${form.region ? ` (${form.region})` : ''}`;

/** "전석 77,000원, 만 7세 이상, 예매처 YES24 티켓". 모르는 것은 확인 중이라고 적는다. */
export const moneyText = (form: ShowForm): string => [
    form.priceText ?? priceRange({ priceMin: form.priceMin ?? undefined, priceMax: form.priceMax ?? undefined }),
    form.ageLimit ?? '나이 제한 확인 중',
    form.ticketSeller ? `예매처 ${form.ticketSeller}` : '예매처 확인 중',
].join(', ');

export const periodText = (from: string, to: string): string => (from === to ? shortDay(from) : `${shortDay(from)}~${shortDay(to)}`);

/** 서버가 준 때를 서울 시각으로: "1월 3일 06:10". */
export const seoulTime = (iso: string): string => {
    const seoul = new Date(Date.parse(iso) + 9 * 3_600_000).toISOString();
    return `${shortDay(seoul.slice(0, 10))} ${seoul.slice(11, 16)}`;
};

const RUN_STATUS: Record<Run['status'], string> = { RUNNING: '받는 중', DONE: '성공', PARTIAL: '일부만 받음', FAILED: '실패' };
export const runText = (run: Run | null): string => (run ? `마지막으로 받은 때 ${seoulTime(run.finishedAt ?? run.startedAt)}, ${RUN_STATUS[run.status]}` : '아직 받은 적이 없어요');
export const progressText = (run: Run): string =>
    `받는 중이에요. 목록 ${run.listed.toLocaleString('ko-KR')}건을 확인했고, 자세한 값은 ${run.detailed.toLocaleString('ko-KR')}건을 받았어요.`;
