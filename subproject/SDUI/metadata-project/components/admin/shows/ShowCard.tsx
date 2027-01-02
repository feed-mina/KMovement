'use client';
import { useState } from 'react';
import { shortName } from '@/lib/kpop/concerts';
import { firstChoices, mergeForm, moneyText, periodText, placeText, roundsText, sourceMoves, type Choices } from '@/lib/admin/showReview';
import { adminShowService, type Artist, type ShowForm, type ShowItem, type ShowStatus } from '@/services/adminShowService';
import ShowFormEditor from './ShowFormEditor';

export type Undo = { label: string; work: () => Promise<unknown>; done: string };
/** 한 가지 일을 하고 목록을 새로 읽는다. 된 일과 안 된 까닭은 화면 아래 알림에 적히고, 됐는지만 돌려준다. */
export type Act = (work: () => Promise<unknown>, done: string, undo?: Undo) => Promise<boolean>;

const STATUS: Record<ShowStatus, string> = { UNMATCHED: '우리 공연이 아닌 것 같음', NEW: '확인 대기', APPROVED: '공개 중', CHANGED: '바뀐 값 있음', REJECTED: '아님', MERGED: '다른 줄과 묶음', HIDDEN: '숨김' };

/** KOPIS 공연 하나. 상태에 따라 할 수 있는 일만 단추로 보인다. */
export default function ShowCard({ item, artists, busy, act }: { item: ShowItem; artists: Artist[]; busy: boolean; act: Act }) {
    const { id, now, kopis, status, diffs, title } = item;
    const waiting = status === 'NEW' || status === 'UNMATCHED';
    const comparing = now !== null && (waiting || status === 'CHANGED');
    // KOPIS 값이 새로 들어오면 전에 고른 것은 버린다. 본 적 없는 값이 공개되지 않게 한다.
    const [picked, setPicked] = useState<{ version: string; choices: Choices }>({ version: item.version, choices: {} });
    const [editing, setEditing] = useState<{ version: string; form: ShowForm } | null>(null);

    const choices = { ...firstChoices(diffs), ...(picked.version === item.version ? picked.choices : {}) };
    const merged = now ? mergeForm(now, kopis, diffs, choices) : kopis;
    const takes = Object.values(choices).includes('kopis');
    const shown = now ?? kopis;
    // 서버가 꼭 있어야 한다고 하는 값. 비어 있으면 고치는 칸에서 채운 뒤에만 승인할 수 있다.
    const ready = kopis.artistId !== null && kopis.rounds.length > 0 && Boolean(kopis.region && kopis.venue);
    const named = `‘${title}’ 공연`;
    const chip: [string, boolean] = item.tab === 'find' || status === 'CHANGED' ? [STATUS[status], status === 'APPROVED']
        : item.match !== 'SURE' ? ['애매해요', false]
            : !now ? ['확실', true]
                : diffs.some((diff) => diff.takeable && !diff.blank) ? ['값이 다름', false] : ['이미 공개된 공연', true];

    const back = { label: '되돌리기', work: () => adminShowService.restore(id), done: `${named}을 되돌렸어요.` };
    const hideAgain = { label: '다시 숨기기', work: () => adminShowService.hide(id), done: `${named}을 숨겼어요.` };
    // 이미 공개돼 있던 공연은 되돌리기가 숨기기와 다르므로 단추를 주지 않는다.
    const publish = (form: ShowForm) => act(() => adminShowService.publish(id, item.version, form), waiting && now ? `${named}을 이었어요.` : `${named}을 공개했어요.`, now ? undefined : hideAgain);
    const settle = () => (status === 'CHANGED' && !takes ? act(() => adminShowService.keep(id, item.version), `${named}은 공개된 값을 그대로 뒀어요.`) : publish(merged));
    const button = (label: string, onClick: () => void, main = false) => <button type="button" className={`as-btn${main ? ' as-btn--main' : ''}`} disabled={busy} onClick={onClick}>{label}</button>;

    return (
        <article className="as-card" aria-label={title}>
            <header>
                <h2>{title}</h2>
                <span className={`cx-status cx-status--${chip[1] ? 'verified' : 'pending'}`}>{chip[0]}</span>
            </header>
            <p><b>{[shortName(item.artistName), shown.actKo].filter(Boolean).join(', ') || '아티스트를 아직 몰라요'}</b></p>
            <p>{roundsText(shown.rounds)}, {placeText(shown)}</p>
            <p>{moneyText(shown)}</p>
            {item.reason && <p className="as-quiet">찾은 이유: {item.reason}</p>}
            {item.notes.map((note) => <p key={note} className="as-warn">{note}</p>)}
            {item.twins.map((twin) => (
                <div key={twin.id} className="as-warn">
                    <p>KOPIS에 같은 공연이 또 있는 것 같아요: {twin.title} ({periodText(twin.startsOn, twin.endsOn)}, {STATUS[twin.status]})</p>
                    {button('이 공연과 묶기', () => act(() => adminShowService.merge(id, twin.id), `${named}을 다른 줄과 묶었어요.`, back))}
                </div>
            ))}

            {editing ? (
                <>
                    {editing.version !== item.version && <p className="as-warn">고치는 사이에 KOPIS 값이 새로 들어왔어요. 아래에 적은 값은 그대로 두었으니 KOPIS에서 한 번 더 보고 눌러 주세요.</p>}
                    <ShowFormEditor form={editing.form} artists={artists} busy={busy} submitLabel={waiting && !now ? '고친 값으로 승인' : '고친 값으로 공개'}
                        onSubmit={async (form) => { if (await publish(form)) setEditing(null); }} onCancel={() => setEditing(null)} />
                </>
            ) : (
                <>
                    {comparing && diffs.length > 0 && (
                        <table className="as-diffs">
                            <thead><tr><th scope="col">항목</th><th scope="col">지금 공개된 값</th><th scope="col">KOPIS 값</th><th scope="col">고르기</th></tr></thead>
                            <tbody>
                                {diffs.map((diff) => (
                                    <tr key={diff.key}>
                                        <th scope="row">{diff.label}</th>
                                        <td data-label="지금 공개된 값">{diff.now}</td>
                                        <td data-label="KOPIS 값">{diff.kopis}</td>
                                        <td>
                                            {diff.takeable && (
                                                <div role="group" aria-label={`${diff.label} 고르기`}>
                                                    {([['now', '그대로 두기'], ['kopis', 'KOPIS 값으로']] as const).map(([choice, label]) => (
                                                        <button key={choice} type="button" className="as-btn" aria-pressed={choices[diff.key] === choice} disabled={busy}
                                                            onClick={() => setPicked({ version: item.version, choices: { ...choices, [diff.key]: choice } })}>{label}</button>
                                                    ))}
                                                </div>
                                            )}
                                            {diff.note && <small>{diff.note}</small>}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                    {comparing && sourceMoves(diffs, choices) && <p className="as-quiet">날짜나 공연장을 KOPIS 값으로 바꾸면 확인한 곳도 ‘공공 자료 (KOPIS)’로 바뀌어요.</p>}
                    {waiting && now && <p className="as-quiet">이미 공개된 공연과 같은 공연으로 보여요. 이어 두면 두 번 보이지 않고, 나중에 KOPIS에서 바뀐 값을 알려 줘요.</p>}
                    <div className="as-actions">
                        {waiting && !now && ready && button('승인', () => publish(kopis), true)}
                        {comparing && button(waiting ? '고른 대로 잇기' : takes ? '고른 대로 바꾸기' : '그대로 두기', settle, true)}
                        {status === 'HIDDEN' && button('다시 공개', () => act(() => adminShowService.show(id), `${named}을 다시 공개했어요.`, hideAgain), true)}
                        {(status === 'REJECTED' || status === 'MERGED') && button('되돌리기', () => act(back.work, back.done), true)}
                        {status !== 'REJECTED' && status !== 'MERGED' && button(waiting && !now ? '고치고 승인' : '고치기', () => setEditing({ version: item.version, form: merged }), waiting && !now && !ready)}
                        {waiting && now && button('다른 공연이에요, 따로 올리기', () => act(() => adminShowService.publish(id, item.version, kopis), `${named}을 따로 공개했어요.`, hideAgain))}
                        {waiting && button('아님', () => act(() => adminShowService.reject(id), `${named}은 ‘아님’으로 했어요. 다시 올라오지 않아요.`, back))}
                        {(status === 'APPROVED' || status === 'CHANGED') && button('숨기기', () => act(() => adminShowService.hide(id), `${named}을 숨겼어요.`, { label: '다시 공개', work: () => adminShowService.show(id), done: `${named}을 다시 공개했어요.` }))}
                        <a href={item.kopisUrl} target="_blank" rel="noopener noreferrer">KOPIS에서 보기 ↗</a>
                        {status !== 'HIDDEN' && now?.rounds[0]?.eventId && <a href={`/view/KPOP_EVENT_DETAIL/${now.rounds[0].eventId}`} target="_blank" rel="noopener noreferrer">공개된 화면 보기 ↗</a>}
                    </div>
                </>
            )}
        </article>
    );
}
