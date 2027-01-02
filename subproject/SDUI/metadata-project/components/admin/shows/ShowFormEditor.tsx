'use client';
import { useId, useState } from 'react';
import { fromDraft, toDraft, type Draft, type DraftText } from '@/lib/admin/showReview';
import type { Artist, ShowForm } from '@/services/adminShowService';

const REGIONS = ['서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주'];
const KINDS = ['콘서트', '팬콘서트', '팬미팅', '페스티벌'];
const SOURCES = [['OFFICIAL', '공식 공지'], ['SELLER', '예매처'], ['PUBLIC', '공공 자료 (KOPIS)'], ['REFERENCE', '참고 글']] as const;

type Props = { form: ShowForm; artists: Artist[]; busy: boolean; submitLabel: string; onSubmit: (form: ShowForm) => void; onCancel: () => void };

/** 공개할 값을 손으로 고치는 칸. 해외 팬용 예매 주소와 예매 열리는 때는 KOPIS 에 없어서 여기서 적는다. */
export default function ShowFormEditor({ form, artists, busy, submitLabel, onSubmit, onCancel }: Props) {
    const [draft, setDraft] = useState<Draft>(() => toDraft(form));
    const [error, setError] = useState('');
    const set = (changes: Partial<Draft>) => setDraft((now) => ({ ...now, ...changes }));

    const text = (key: DraftText, label: string, hint?: string, wide = false) => <Text label={label} hint={hint} wide={wide} value={draft[key]} onChange={(value) => set({ [key]: value })} />;
    const pick = (key: DraftText, label: string, options: ReadonlyArray<readonly [string, string]>, empty?: string) => <Pick label={label} options={options} empty={empty} value={draft[key]} onChange={(value) => set({ [key]: value })} />;
    const same = (words: string[], now: string) => (now && !words.includes(now) ? [now, ...words] : words).map((word) => [word, word] as const);
    const setRound = (index: number, changes: object) => set({ rounds: draft.rounds.map((round, at) => (at === index ? { ...round, ...changes } : round)) });
    const setSale = (index: number, changes: object) => set({ saleOpens: draft.saleOpens.map((open, at) => (at === index ? { ...open, ...changes } : open)) });

    const submit = (event: React.FormEvent) => {
        event.preventDefault();
        setError('');
        try {
            onSubmit(fromDraft(draft));
        } catch (problem) {
            setError((problem as Error).message);
        }
    };

    return (
        <form className="as-form" onSubmit={submit} aria-label={`${form.title} 고치기`}>
            <fieldset>
                <legend>공연</legend>
                {pick('artistId', '아티스트', artists.map(({ id, name }) => [String(id), name] as const), '아티스트를 골라 주세요')}
                {pick('kind', '구분', same(KINDS, draft.kind))}
                {text('title', '공연 이름', undefined, true)}
                {text('titleEn', '공연 이름 (영어)', '영어 화면에 나와요. 모르면 비워 두세요.', true)}
                {text('actKo', '무대 이름', '멤버나 유닛의 공연일 때만 적어요. 예: 카이')}
                {text('actEn', '무대 이름 (영어)', '예: KAI')}
                {text('actNote', '무대 설명', '예: 엑소 멤버', true)}
            </fieldset>
            <fieldset>
                <legend>날짜와 시작 시간</legend>
                <ul className="as-lines">
                    {draft.rounds.map((round, index) => (
                        <li key={index}>
                            <input type="date" aria-label={`${index + 1}회 날짜`} value={round.date} onChange={(event) => setRound(index, { date: event.target.value })} />
                            <input type="time" aria-label={`${index + 1}회 시작 시간`} value={round.time ?? ''} onChange={(event) => setRound(index, { time: event.target.value || null })} />
                            <button type="button" className="as-btn" aria-label={`${index + 1}회 빼기`} onClick={() => set({ rounds: draft.rounds.filter((_, at) => at !== index) })}>빼기</button>
                        </li>
                    ))}
                </ul>
                <div className="as-wide"><button type="button" className="as-btn" onClick={() => set({ rounds: [...draft.rounds, { eventId: null, date: draft.rounds.at(-1)?.date ?? '', time: null }] })}>회차 더하기</button></div>
                {draft.rounds.length < form.rounds.filter((round) => round.eventId).length && <p className="as-hint as-wide">뺀 회차는 지우지 않고 숨겨 둬요.</p>}
            </fieldset>
            <fieldset>
                <legend>공연장</legend>
                {pick('region', '지역', same(REGIONS, draft.region), '지역을 골라 주세요')}
                {text('venue', '공연장')}
                {text('venueAddress', '주소', undefined, true)}
                {text('spot', '지도 좌표', '위도, 경도 순서예요. 예: 37.5458, 127.1080', true)}
            </fieldset>
            <fieldset>
                <legend>가격과 예매</legend>
                {text('priceMin', '가장 낮은 가격', '숫자만 적어요. 무료면 0')}
                {text('priceMax', '가장 높은 가격')}
                {text('priceText', '좌석별 가격', '예: R석 165,000원, S석 143,000원', true)}
                {text('ageLimit', '나이 제한', '예: 만 7세 이상')}
                {text('ticketSeller', '예매처', '예: 멜론티켓')}
                {text('ticketUrl', '예매 주소', undefined, true)}
                {text('ticketUrlGlobal', '해외 팬용 예매 주소', 'KOPIS에는 없어요. 있으면 직접 적어 주세요.', true)}
                <p className="as-hint as-wide">예매 열리는 때도 KOPIS에는 없어요. 적어 두면 예매 알림을 받을 수 있어요.</p>
                <ul className="as-lines">
                    {draft.saleOpens.map((open, index) => (
                        <li key={index}>
                            <input type="text" aria-label={`예매 ${index + 1} 이름`} placeholder="선예매, 일반 예매" value={open.label} onChange={(event) => setSale(index, { label: event.target.value })} />
                            <input type="date" aria-label={`예매 ${index + 1} 날짜`} value={open.date} onChange={(event) => setSale(index, { date: event.target.value })} />
                            <input type="time" aria-label={`예매 ${index + 1} 시각`} value={open.time} onChange={(event) => setSale(index, { time: event.target.value })} />
                            <button type="button" className="as-btn" aria-label={`예매 ${index + 1} 빼기`} onClick={() => set({ saleOpens: draft.saleOpens.filter((_, at) => at !== index) })}>빼기</button>
                        </li>
                    ))}
                </ul>
                <div className="as-wide"><button type="button" className="as-btn" onClick={() => set({ saleOpens: [...draft.saleOpens, { label: '', date: '', time: '' }] })}>예매 열리는 때 더하기</button></div>
            </fieldset>
            <fieldset>
                <legend>확인한 곳</legend>
                {pick('sourceKind', '종류', SOURCES, '종류를 골라 주세요')}
                <Text label="확인한 날" type="date" value={draft.checkedOn} onChange={(value) => set({ checkedOn: value })} />
                {text('officialUrl', '확인한 곳 주소', '공식 공지를 직접 봤으면 종류와 주소를 함께 바꿔 주세요.', true)}
            </fieldset>
            {error && <p className="as-error" role="alert">{error}</p>}
            <div className="as-actions">
                <button type="submit" className="as-btn as-btn--main" disabled={busy}>{submitLabel}</button>
                <button type="button" className="as-btn" disabled={busy} onClick={onCancel}>그만두기</button>
            </div>
        </form>
    );
}

function Text({ label, hint, wide, value, type = 'text', onChange }: { label: string; hint?: string; wide?: boolean; value: string; type?: string; onChange: (value: string) => void }) {
    const id = useId();
    return (
        <div className={wide ? 'as-wide' : undefined}>
            <label htmlFor={id}>{label}</label>
            <input id={id} type={type} value={value} aria-describedby={hint && `${id}-hint`} onChange={(event) => onChange(event.target.value)} />
            {hint && <p id={`${id}-hint`} className="as-hint">{hint}</p>}
        </div>
    );
}

function Pick({ label, options, empty, value, onChange }: { label: string; options: ReadonlyArray<readonly [string, string]>; empty?: string; value: string; onChange: (value: string) => void }) {
    const id = useId();
    return (
        <div>
            <label htmlFor={id}>{label}</label>
            <select id={id} value={value} onChange={(event) => onChange(event.target.value)}>
                {empty && <option value="">{empty}</option>}
                {options.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
            </select>
        </div>
    );
}
