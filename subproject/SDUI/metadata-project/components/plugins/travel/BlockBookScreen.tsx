'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ScreenControllerProps } from '@/components/screens/types';
import BlockViewer from '@/components/blocks/BlockViewer';
import BlockFlatPreview from '@/components/blocks/BlockFlatPreview';
import { BLOCK_SETS, blockShape, findBlockPlace, findBlockSet, placeRegion, type BlockPlace } from '@/lib/blocks/blockCatalog';
import { collectBlock, listCollected, setProgress, slotInfo, visitedPlaceKeys, type CollectedBlock } from '@/lib/blocks/blockBook';
import { COLLECT_RADIUS_M, distanceMeters, formatDistance, readBlockLocation, type BlockLocation } from '@/lib/blocks/blockLocation';
import { useTravelAccountSync, useTravelIdentity } from '@/lib/travel/useTravelAccountSync';
import VerificationBadge from './VerificationBadge';
import MinecraftLinkPanel from './MinecraftLinkPanel';

const DAY = new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' });

const FALLBACK_NOTE = `방문 체크한 성지의 블록은 받을 수 있지만 '위치 확인 안 됨'으로 남아요.`;

/** 아직 못 받은 곳 가운데 가장 가까운 성지. 도감 전체(모든 묶음)에서 고른다. */
function nearestLeft(location: { lat: number; lng: number }, collected: CollectedBlock[]): { place: BlockPlace; meters: number } | undefined {
    return BLOCK_SETS.flatMap((set) => set.places)
        .filter((place) => !collected.some((block) => block.placeKey === place.placeKey))
        .map((place) => ({ place, meters: distanceMeters(location, place) }))
        .sort((a, b) => a.meters - b.meters)[0];
}

/** 안내 문장에 쓰는 장소 이름. 아티스트별 묶음의 장소면 아티스트를 붙인다. */
function placeLabel(place: BlockPlace): string {
    const artist = findBlockSet(place.placeKey)?.artist;
    return artist ? `${place.title}(${artist})` : place.title;
}

/** 위치 안내 한 줄. */
function locationNote(location: BlockLocation, collected: CollectedBlock[]): string {
    switch (location.status) {
        case 'idle': return `성지 ${COLLECT_RADIUS_M}m 안에 있으면 블록을 받을 수 있어요. 위치는 이 기기에서 거리 계산에만 써요.`;
        case 'asking': return '위치를 확인하는 중…';
        case 'denied': return `위치를 쓸 수 없어요(허락되지 않음). ${FALLBACK_NOTE}`;
        case 'unavailable': return `위치를 알아내지 못했어요. ${FALLBACK_NOTE}`;
        case 'imprecise': return `위치가 정확하지 않아요(오차 약 ${location.accuracy}m). ${FALLBACK_NOTE}`;
        case 'ok': {
            const left = nearestLeft(location, collected);
            if (!left) return '위치를 확인했어요. 이 도감의 블록을 모두 받았어요.';
            return left.meters <= COLLECT_RADIUS_M
                ? `${placeLabel(left.place)}에 도착했어요. 블록을 받아 보세요.`
                : `위치를 확인했어요. 가장 가까운 성지는 ${placeLabel(left.place)} · ${formatDistance(left.meters)}`;
        }
    }
}

