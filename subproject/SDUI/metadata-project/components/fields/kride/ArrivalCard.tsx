'use client';

import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { fetchArrival, liveEta, readTransitCoords, spareMessage, type ArrivalResult } from '@/lib/transit/arrival';

// ARRIVAL_CARD — 코스 장소에서 다음 장소로 나설 때 「가장 빠른 차」를 보여 준다.
// 모양은 Me 01-History/2026-12-13_도착_키링_디자인_레퍼런스 의 프로토타입 카드(진한 표지 + 정류장 점 막대 + 큰 남은 시간).
// 좌표가 없는 장소에는 아무것도 그리지 않는다.

const REFRESH_MS = 60_000;

interface Props {
  id?: string;
  meta?: any;
  data?: Record<string, any>;
}

export default function ArrivalCard({ id, data }: Props) {
  const coords = readTransitCoords(data);
  const lat = coords?.lat;
  const lng = coords?.lng;
  const rootRef = useRef<HTMLElement>(null);
  // IntersectionObserver 가 없는 환경(오래된 브라우저·테스트)에서는 바로 불러온다.
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === 'undefined');
  const [result, setResult] = useState<ArrivalResult | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'empty' | 'error'>('idle');
  const [now, setNow] = useState(() => Date.now());

  // 화면에 들어올 때 처음 불러온다(코스가 길어도 보이는 카드만 묻는다).
  useEffect(() => {
    if (lat === undefined) return;
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { setVisible(true); io.disconnect(); }
    }, { rootMargin: '120px' });
    io.observe(el);
    return () => io.disconnect();
  }, [lat]);

  useEffect(() => {
    if (!visible || lat === undefined || lng === undefined) return;
    let alive = true;
    const controller = new AbortController();
    const load = () => {
      setState((s) => (s === 'ready' ? s : 'loading'));
      fetchArrival(lat, lng, controller.signal)
        .then((next) => {
          if (!alive) return;
          setResult(next);
          setState(next && next.rows.length > 0 ? 'ready' : 'empty');
        })
        .catch(() => { if (alive) setState('error'); });
    };
    load();
    const refresh = setInterval(() => { if (typeof document === 'undefined' || !document.hidden) load(); }, REFRESH_MS);
    return () => { alive = false; controller.abort(); clearInterval(refresh); };
  }, [visible, lat, lng]);

  useEffect(() => {
    if (state !== 'ready') return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [state]);

  if (!coords) return null;

  if (state !== 'ready' || !result) {
    return (
      <div ref={rootRef as React.RefObject<HTMLDivElement>} id={id} className="arrival-card arrival-card--quiet" data-state={state} aria-live="polite">
        {state === 'error' ? '가까운 역의 차 정보를 지금 받지 못했어요'
          : state === 'empty' ? '걸어갈 만한 거리에 역·정류장이 없어요'
          : '가까운 역에 오는 차를 찾는 중…'}
      </div>
    );
  }

  const elapsed = Math.max(0, Math.floor((now - result.at) / 1000));
  const [first, ...rest] = result.rows;
  const firstLive = liveEta(first, elapsed);
  const say = spareMessage(firstLive.minutes, result.stop.walk, first.msg);
  const hurry = say === '지금 나가요' || say === '다음 차 타요';
  const label = result.stop.kind === 'subway' ? 'METRO' : 'BUS';
  const line = first.kind === 'T' ? first.line : first.name;
  // 화면 선로는 4칸이다. 흐른 시간만큼 차를 내 정류장 쪽으로 옮긴다.
  const pos = firstLive.minutes === null ? first.pos : Math.max(0, Math.min(100, Math.round(100 - (firstLive.minutes / 2) * 25)));

  return (
    <article ref={rootRef} id={id} className="arrival-card" aria-label={`${result.stop.name}에서 다음 장소로 가는 차`}>
      <div className="arrival-card__cover">
        <div className="arrival-card__top">
          <div className="arrival-card__route">
            <small>{label} · {line || result.stop.name}</small>
            <strong>{result.stop.name} · {first.name}</strong>
          </div>
          <div className="arrival-card__eta" aria-label={`남은 시간 ${firstLive.eta}`}>
            {firstLive.eta.endsWith('분') ? <>{firstLive.eta.slice(0, -1)}<small>분</small></> : firstLive.eta}
          </div>
        </div>
        <div className="arrival-card__track" aria-hidden="true">
          <i className="arrival-card__stop" style={{ left: '0%' }} />
          <i className="arrival-card__stop" style={{ left: '24%' }} />
          <i className="arrival-card__stop" style={{ left: '48%' }} />
          <i className="arrival-card__stop" style={{ left: '72%' }} />
          <i className="arrival-card__mine" />
          <i className="arrival-card__veh" style={{ left: `calc(${pos}% * .86)` }} />
        </div>
      </div>
      <div className="arrival-card__body">
        <p className="arrival-card__walk">
          걸어서 {result.stop.walk}분 · <span className={`arrival-card__say${hurry ? ' arrival-card__say--hurry' : ''}`}>{say}</span>
        </p>
        <div className="arrival-card__chips">
          <span className="arrival-card__chip">{first.status}</span>
          {first.toward && <span className="arrival-card__chip">{first.toward}</span>}
          {result.mock
            ? <span className="arrival-card__chip arrival-card__chip--mock">가상 정보</span>
            : <span className="arrival-card__chip arrival-card__chip--live">실시간</span>}
        </div>
        {rest.length > 0 && (
          <p className="arrival-card__next">
            다음 차 {rest.map((row) => `${row.name} ${liveEta(row, elapsed).eta}`).join(' · ')}
          </p>
        )}
      </div>
    </article>
  );
}
