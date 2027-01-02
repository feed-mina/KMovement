'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import AliasPanel from '@/components/admin/shows/AliasPanel';
import FindPanel from '@/components/admin/shows/FindPanel';
import ShowCard, { type Act, type Undo } from '@/components/admin/shows/ShowCard';
import { useAuth } from '@/context/AuthContext';
import { fillsOnlyBlanks, firstChoices, mergeForm, progressText, runText } from '@/lib/admin/showReview';
import { KOPIS_SOURCE } from '@/lib/kpop/showText';
import { adminShowService, type Overview } from '@/services/adminShowService';

const KEY_BUTTON = 'https://github.com/feed-mina/KMovement/actions/workflows/hostinger-kopis-key.yml';
const ASK_AGAIN = 5000;
const TABS = [['new', '새 공연'], ['changed', '바뀐 공연'], ['unsure', '애매해요'], ['find', '찾기'], ['alias', '별명표']] as const;
type Tab = (typeof TABS)[number][0];
const LISTS: Record<'new' | 'changed' | 'unsure', { intro: string; empty: string }> = {
    new: { intro: '아티스트 이름이 확실히 맞는 새 공연이에요. 승인하면 바로 공개돼요.', empty: '확인할 새 공연이 없어요. 매일 아침 6시 10분에 새로 받아 와요.' },
    changed: { intro: '이미 공개한 공연이에요. 고르기 전까지 공개된 값은 그대로예요.', empty: '바뀐 공연이 없어요.' },
    unsure: { intro: '이름이 보통 말과 같거나 출연자를 알 수 없어서 한 번 더 봐야 하는 공연이에요.', empty: '애매한 공연이 없어요.' },
};

/** 관리자 화면 "공연 확인". KOPIS 에서 받은 공연을 보고, 승인한 것만 공개한다. */
export default function AdminShowsPage() {
    const { user, isLoading } = useAuth();
    if (user?.role === 'ROLE_ADMIN') return <main className="cx as"><ShowReview /></main>;
    return (
        <main className="cx as">
            {isLoading ? <p role="status">계정 권한을 확인하는 중…</p> : <div className="as-card"><h1>관리자만 볼 수 있는 화면이에요.</h1><p>관리자 계정으로 로그인한 뒤 다시 열어 주세요.</p></div>}
        </main>
    );
}

