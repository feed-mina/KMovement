'use client';
import { useEffect, useState } from 'react';
import { adminShowService, type Artist, type ShowItem } from '@/services/adminShowService';
import ShowCard, { type Act } from './ShowCard';

/** 이름으로 찾기. 찾는 말이 없으면 최근에 정한 공연을 보여 줘서 되돌리거나 고칠 수 있다. turn 이 바뀌면 다시 찾는다. */
export default function FindPanel({ artists, busy, act, turn }: { artists: Artist[]; busy: boolean; act: Act; turn: number }) {
    const [typed, setTyped] = useState('');
    const [asked, setAsked] = useState({ words: '' });
    const [items, setItems] = useState<ShowItem[] | null>(null);
    const [error, setError] = useState('');

    useEffect(() => {
        let stale = false;
        adminShowService.find(asked.words).then(
            (found) => { if (!stale) { setItems(found); setError(''); } },
            (problem: Error) => { if (!stale) setError(problem.message); },
        );
        return () => { stale = true; };
    }, [asked, turn]);

    return (
        <>
            <form className="as-search" role="search" onSubmit={(event) => { event.preventDefault(); setAsked({ words: typed.trim() }); }}>
                <input type="text" aria-label="공연 찾기" placeholder="공연 이름, 출연자, 공연장" value={typed} onChange={(event) => setTyped(event.target.value)} />
                <button type="submit" className="as-btn as-btn--main">찾기</button>
            </form>
            <p className="as-quiet">{asked.words ? `‘${asked.words}’ 찾은 결과예요. KOPIS에서 받은 공연을 모두 찾아요.` : '최근에 정한 공연이에요. ‘아님’으로 한 공연도 여기서 되돌릴 수 있어요.'}</p>
            {error && <p className="as-warn" role="alert">{error}</p>}
            {!items && !error && <p role="status">찾는 중…</p>}
            {items?.length === 0 && <p>{asked.words ? '찾은 공연이 없어요. 이름을 짧게 적어 보세요.' : '아직 정한 공연이 없어요.'}</p>}
            {items?.map((item) => <ShowCard key={item.id} item={item} artists={artists} busy={busy} act={act} />)}
        </>
    );
}
