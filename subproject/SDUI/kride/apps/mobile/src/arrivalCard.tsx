import type React from 'react';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { SduiLeafProps } from '@kride/core';

// ARRIVAL_CARD (모바일) — 코스 장소에서 다음 장소로 나설 때 「가장 빠른 차」.
// 웹 components/fields/kride/ArrivalCard.tsx 와 같은 서버 창구(/api/transit/nearby, /api/transit/arrivals)와 모양을 쓴다.
// 좌표가 없는 장소에는 아무것도 그리지 않는다. 좌표는 요청에만 싣고 저장하지 않는다.

type Row = {
  kind: 'T' | 'B'; name: string; line: string; toward: string; eta: string; etaSec: number;
  pos: number; status: string; extra: string; msg: string; gone: boolean;
};
type Stop = { kind: 'subway' | 'bus'; name: string; walk: number };
export type ArrivalResult = { stop: Stop; rows: Row[]; mock: boolean; at: number };

const REFRESH_MS = 60_000;

const toNumber = (value: unknown): number | undefined => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
};

/** 장소 좌표. 한국 밖이거나 없으면 null. */
export function readTransitCoords(place: Record<string, any> | null | undefined): { lat: number; lng: number } | null {
  if (!place) return null;
  const lat = toNumber(place.lat ?? place.latitude ?? place.mapY ?? place.y);
  const lng = toNumber(place.lng ?? place.lon ?? place.longitude ?? place.mapX ?? place.x);
  if (lat === undefined || lng === undefined) return null;
  if (lat < 33 || lat > 39 || lng < 124 || lng > 132) return null;
  return { lat, lng };
}

/**
 * 도착 카드 서버 주소. 앱의 기본 API 주소(EXPO_PUBLIC_API_BASE)가 예전 서버를 가리켜도
 * 도착 카드는 /api/transit 이 있는 서버(EXPO_PUBLIC_TRANSIT_API_BASE)로 묻는다.
 */
export const transitBase = (apiBase: string) => process.env.EXPO_PUBLIC_TRANSIT_API_BASE || apiBase;

const getJson = async (url: string, signal?: AbortSignal) => {
  const res = await fetch(url, { headers: { Accept: 'application/json' }, signal });
  if (!res.ok) throw new Error(`transit_${res.status}`);
  return res.json();
};

/** 좌표 → 가장 가까운 역(없으면 버스 정류소) → 지금 오는 차. 탈 곳이 없으면 null. */
export async function fetchArrival(apiBase: string, lat: number, lng: number, signal?: AbortSignal): Promise<ArrivalResult | null> {
  const base = transitBase(apiBase);
  const near = await getJson(`${base}/api/transit/nearby?lat=${lat}&lng=${lng}`, signal);
  const subway = Array.isArray(near?.subway) ? near.subway[0] : undefined;
  const bus = Array.isArray(near?.bus) ? near.bus[0] : undefined;
  let stop: Stop;
  let query: string;
  let placeMock: boolean;
  if (subway?.station) {
    stop = { kind: 'subway', name: String(subway.station).includes('역') ? String(subway.station) : `${subway.station}역`, walk: Number(subway.walk) || 0 };
    query = `type=subway&station=${encodeURIComponent(String(subway.station))}&walk=${stop.walk}`;
    placeMock = near?.mode?.subway === 'mock';
  } else if (bus?.id) {
    stop = { kind: 'bus', name: String(bus.name), walk: Number(bus.walk) || 0 };
    query = `type=gbus&stop=${encodeURIComponent(String(bus.id))}&walk=${stop.walk}`;
    placeMock = near?.mode?.bus === 'mock';
  } else {
    return null;
  }
  const arrivals = await getJson(`${base}/api/transit/arrivals?${query}`, signal);
  return { stop, rows: Array.isArray(arrivals?.rows) ? arrivals.rows : [], mock: placeMock || arrivals?.mode === 'mock', at: Date.now() };
}

