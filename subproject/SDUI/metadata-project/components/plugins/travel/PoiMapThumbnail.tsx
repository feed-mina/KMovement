'use client';

import {useEffect, useRef, useState, type ReactNode} from 'react';
import {loadKakaoMaps} from '@/components/fields/kride/maps/loadKakaoMaps';

interface PoiMapThumbnailProps {
    lat: number;
    lng: number;
    title: string;
    /** 지도를 아직 못 그렸거나 못 그리는 경우(키 없음, SDK 실패) 보여 줄 자리표시자. */
    fallback: ReactNode;
}

/**
 * 사진이 없는 장소 카드에 그 장소 주변의 작은 지도 그림을 보여 준다.
 *
 * <p>성지 9천여 곳 대부분이 TourAPI 사진이 없는 작은 가게·골목이라 첫 글자 카드만 늘어서 있었다.
 * 카카오 StaticMap 은 지도 타일을 이미지 한 장으로 받아 오므로 카드 여러 장에 써도 가볍고,
 * 남의 사진을 가져오지 않아 저작권 문제가 없다.</p>
 *
 * <p>화면에 들어온 카드만 그린다. IntersectionObserver 가 없는 환경(테스트·옛 브라우저)에서는
 * 자리표시자를 그대로 둔다 — 실패해도 지금과 같은 화면으로 떨어진다.</p>
 */
export default function PoiMapThumbnail({lat, lng, title, fallback}: PoiMapThumbnailProps) {
    const hostRef = useRef<HTMLSpanElement>(null);
    const mapRef = useRef<HTMLSpanElement>(null);
    const [visible, setVisible] = useState(false);
    const [ready, setReady] = useState(false);

    useEffect(() => {
        const host = hostRef.current;
        if (!host || typeof IntersectionObserver === 'undefined') return;
        const observer = new IntersectionObserver((entries) => {
            if (entries.some((entry) => entry.isIntersecting)) {
                setVisible(true);
                observer.disconnect();
            }
        }, {rootMargin: '200px'});
        observer.observe(host);
        return () => observer.disconnect();
    }, []);

    useEffect(() => {
        if (!visible) return;
        let cancelled = false;
        loadKakaoMaps(process.env.NEXT_PUBLIC_KAKAO_MAP_APP_KEY ?? '')
            .then((kakao) => {
                const container = mapRef.current;
                if (cancelled || !container || !kakao?.maps?.StaticMap) return;
                container.innerHTML = '';
                const position = new kakao.maps.LatLng(lat, lng);
                new kakao.maps.StaticMap(container, {center: position, level: 4, marker: {position}});
                setReady(true);
            })
            .catch(() => {
                // 지도를 못 그리면 자리표시자를 그대로 둔다.
            });
        return () => {
            cancelled = true;
        };
    }, [visible, lat, lng]);

    return (
        <span
            ref={hostRef}
            role={ready ? 'img' : undefined}
            aria-label={ready ? `${title} 위치 지도` : undefined}
            data-testid="poi-map-thumbnail"
            style={{position: 'relative', display: 'block', width: '100%', height: '100%'}}
        >
            {!ready && fallback}
            <span
                ref={mapRef}
                aria-hidden="true"
                style={{
                    position: 'absolute',
                    inset: 0,
                    display: 'block',
                    // StaticMap 은 지도 안을 눌러도 카카오맵으로 나가는 링크가 생긴다. 카드 클릭(상세 열기)을 막지 않게 한다.
                    pointerEvents: 'none',
                    visibility: ready ? 'visible' : 'hidden',
                }}
            />
            {ready && (
                <span
                    aria-hidden="true"
                    style={{
                        position: 'absolute', right: 6, bottom: 6, padding: '1px 6px', borderRadius: 999,
                        background: 'rgba(255,255,255,.9)', color: '#555', fontSize: 10, fontWeight: 600,
                    }}
                >
                    지도
                </span>
            )}
        </span>
    );
}
