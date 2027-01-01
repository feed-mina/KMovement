/**
 * 공연 날 홈 맨 위 (2027-01-01 가이드 6단계, 시안 5번). 웹과 앱이 같은 파일을 쓴다(tests/lib/concertsSync.test.ts).
 * 저장한 여행에 오늘 공연이 있으면, 지금 할 일을 하나만 고른다. 입장 시작과 끝나는 시간은 자료가 없어서 말하지 않는다.
 */
import { ARRIVE_BEFORE, eventIdOfStop, legBetween, minutesOf, type Leg } from './showCourse';
import { venueOf, type Venue } from './venues';

type DayStop = { id: string; title: string; addr?: string; lat: number; lng: number; status: string; plannedTime?: string };
type DayTrip = { travelDate: string; createdAt: number; stops: DayStop[] };
export type Place = { title: string; lat: number; lng: number };
export type ShowDay = { eventId: number; name: string; venue: string; known?: Venue; place: Place; showAt?: number; before: DayStop[] };
export type Now =
  | { kind: 'stop'; stop: DayStop; at?: number }
  | { kind: 'go'; leg?: Leg; from?: string }
  | { kind: 'show' };

/** 오늘 공연이 든 여행. 여러 개면 가장 나중에 만든 것. */
export const findShowDay = (trips: DayTrip[], today: string): ShowDay | undefined => {
  for (const trip of [...trips].filter((item) => item.travelDate === today).sort((a, b) => b.createdAt - a.createdAt)) {
    const index = trip.stops.findIndex((stop) => eventIdOfStop(stop.id) !== undefined);
    const stop = trip.stops[index];
    if (!stop) continue;
    const [name, venue] = stop.title.split(' 공연 · ');
    return {
      eventId: eventIdOfStop(stop.id) as number, name, venue: venue ?? stop.title, known: venueOf(venue ?? stop.title),
      place: { title: venue ?? stop.title, lat: stop.lat, lng: stop.lng }, showAt: minutesOf(stop.plannedTime), before: trip.stops.slice(0, index),
    };
  }
  return undefined;
};

/**
 * 지금 할 일 하나. now 는 서울 시각(0시부터 분).
 * 아직 안 간 곳이 있고 공연장으로 떠날 시간 전이면 그곳, 아니면 공연장으로, 시작했으면 공연.
 */
export const nowOf = (day: ShowDay, now: number): Now => {
  if (day.showAt !== undefined && now >= day.showAt) return { kind: 'show' };
  const left = day.before.filter((stop) => stop.status === 'PLANNED');
  const visited = day.before.filter((stop) => stop.status === 'VISITED');
  const last = visited[visited.length - 1] ?? undefined;
  for (const stop of left) {
    const leg = legBetween(stop, day.place);
    const leaveAt = day.showAt === undefined ? Infinity : day.showAt - ARRIVE_BEFORE - leg.minutes;
    const at = minutesOf(stop.plannedTime);
    // 계획한 시간에서 한 시간(머무는 시간)이 지난 곳은 지나간 것으로 본다.
    if (now < leaveAt && (at === undefined || now < at + 60)) return { kind: 'stop', stop, at };
  }
  const from = last ?? left[left.length - 1];
  return { kind: 'go', from: from?.title, leg: from ? legBetween(from, day.place) : undefined };
};

/** "1:20", 한 시간이 안 남았으면 "0:45". */
export const countdown = (minutes: number): string => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;

/** 카카오맵에서 찾아보기: 보관함과 역은 모아 둔 자료가 없어서 지도에 맡긴다. */
export const mapSearchUrl = (words: string): string => `https://map.kakao.com/link/search/${encodeURIComponent(words)}`;