const liveEta = (row: Row, elapsedSec: number): { eta: string; minutes: number | null } => {
  if (row.gone || row.etaSec < 0) return { eta: row.eta, minutes: null };
  const left = Math.max(0, row.etaSec - elapsedSec);
  if (left <= 30) return { eta: '곧', minutes: 0 };
  const minutes = Math.ceil(left / 60);
  return { eta: `${minutes}분`, minutes };
};

const spareMessage = (minutes: number | null, walk: number, fallback: string) => {
  if (minutes === null) return fallback;
  if (minutes === 0) return walk > 1 ? '다음 차 타요' : '지금 타요';
  const spare = minutes - walk;
  return spare < 0 ? '다음 차 타요' : spare <= 1 ? '지금 나가요' : spare <= 4 ? '슬슬 준비해요' : '여유 있어요';
};

/** realOnly: 진짜로 오는 차가 있을 때만 그린다. 열쇠가 없는 서버가 주는 가상 정보나 찾는 중·없음 안내는 그리지 않는다. */
export const ArrivalCardLeaf: React.FC<SduiLeafProps & { realOnly?: boolean }> = ({ data, apiBase = '', testID, realOnly = false }) => {
  const coords = readTransitCoords(data);
  const lat = coords?.lat;
  const lng = coords?.lng;
  const [result, setResult] = useState<ArrivalResult | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'empty' | 'error'>('loading');
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (lat === undefined || lng === undefined) return;
    let alive = true;
    const controller = new AbortController();
    const load = () => {
      fetchArrival(apiBase, lat, lng, controller.signal)
        .then((next) => {
          if (!alive) return;
          setResult(next);
          setState(next && next.rows.length > 0 ? 'ready' : 'empty');
        })
        .catch(() => { if (alive) setState('error'); });
    };
    load();
    const refresh = setInterval(load, REFRESH_MS);
    return () => { alive = false; controller.abort(); clearInterval(refresh); };
  }, [apiBase, lat, lng]);

  useEffect(() => {
    if (state !== 'ready') return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [state]);

  if (!coords) return null;
  if (realOnly && (state !== 'ready' || !result || result.mock)) return null;

  if (state !== 'ready' || !result) {
    return (
      <View testID={testID ?? 'arrival-card'} style={[styles.card, styles.quiet]}>
        <Text style={styles.quietText}>
          {state === 'error' ? '가까운 역의 차 정보를 지금 받지 못했어요'
            : state === 'empty' ? '걸어갈 만한 거리에 역·정류장이 없어요'
            : '가까운 역에 오는 차를 찾는 중…'}
        </Text>
      </View>
    );
  }

  const elapsed = Math.max(0, Math.floor((now - result.at) / 1000));
  const [first, ...rest] = result.rows;
  const live = liveEta(first, elapsed);
  const say = spareMessage(live.minutes, result.stop.walk, first.msg);
  const hurry = say === '지금 나가요' || say === '다음 차 타요';
  const pos = live.minutes === null ? first.pos : Math.max(0, Math.min(100, Math.round(100 - (live.minutes / 2) * 25)));
  const line = first.kind === 'T' ? first.line : first.name;

  return (
    <View testID={testID ?? 'arrival-card'} style={styles.card} accessibilityLabel={`${result.stop.name}에서 다음 장소로 가는 차`}>
      <View style={styles.cover}>
        <View style={styles.top}>
          <View style={styles.route}>
            <Text style={styles.label}>{`${result.stop.kind === 'subway' ? 'METRO' : 'BUS'} · ${line || result.stop.name}`}</Text>
            <Text style={styles.title} numberOfLines={1}>{`${result.stop.name} · ${first.name}`}</Text>
          </View>
          <Text style={styles.eta} accessibilityLabel={`남은 시간 ${live.eta}`}>{live.eta}</Text>
        </View>
        <View style={styles.track}>
          <View style={styles.dots} />
          {[0, 24, 48, 72].map((left) => <View key={left} style={[styles.stop, { left: `${left}%` }]} />)}
          <View style={styles.mine} />
          <View style={[styles.veh, { left: `${pos * 0.86}%` }]} />
        </View>
      </View>
      <View style={styles.body}>
        <View style={styles.walkRow}>
          <Text style={styles.walk}>{`걸어서 ${result.stop.walk}분 · `}</Text>
          <Text style={[styles.say, hurry && styles.sayHurry]}>{say}</Text>
        </View>
        <View style={styles.chips}>
          <Text style={styles.chip}>{first.status}</Text>
          {first.toward ? <Text style={styles.chip}>{first.toward}</Text> : null}
          <Text style={[styles.chip, result.mock ? styles.chipMock : styles.chipLive]}>{result.mock ? '가상 정보' : '실시간'}</Text>
        </View>
        {rest.length > 0 ? (
          <Text style={styles.next}>{`다음 차 ${rest.map((row) => `${row.name} ${liveEta(row, elapsed).eta}`).join(' · ')}`}</Text>
        ) : null}
      </View>
    </View>
  );
};

