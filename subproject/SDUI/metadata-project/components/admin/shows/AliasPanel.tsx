'use client';
import { useEffect, useState } from 'react';
import { adminShowService, type Alias, type AliasKind, type Artist } from '@/services/adminShowService';
import type { Act } from './ShowCard';

const KINDS: Record<AliasKind, string> = { TEAM: '팀 이름', UNIT: '유닛', MEMBER: '멤버', REAL: '본명' };
const EMPTY = { kind: 'TEAM' as AliasKind, act: '', name: '', weak: false };

/** 아티스트의 다른 이름들. KOPIS 공연의 이름과 출연자를 이 이름들과 견주어 우리 공연을 찾는다. */
export default function AliasPanel({ artists, busy, act, turn }: { artists: Artist[]; busy: boolean; act: Act; turn: number }) {
    const [aliases, setAliases] = useState<Alias[] | null>(null);
    const [error, setError] = useState('');
    const [artistId, setArtistId] = useState('');
    const [words, setWords] = useState('');
    const [draft, setDraft] = useState(EMPTY);

    useEffect(() => {
        let stale = false;
        adminShowService.aliases().then(
            (rows) => { if (!stale) { setAliases(rows); setError(''); } },
            (problem: Error) => { if (!stale) setError(problem.message); },
        );
        return () => { stale = true; };
    }, [turn]);

    if (error && !aliases) return <p className="as-warn" role="alert">{error}</p>;
    if (!aliases) return <p role="status">별명표를 불러오는 중…</p>;

    const find = words.trim().toLowerCase();
    const rows = artistId || find ? aliases.filter((row) => (!artistId || row.artistId === Number(artistId)) && (!find || `${row.name} ${row.actKo}`.toLowerCase().includes(find))) : [];
    const add = async (event: React.FormEvent) => {
        event.preventDefault();
        if (await act(() => adminShowService.addAlias({ artistId: Number(artistId), ...draft }), `‘${draft.name.trim()}’ 이름을 더했어요. 이미 받은 공연에서도 다시 찾았어요.`)) setDraft(EMPTY);
    };
    const remove = (row: Alias) => act(() => adminShowService.deleteAlias(row.id), `‘${row.name}’ 이름을 지웠어요.`,
        { label: '되돌리기', work: () => adminShowService.addAlias({ artistId: row.artistId, kind: row.kind, act: row.actKo, name: row.name, weak: row.weak }), done: `‘${row.name}’ 이름을 다시 넣었어요.` });

    return (
        <>
            <p className="as-quiet">KOPIS 공연의 이름과 출연자를 여기 있는 이름과 견주어 우리 공연을 찾아요. 지금 이름 {aliases.length}개가 있어요.</p>
            <div className="as-search">
                <select aria-label="아티스트" value={artistId} onChange={(event) => setArtistId(event.target.value)}>
                    <option value="">모든 아티스트</option>
                    {artists.map((artist) => <option key={artist.id} value={artist.id}>{artist.name}</option>)}
                </select>
                <input type="text" aria-label="이름 찾기" placeholder="이름 찾기" value={words} onChange={(event) => setWords(event.target.value)} />
            </div>
            {artistId && (
                <form className="as-card as-form" onSubmit={add} aria-label="이름 더하기">
                    <fieldset>
                        <legend>이름 더하기</legend>
                        <div>
                            <label htmlFor="as-alias-kind">종류</label>
                            <select id="as-alias-kind" value={draft.kind} onChange={(event) => setDraft({ ...draft, kind: event.target.value as AliasKind })}>
                                {Object.entries(KINDS).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
                            </select>
                        </div>
                        <div>
                            <label htmlFor="as-alias-name">이름</label>
                            <input id="as-alias-name" type="text" required value={draft.name} aria-describedby="as-alias-name-hint" onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
                            <p id="as-alias-name-hint" className="as-hint">KOPIS에 적히는 그대로 적어요. 예: 김종인</p>
                        </div>
                        {draft.kind !== 'TEAM' && (
                            <div className="as-wide">
                                <label htmlFor="as-alias-act">누구의 이름인가요</label>
                                <input id="as-alias-act" type="text" required={draft.kind !== 'REAL'} value={draft.act} aria-describedby="as-alias-act-hint" onChange={(event) => setDraft({ ...draft, act: event.target.value })} />
                                <p id="as-alias-act-hint" className="as-hint">무대에서 쓰는 이름을 적어요. 예: 카이{draft.kind === 'REAL' && '. 혼자 활동하는 가수의 본명이면 비워 두세요.'}</p>
                            </div>
                        )}
                        <label className="as-check as-wide">
                            <input type="checkbox" checked={draft.weak} onChange={(event) => setDraft({ ...draft, weak: event.target.checked })} />
                            <span>보통 말로도 쓰이는 이름이에요 (예: 아이들, 있지). 이 이름만 맞으면 ‘애매해요’에 넣어요.</span>
                        </label>
                    </fieldset>
                    <div className="as-actions"><button type="submit" className="as-btn as-btn--main" disabled={busy}>이름 더하기</button></div>
                </form>
            )}
            {!artistId && !find ? <p>아티스트를 고르거나 이름을 적어 보세요.</p> : rows.length === 0 && <p>찾은 이름이 없어요.</p>}
            {rows.length > 0 && (
                <ul className="as-names">
                    {rows.map((row) => (
                        <li key={row.id}>
                            <div>
                                <b>{row.name}</b>
                                <small>{[!artistId && row.artistName, KINDS[row.kind], row.actKo !== row.name && row.actKo, row.weak && '보통 말과 같은 이름'].filter(Boolean).join(', ')}</small>
                            </div>
                            <button type="button" className="as-btn" aria-label={`${row.name} 지우기`} disabled={busy} onClick={() => remove(row)}>지우기</button>
                        </li>
                    ))}
                </ul>
            )}
        </>
    );
}
