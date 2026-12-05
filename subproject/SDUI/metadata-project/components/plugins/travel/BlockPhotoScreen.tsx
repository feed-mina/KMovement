'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import type { ScreenControllerProps } from '@/components/screens/types';
import BlockViewer from '@/components/blocks/BlockViewer';
import BlockFlatPreview from '@/components/blocks/BlockFlatPreview';
import {
    PhotoBlockError, checkPhotoFile, fetchPhotoQuota, keepPhotoBlock, listPhotoBlocks, removePhotoBlock, requestPhotoBlock, shrinkPhoto,
    MAX_KEPT, PHOTO_TYPES, type PhotoBlock, type PhotoQuota,
} from '@/lib/blocks/photoBlock';
import { useTravelIdentity } from '@/lib/travel/useTravelAccountSync';

const DAY = new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' });
type Gate = 'checking' | 'ready' | 'login' | 'closed';

/** 사진으로 블록 만들기 (새 화면 /view/BLOCK_PHOTO, 블록 기념품 4단계). */
export default function BlockPhotoScreen(_props: ScreenControllerProps) {
    const identity = useTravelIdentity();
    if (identity === 'loading') return <p role="status">로그인 상태를 확인하는 중…</p>;
    return <BlockPhotoContent key={identity} loggedIn={identity !== 'guest'} />;
}