function ShowReview() {
    const [overview, setOverview] = useState<Overview | null>(null);
    const [loadError, setLoadError] = useState('');
    const [tab, setTab] = useState<Tab | null>(null);
    const [busy, setBusy] = useState(false);
    const [turn, setTurn] = useState(0);
    const [notice, setNotice] = useState<{ text: string; bad: boolean; undo?: Undo } | null>(null);
    const working = useRef(false);

    /** 새로 읽지 못하면 까닭만 적고 보던 목록은 그대로 둔다. */
    const load = useCallback(() => adminShowService.overview().then((next) => {
        setOverview(next);
        setLoadError('');
        // 처음 열 때만 할 일이 있는 곳을 먼저 보여 준다.
        setTab((now) => now ?? (['new', 'changed', 'unsure'] as const).find((name) => next.items.some((item) => item.tab === name)) ?? 'new');
    }, (problem: Error) => setLoadError(problem.message)), []);
    useEffect(() => { void load(); }, [load]);

    const running = overview?.running;
    useEffect(() => {
        if (!running) return;
        const timer = setTimeout(async () => {
            const latest = await adminShowService.latestRun().catch(() => running);
            if (latest?.status === 'RUNNING') setOverview((now) => now && { ...now, running: { ...latest } });
            else await load();
        }, ASK_AGAIN);
        return () => clearTimeout(timer);
    }, [running, load]);

    const act: Act = async (work, done, undo) => {
        if (working.current) return false;
        working.current = true;
        setBusy(true);
        const problem = await work().then(() => '', (failed: Error) => failed.message);
        setNotice(problem ? { text: problem, bad: true } : { text: done, bad: false, undo });
        // 안 됐을 때도 새로 읽는다. 다른 곳에서 먼저 정했거나 값이 바뀐 때가 많다.
        await load();
        setTurn((now) => now + 1);
        working.current = false;
        setBusy(false);
        return !problem;
    };

    if (!overview || !tab) {
        return loadError ? (
            <div className="as-card" role="alert">
                <h1>공연 확인을 열지 못했어요</h1>
                <p>{loadError}</p>
                <p className="as-quiet">서버를 새 버전으로 바꾸기 전이면 이 화면은 아직 열리지 않아요.</p>
                <div className="as-actions"><button type="button" className="as-btn as-btn--main" onClick={() => { setLoadError(''); void load(); }}>다시 시도</button></div>
            </div>
        ) : <p role="status">공연을 불러오는 중…</p>;
    }

    const { items, artists, lastRun, keyReady, waitingDetails } = overview;
    const count = (name: Tab) => items.filter((item) => item.tab === name).length;
    const listed = items.filter((item) => item.tab === tab);
    const easy = listed.filter(fillsOnlyBlanks);
    const linkEasy = () => act(async () => {
        const failed: string[] = [];
        for (const item of easy) await adminShowService.publish(item.id, item.version, mergeForm(item.now, item.kopis, item.diffs, firstChoices(item.diffs))).catch((problem: Error) => failed.push(`‘${item.title}’ ${problem.message}`));
        if (failed.length) throw new Error(`${easy.length - failed.length}건을 이었고 ${failed.length}건은 못 이었어요. ${failed.join(' ')}`);
    }, `${easy.length}건을 이었어요.`);

    return (
        <>
            <header className="as-top">
                <div>
                    <h1>공연 확인</h1>
                    <p>{running ? progressText(running) : runText(lastRun)}</p>
                </div>
                <button type="button" className="as-btn as-btn--main" disabled={busy || !keyReady || Boolean(running)} onClick={() => act(adminShowService.fetchNow, '받기 시작했어요. 몇 분 걸려요.')}>지금 받아 오기</button>
            </header>
            {!running && lastRun?.message && <p className="as-quiet">{lastRun.message}</p>}
            {waitingDetails > 0 && <p className="as-quiet">우리 공연 같은 {waitingDetails}건은 자세한 값을 받은 뒤에 보여요.</p>}
            {loadError && <p className="as-warn" role="alert">목록을 새로 읽지 못했어요. {loadError}</p>}
            {!keyReady && (
                <div className="as-warn">
                    <p>KOPIS 열쇠가 아직 서버에 없어서 공연을 받아 올 수 없어요. GitHub에서 ‘KOPIS 열쇠 넣기’를 한 번 돌려 주세요.</p>
                    <a href={KEY_BUTTON} target="_blank" rel="noopener noreferrer">KOPIS 열쇠 넣기 열기 ↗</a>
                </div>
            )}

            <div className="cx-tabs" role="tablist" aria-label="공연 확인">
                {TABS.map(([name, label]) => (
                    <button key={name} type="button" role="tab" id={`as-tab-${name}`} aria-controls="as-panel" aria-selected={tab === name} onClick={() => setTab(name)}>{label}{name in LISTS && ` ${count(name)}`}</button>
                ))}
            </div>
            <section id="as-panel" role="tabpanel" aria-labelledby={`as-tab-${tab}`} className="as-list">
                {tab === 'find' ? <FindPanel artists={artists} busy={busy} act={act} turn={turn} />
                    : tab === 'alias' ? <AliasPanel artists={artists} busy={busy} act={act} turn={turn} />
                        : (
                            <>
                                <p>{listed.length ? LISTS[tab].intro : LISTS[tab].empty}</p>
                                {easy.length > 1 && <button type="button" className="as-btn" disabled={busy} onClick={linkEasy}>빈칸만 채우면 되는 {easy.length}건 한꺼번에 잇기</button>}
                                {listed.map((item) => <ShowCard key={item.id} item={item} artists={artists} busy={busy} act={act} />)}
                            </>
                        )}
            </section>
            <p className="cx-foot">{KOPIS_SOURCE}</p>

            {notice && (
                <div className="as-notice" role={notice.bad ? 'alert' : 'status'}>
                    <p>{notice.text}</p>
                    {notice.undo && <button type="button" className="as-btn" disabled={busy} onClick={() => act(notice.undo!.work, notice.undo!.done)}>{notice.undo.label}</button>}
                    <button type="button" className="as-btn" onClick={() => setNotice(null)}>닫기</button>
                </div>
            )}
        </>
    );
}
