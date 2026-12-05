'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import type { ScreenControllerProps } from '@/components/screens/types';
import BlockViewer from '@/components/blocks/BlockViewer';
import BlockFlatPreview from '@/components/blocks/BlockFlatPreview';
import { BLOCK_SETS, blockShape, findBlockPlace, type BlockPlace } from '@/lib/blocks/blockCatalog';
import { collectBlock, listCollected, setProgress, slotState, visitedPlaceKeys, type CollectedBlock } from '@/lib/blocks/blockBook';
import { useTravelAccountSync, useTravelIdentity } from '@/lib/travel/useTravelAccountSync';

const DAY = new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' });

/** 내 성지 도감 (새 화면 /view/BLOCK_BOOK). 방문 표시한 성지의 블록 기념품을 받고 모아 본다. */
export default function BlockBookScreen(_props: ScreenControllerProps) {
    const identity = useTravelIdentity();
    if (identity === 'loading') return <p role="status">로그인 상태를 확인하는 중…</p>;
    return <BlockBookContent key={identity} />;
}

function BlockBookContent() {
    const router = useRouter();
    const accountSync = useTravelAccountSync();
    const [collected, setCollected] = useState<CollectedBlock[] | null>(null);
    const [visited, setVisited] = useState<Set<string>>(new Set());
    const [openKey, setOpenKey] = useState<string | null>(null);

    const reload = useCallback(() => {
        setCollected(listCollected());
        setVisited(visitedPlaceKeys());
    }, []);

    useEffect(() => {
        queueMicrotask(reload);
        // 계정과 맞추는 일이 뒤늦게 끝나도(다른 기기에서 받은 블록) 화면이 따라오게 한다.
        window.addEventListener('kride:travel-sync-state', reload);
        return () => window.removeEventListener('kride:travel-sync-state', reload);
    }, [reload, accountSync.version]);

    if (collected === null) return <div className="page-wrap block-book"><p role="status">도감을 불러오는 중…</p></div>;

    const receive = (place: BlockPlace) => {
        if (!collectBlock(place.placeKey)) return;
        reload();
        setOpenKey(place.placeKey);
    };
    const openPlace = openKey ? findBlockPlace(openKey) : undefined;
    const openBlock = openKey ? collected.find((block) => block.placeKey === openKey) : undefined;
    const openShape = openBlock ? blockShape(openBlock.blockId) : undefined;
    const saveNote = accountSync.state === 'guest'
        ? '이 기기에만 저장돼요. 로그인하면 계정에 저장돼요.'
        : accountSync.state === 'synced' ? '내 계정에 저장돼요.' : '이 기기에 먼저 저장하고, 연결되면 계정에 올려요.';

    return (
        <div className="page-wrap block-book">
            <header className="trip-live__head">
                <div>
                    <span className="trip-live__eyebrow">마이 · 블록 기념품</span>
                    <h1>내 성지 도감</h1>
                    <p>여행 중 &lsquo;방문함&rsquo;으로 표시한 성지의 블록을 받을 수 있어요. {saveNote}</p>
                </div>
            </header>

            {BLOCK_SETS.map((set) => {
                const progress = setProgress(set, collected);
                return (
                    <section key={set.id} className="block-book__set" aria-labelledby={`block-set-${set.id}`}>
                        <div className="block-book__set-head">
                            <div>
                                <h2 id={`block-set-${set.id}`}>{set.title}</h2>
                                <p>{set.subtitle}</p>
                            </div>
                            <strong>{progress.total}곳 중 {progress.got}곳</strong>
                        </div>
                        <div className="block-book__bar" role="progressbar" aria-label={`${set.title} 채움률`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.percent}>
                            <span style={{ width: `${progress.percent}%` }} />
                        </div>
                        <ul className="block-book__grid">
                            {set.places.map((place) => {
                                const state = slotState(place, collected, visited);
                                const shape = blockShape(place.blockId);
                                const picture = shape ? <BlockFlatPreview model={shape} decorative /> : null;
                                if (state === 'locked') {
                                    return (
                                        <li key={place.placeKey} className="block-slot block-slot--locked">
                                            <div className="block-slot__picture">{picture}</div>
                                            <strong>{place.title}</strong>
                                            <small>아직 못 받았어요</small>
                                        </li>
                                    );
                                }
                                const got = state === 'collected' ? collected.find((block) => block.placeKey === place.placeKey) : undefined;
                                return (
                                    <li key={place.placeKey} className={`block-slot block-slot--${state}`}>
                                        <button type="button" className="block-slot__button"
                                            aria-expanded={got ? openKey === place.placeKey : undefined}
                                            onClick={() => (got ? setOpenKey(openKey === place.placeKey ? null : place.placeKey) : receive(place))}>
                                            <span className="block-slot__picture">{picture}</span>
                                            <strong>{place.title}</strong>
                                            <small>{got ? `${DAY.format(got.collectedAt)}에 받음` : '방문했어요 · 블록 받기'}</small>
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    </section>
                );
            })}

            {openPlace && openBlock && openShape && (
                <section className="block-book__detail" aria-label={`${openPlace.title} 블록`}>
                    <div className="block-book__detail-head">
                        <h2>{openPlace.title}</h2>
                        <button type="button" className="trip-btn" onClick={() => setOpenKey(null)}>닫기</button>
                    </div>
                    <BlockViewer model={openShape} />
                    <dl className="block-preview__facts">
                        <div><dt>블록</dt><dd>{openShape.name}</dd></div>
                        <div><dt>받은 날</dt><dd>{DAY.format(openBlock.collectedAt)}</dd></div>
                        <div><dt>장소</dt><dd>{openPlace.addr}</dd></div>
                    </dl>
                </section>
            )}

            <div className="block-book__actions">
                <button type="button" className="trip-btn trip-btn--primary" onClick={() => router.push('/view/TOUR_EXPLORE')}>탐색에서 성지 찾기</button>
                <button type="button" className="trip-btn" onClick={() => router.push('/view/TRIP_LOG')}>내 여행 보기</button>
            </div>
            <p className="trip-live__note">블록은 장소 종류를 본뜬 모양이에요. 받은 블록은 지워지지 않아요.</p>
        </div>
    );
}