function BlockPhotoContent({ loggedIn }: { loggedIn: boolean }) {
    const [gate, setGate] = useState<Gate>(loggedIn ? 'checking' : 'login');
    const [gateNote, setGateNote] = useState('');
    const [quota, setQuota] = useState<PhotoQuota | null>(null);
    const [file, setFile] = useState<File | null>(null);
    const [preview, setPreview] = useState<string | null>(null);
    const [working, setWorking] = useState(false);
    const [error, setError] = useState('');
    const [kept, setKept] = useState<PhotoBlock[]>([]);
    const [openId, setOpenId] = useState<string | null>(null);
    const [fresh, setFresh] = useState<string | null>(null);
    const alive = useRef(true);
    const resultRef = useRef<HTMLElement>(null);

    useEffect(() => {
        alive.current = true;
        // 계정과 맞춘 뒤(다른 기기에서 만든 블록이 들어옴)에도 목록을 다시 읽는다.
        const reload = () => { if (alive.current) setKept(listPhotoBlocks()); };
        queueMicrotask(reload);
        window.addEventListener('kride:travel-sync-state', reload);
        if (loggedIn) {
            fetchPhotoQuota().then(
                (q) => { if (alive.current) { setQuota(q); setGate('ready'); } },
                (e: unknown) => {
                    if (!alive.current) return;
                    const kind = e instanceof PhotoBlockError ? e.kind : 'failed';
                    setGate(kind === 'login' ? 'login' : 'closed');
                    setGateNote(e instanceof PhotoBlockError ? e.message : '사진 블록 기능을 확인하지 못했어요.');
                },
            );
        }
        return () => { alive.current = false; window.removeEventListener('kride:travel-sync-state', reload); };
    }, [loggedIn]);

    useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

    const pick = (event: ChangeEvent<HTMLInputElement>) => {
        const next = event.target.files?.[0] ?? null;
        setError('');
        if (!next) { setFile(null); setPreview(null); return; }
        try { checkPhotoFile(next); } catch (e) {
            setFile(null); setPreview(null); event.target.value = '';
            setError(e instanceof Error ? e.message : '이 사진은 쓸 수 없어요.');
            return;
        }
        setFile(next);
        setPreview(typeof URL.createObjectURL === 'function' ? URL.createObjectURL(next) : null);
    };

    const make = async () => {
        if (!file || working) return;
        setWorking(true); setError('');
        try {
            const { model, quota: left } = await requestPhotoBlock(await shrinkPhoto(file));
            if (!alive.current) return;
            const block = keepPhotoBlock(model);
            setKept(listPhotoBlocks());
            setOpenId(block.id); setFresh(block.id);
            if (left) setQuota(left);
            queueMicrotask(() => resultRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }));
        } catch (e) {
            if (!alive.current) return;
            const problem = e instanceof PhotoBlockError ? e : null;
            setError(problem?.message ?? '블록을 만들지 못했어요. 다시 시도해 주세요.');
            if (problem?.kind === 'login') setGate('login');
            if (problem?.kind === 'daily-limit') setQuota((q) => (q ? { ...q, remainingToday: 0 } : q));
        } finally {
            if (alive.current) setWorking(false);
        }
    };

    const remove = (id: string) => {
        removePhotoBlock(id);
        setKept(listPhotoBlocks());
        if (openId === id) setOpenId(null);
    };

    const open = openId ? kept.find((block) => block.id === openId) : undefined;
    const noTurns = quota !== null && quota.remainingToday <= 0;

    return (
        <div className="page-wrap block-book block-photo">
            <header className="trip-live__head">
                <div>
                    <span className="trip-live__eyebrow">마이 · 블록 기념품</span>
                    <h1>사진으로 블록 만들기</h1>
                    <p>건물 · 풍경 · 사물 사진 한 장을 16칸 블록으로 바꿔요. AI가 만들어서 실제와 다를 수 있어요.</p>
                </div>
                <Link className="route-pill" href="/view/BLOCK_BOOK">내 성지 도감</Link>
            </header>

            <ul className="block-photo__rules">
                <li>사람이 주인공인 사진, 로고 · 캐릭터 사진은 만들지 않아요.</li>
                <li>사진은 작게 줄여 AI에 한 번 보내고 저장하지 않아요. 위치 같은 부가 정보는 보내기 전에 지워요.</li>
                <li>하루에 {quota?.dailyLimit ?? 3}번까지 만들 수 있어요. 실패한 요청은 세지 않아요.</li>
            </ul>

            {gate === 'checking' && <p role="status">사용할 수 있는지 확인하는 중…</p>}
            {gate === 'login' && (
                <section className="block-book__where" aria-label="로그인 안내">
                    <p role="status">로그인한 뒤에 사진으로 블록을 만들 수 있어요.</p>
                    <Link className="trip-btn trip-btn--primary" href={`/view/LOGIN_PAGE?returnTo=${encodeURIComponent("/view/BLOCK_PHOTO")}`}>로그인</Link>
                </section>
            )}
            {gate === 'closed' && <section className="block-book__where" aria-label="이용 안내"><p role="status">{gateNote}</p></section>}

            {gate === 'ready' && (
                <section className="block-photo__make" aria-label="사진 올리기">
                    <label className="block-photo__pick">
                        <span>사진 고르기 (JPEG · PNG · WEBP)</span>
                        <input type="file" accept={PHOTO_TYPES.join(',')} onChange={pick} disabled={working} />
                    </label>
                    {/* eslint-disable-next-line @next/next/no-img-element -- 이 기기 안의 사진 미리보기(서버에 올리지 않은 것) */}
                    {preview && <img className="block-photo__preview" src={preview} alt="고른 사진 미리보기" />}
                    <div className="block-photo__go">
                        <button type="button" className="trip-btn trip-btn--primary" disabled={!file || working || noTurns} onClick={make}>
                            {working ? '블록을 만드는 중…' : '블록 만들기'}
                        </button>
                        {quota && <span role="status">오늘 {quota.remainingToday}번 남았어요</span>}
                    </div>
                    {working && <p className="trip-live__note" role="status">10~40초쯤 걸려요. 화면을 닫지 말고 기다려 주세요.</p>}
                </section>
            )}
            {error && <p className="block-photo__error" role="alert">{error}</p>}

            {open && (
                <section ref={resultRef} className={`block-book__detail${fresh === open.id ? ' block-book__detail--new' : ''}`} aria-label={`${open.model.name} 블록`}>
                    <div className="block-book__detail-head">
                        <h2>{open.model.name}</h2>
                        <button type="button" className="trip-btn" onClick={() => { setOpenId(null); setFresh(null); }}>닫기</button>
                    </div>
                    {fresh === open.id && <p className="block-book__got" role="status">{open.model.name} 블록을 만들었어요!</p>}
                    <BlockViewer model={open.model} assemble={fresh === open.id} />
                    <dl className="block-preview__facts">
                        <div><dt>만든 날</dt><dd>{DAY.format(open.madeAt)}</dd></div>
                        <div><dt>칸 수</dt><dd>{open.model.voxels.length.toLocaleString('ko-KR')}칸</dd></div>
                    </dl>
                    <button type="button" className="trip-btn" onClick={() => remove(open.id)}>이 블록 지우기</button>
                </section>
            )}

            <section className="block-book__set" aria-labelledby="photo-blocks-kept">
                <div className="block-book__set-head">
                    <div>
                        <h2 id="photo-blocks-kept">내가 만든 블록</h2>
                        <p>{loggedIn ? `내 계정에 보관해서 다른 기기에서도 보여요 (최근 ${MAX_KEPT}개).` : `이 기기에만 보관해요 (최근 ${MAX_KEPT}개).`} 성지 도감의 블록과는 따로예요.</p>
                    </div>
                    <strong>{kept.length}개</strong>
                </div>
                {kept.length === 0 ? <p className="trip-live__note">아직 만든 블록이 없어요.</p> : (
                    <ul className="block-book__grid">
                        {kept.map((block) => (
                            <li key={block.id} className="block-slot block-slot--collected">
                                <button type="button" className="block-slot__button" aria-expanded={openId === block.id}
                                    onClick={() => { setOpenId(openId === block.id ? null : block.id); setFresh(null); }}>
                                    <span className="block-slot__picture"><BlockFlatPreview model={block.model} decorative /></span>
                                    <strong>{block.model.name}</strong>
                                    <small>{DAY.format(block.madeAt)}</small>
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            </section>
        </div>
    );
}