/** 내 성지 도감 (새 화면 /view/BLOCK_BOOK). 성지 반경 안에 있을 때 블록 기념품을 받고 모아 본다. */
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
    /** 지금 보고 있는 묶음. 처음에는 기본 묶음이다. */
    const [setId, setSetId] = useState(BLOCK_SETS[0].id);
    const [location, setLocation] = useState<BlockLocation>({ status: 'idle' });
    /** 방금 받은 칸. 이 칸을 열어 둔 동안 쌓이는 연출과 축하 문구를 보여 준다. */
    const [justGot, setJustGot] = useState<string | null>(null);
    const detailRef = useRef<HTMLElement>(null);
    const alive = useRef(true);
    useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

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

    const choose = (id: string) => {
        setSetId(id);
        // 다른 묶음의 블록을 열어 둔 채로 옮겨 가면 닫는다.
        setOpenKey((key) => (key && findBlockSet(key)?.id !== id ? null : key));
    };
    const checkLocation = async () => {
        setLocation({ status: 'asking' });
        const next = await readBlockLocation();
        if (!alive.current) return;
        setLocation(next);
        // 다른 아티스트의 성지에 와 있으면 그 묶음을 열어 준다. 안 그러면 받을 칸이 안 보인다.
        const left = next.status === 'ok' ? nearestLeft(next, listCollected()) : undefined;
        const here = left && left.meters <= COLLECT_RADIUS_M ? findBlockSet(left.place.placeKey) : undefined;
        if (here) choose(here.id);
    };
    const open = (placeKey: string | null) => { setOpenKey(placeKey); setJustGot(null); };
    const receive = (place: BlockPlace) => {
        if (!collectBlock(place.placeKey, location)) {
            // 확인한 위치가 오래됐다. 다시 확인하게 한다.
            setLocation({ status: 'idle' });
            return;
        }
        reload();
        setOpenKey(place.placeKey);
        setJustGot(place.placeKey);
        queueMicrotask(() => detailRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }));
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
                    <p>성지에 가서 위치를 확인하면 블록을 받을 수 있어요. {saveNote}</p>
                </div>
            </header>

            <section className="block-book__where" data-status={location.status} aria-label="내 위치">
                <p role="status">{locationNote(location, collected)}</p>
                <button type="button" className="trip-btn trip-btn--primary" disabled={location.status === 'asking'} onClick={checkLocation}>
                    {location.status === 'idle' || location.status === 'asking' ? '내 위치 확인' : '위치 다시 확인'}
                </button>
            </section>

            <div className="block-book__artists" role="group" aria-label="아티스트 고르기">
                {BLOCK_SETS.map((set) => {
                    const { got, total } = setProgress(set, collected);
                    const ready = set.places.filter((place) => slotInfo(place, collected, visited, location).state === 'available').length;
                    return (
                        <button key={set.id} type="button" className="block-book__artist" aria-pressed={set.id === setId} onClick={() => choose(set.id)}>
                            {set.artist ?? '기본'} <span>{got}/{total}</span>
                            {ready > 0 && <em>받기 {ready}</em>}
                        </button>
                    );
                })}
            </div>

            {BLOCK_SETS.filter((set) => set.id === setId).map((set) => {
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
                                const slot = slotInfo(place, collected, visited, location);
                                const shape = blockShape(place.blockId);
                                const picture = shape ? <BlockFlatPreview model={shape} decorative /> : null;
                                const about = set.artist && (
                                    <>
                                        <small className="block-slot__where">{placeRegion(place.addr)}{place.shop ? ' · 가게' : ''}</small>
                                        {place.note && <small className="block-slot__where">{place.note}</small>}
                                        {place.unofficial && <VerificationBadge status="UNOFFICIAL" />}
                                    </>
                                );
                                if (slot.state === 'locked') {
                                    return (
                                        <li key={place.placeKey} className="block-slot block-slot--locked">
                                            <div className="block-slot__picture">{picture}</div>
                                            <strong>{place.title}</strong>
                                            {about}
                                            <small>{slot.distanceM === undefined ? '아직 못 받았어요' : `${formatDistance(slot.distanceM)} 떨어져 있어요`}</small>
                                        </li>
                                    );
                                }
                                const got = slot.state === 'collected' ? collected.find((block) => block.placeKey === place.placeKey) : undefined;
                                return (
                                    <li key={place.placeKey} className={`block-slot block-slot--${slot.state}`}>
                                        <button type="button" className="block-slot__button"
                                            aria-expanded={got ? openKey === place.placeKey : undefined}
                                            onClick={() => (got ? open(openKey === place.placeKey ? null : place.placeKey) : receive(place))}>
                                            <span className="block-slot__picture">{picture}</span>
                                            <strong>{place.title}</strong>
                                            {about}
                                            <small>{got ? `${DAY.format(got.collectedAt)}에 받음` : slot.state === 'available' && slot.proof === 'location' ? '여기 있어요 · 블록 받기' : '방문 체크 · 블록 받기'}</small>
                                            {(got ? got.proof === 'visit' : slot.state === 'available' && slot.proof === 'visit') && <em className="block-slot__mark">위치 확인 안 됨</em>}
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    </section>
                );
            })}

            {openPlace && openBlock && openShape && (
                <section ref={detailRef} className={`block-book__detail${justGot === openKey ? ' block-book__detail--new' : ''}`} aria-label={`${openPlace.title} 블록`}>
                    <div className="block-book__detail-head">
                        <h2>{openPlace.title}</h2>
                        <button type="button" className="trip-btn" onClick={() => open(null)}>닫기</button>
                    </div>
                    {justGot === openKey && <p className="block-book__got" role="status">{openShape.name} 블록을 받았어요!</p>}
                    <BlockViewer model={openShape} assemble={justGot === openKey} />
                    <dl className="block-preview__facts">
                        <div><dt>블록</dt><dd>{openShape.name}</dd></div>
                        <div><dt>받은 날</dt><dd>{DAY.format(openBlock.collectedAt)}</dd></div>
                        <div><dt>장소</dt><dd>{openPlace.addr}</dd></div>
                        <div><dt>확인</dt><dd>{openBlock.proof === 'location' ? `위치 확인됨 (성지 ${COLLECT_RADIUS_M}m 안)` : '위치 확인 안 됨 (방문 체크로 받음)'}</dd></div>
                    </dl>
                </section>
            )}

            {accountSync.state !== 'guest' && <MinecraftLinkPanel />}

            <div className="block-book__actions">
                <button type="button" className="trip-btn trip-btn--primary" onClick={() => router.push('/view/TOUR_EXPLORE')}>탐색에서 성지 찾기</button>
                <button type="button" className="trip-btn" onClick={() => router.push('/view/TRIP_LOG')}>내 여행 보기</button>
                <button type="button" className="trip-btn" onClick={() => router.push('/view/BLOCK_PHOTO')}>사진으로 블록 만들기</button>
            </div>
            <p className="trip-live__note">블록은 장소 종류를 본뜬 모양이에요. 받은 블록은 지워지지 않아요. 가게에서는 물건을 사지 않아도 {COLLECT_RADIUS_M}m 안이면 받을 수 있어요.</p>
        </div>
    );
}