// 색은 도착 키링 프로토타입(학습 사이트 화면 틀 ink/signal)과 같다. KMovement 색으로 옮기는 일은 가이드 6번.
const INK = '#0f172a';
const SIGNAL = '#38bdf8';
const ON_INK_SUB = '#94a3b8';

const styles = StyleSheet.create({
  card: { borderColor: 'rgba(148,163,184,0.35)', borderRadius: 14, borderWidth: 1, marginTop: 8, overflow: 'hidden', backgroundColor: '#111827' },
  quiet: { backgroundColor: 'transparent', borderStyle: 'dashed', paddingHorizontal: 12, paddingVertical: 10 },
  quietText: { color: '#9ca3af', fontSize: 12 },
  cover: { backgroundColor: INK, gap: 10, paddingHorizontal: 14, paddingBottom: 10, paddingTop: 12 },
  top: { alignItems: 'flex-start', flexDirection: 'row', gap: 12, justifyContent: 'space-between' },
  route: { flex: 1, minWidth: 0 },
  label: { color: SIGNAL, fontSize: 11, fontWeight: '700', letterSpacing: 0.6 },
  title: { color: '#ffffff', fontSize: 15, fontWeight: '700', marginTop: 2 },
  eta: { color: '#ffffff', fontSize: 30, fontWeight: '800' },
  track: { height: 22, position: 'relative' },
  dots: { borderColor: ON_INK_SUB, borderStyle: 'dotted', borderTopWidth: 2, left: 0, position: 'absolute', right: 10, top: 15 },
  stop: { backgroundColor: INK, borderColor: ON_INK_SUB, borderRadius: 4, borderWidth: 2, height: 8, position: 'absolute', top: 12, width: 8 },
  mine: { backgroundColor: '#ffffff', height: 14, position: 'absolute', right: 0, top: 3, width: 2 },
  veh: { backgroundColor: SIGNAL, borderRadius: 4, height: 16, position: 'absolute', top: 2, width: 26 },
  body: { gap: 6, paddingHorizontal: 14, paddingBottom: 12, paddingTop: 10 },
  walkRow: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap' },
  walk: { color: '#f9fafb', fontSize: 13, fontWeight: '600' },
  say: { backgroundColor: '#dcfce7', borderRadius: 999, color: '#16a34a', fontSize: 13, fontWeight: '700', overflow: 'hidden', paddingHorizontal: 10, paddingVertical: 1 },
  sayHurry: { backgroundColor: '#fef3c7', color: '#b45309' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  chip: { backgroundColor: '#f1f5f9', borderRadius: 999, color: '#475569', fontSize: 11, overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 1 },
  chipLive: { backgroundColor: '#dbeafe', color: '#1d4ed8', fontWeight: '700' },
  chipMock: { backgroundColor: '#fef3c7', color: '#92400e', fontWeight: '700' },
  next: { color: '#9ca3af', fontSize: 12 },
});
