'use client';

import { useEffect, useState } from 'react';

// 성지·맛집 카드의 「가까운 전철역 2곳 · 걸어서 N분」 한 줄 (2026-12-13 도착 키링 가이드 2번).
// 도착 카드와 같은 서버 창구 /api/transit/nearby 를 쓴다. 걷는 시간은 서버가 1분 67m 로 센다.
// 좌표가 없거나, 실패하거나, 가까운 역이 없으면 아무것도 그리지 않는다.

type Station = { station: string; walk: number };

export default function NearbyStationLine({ lat, lng }: { lat?: number; lng?: number }) {
  const [stations, setStations] = useState<Station[] | null>(null);
  const [mock, setMock] = useState(false);

  useEffect(() => {
    if (typeof lat !== 'number' || typeof lng !== 'number') return;
    const controller = new AbortController();
    fetch(`/api/transit/nearby?${new URLSearchParams({ lat: String(lat), lng: String(lng) })}`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((near) => {
        const list = Array.isArray(near?.subway) ? near.subway : [];
        setStations(list.filter((s: Station) => s?.station).slice(0, 2));
        setMock(near?.mode?.subway === 'mock');
      })
      .catch(() => setStations([]));
    return () => controller.abort();
  }, [lat, lng]);

  if (!stations || stations.length === 0) return null;
  const label = (name: string) => (name.includes('역') ? name : `${name}역`);
  return (
    <p className="nearby-station-line">
      <span aria-hidden="true">🚇 </span>
      가까운 역 · {stations.map((s) => `${label(s.station)} 걸어서 ${s.walk}분`).join(' · ')}
      {mock && <span className="nearby-station-line__mock"> (가상 정보)</span>}
    </p>
  );
}
