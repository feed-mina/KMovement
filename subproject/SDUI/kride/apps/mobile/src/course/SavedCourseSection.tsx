import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import KrideTileMap from '../components/KrideTileMap';
import { refreshSavedPlaces } from '../travel/savedPlaces';
import { startTrip } from '../travel/tripStore';
import { MAX_STOPS } from '../travel/trips';
import { fetchVisitHours } from './courseApi';
import { kakaoDirections } from './courseStops';
import { upcomingDates } from './dates';
import {
  DEFAULT_START_MINUTES,
  STOP_STATUS_LABEL,
  buildCourse,
  countConflicts,
  formatClock,
  formatIntervals,
  type SavedPlace,
  type VisitHours,
} from './savedCourse';
import { useSavedPlaces } from '../travel/useSavedPlaces';
import { Button, Choice, ChoiceRow, Panel, openMap } from './ui';

const START_TIMES = [9, 10, 11, 13, 15].map((hour) => hour * 60);

type Props = { apiBase: string; onNavigate: (path: string) => void; onLogin: () => void };
type Hours = { status: 'loading' | 'error' | 'ready'; byId: Record<string, VisitHours> };
type TripState = 'idle' | 'starting' | 'started' | 'failed';

/** 저장한 장소 코스: the ♥ places of 탐색 (the account's, or the phone's before a login) in the nearest order, checked against that day's opening hours. */
export default function SavedCourseSection({ apiBase, onNavigate, onLogin }: Props) {
  const { sync, places } = useSavedPlaces(apiBase);
  // Every sync makes a new list. Only other places may make another course (and clear a trip just kept).
  const content = JSON.stringify(places);
  const list = useMemo<SavedPlace[]>(() => JSON.parse(content), [content]);
  const [hours, setHours] = useState<Hours>({ status: 'loading', byId: {} });
  const dates = useMemo(() => upcomingDates(), []);
  const [date, setDate] = useState(dates[0].value);
  const [start, setStart] = useState(DEFAULT_START_MINUTES);
  const [trip, setTrip] = useState<TripState>('idle');

  useEffect(() => {
    if (!list.length) return undefined;
    let active = true;
    setHours({ status: 'loading', byId: {} });
    fetchVisitHours(apiBase, list)
      .then((byId) => active && setHours({ status: 'ready', byId }))
      .catch(() => active && setHours({ status: 'error', byId: {} }));
    return () => {
      active = false;
    };
  }, [apiBase, list]);

  const stops = useMemo(() => buildCourse(list, hours.byId, date, start), [list, hours.byId, date, start]);
  const pins = useMemo(() => stops.map(({ place }) => ({ id: place.id, lat: place.lat, lng: place.lng, name: place.title })), [stops]);
  const openCount = stops.filter((stop) => stop.status !== 'closed-day').length;

  // Another date, time or list makes another trip, so the button comes back.
  useEffect(() => {
    setTrip('idle');
  }, [stops]);

  const beginTrip = async () => {
    if (trip === 'starting') return;
    setTrip('starting');
    const places = stops
      .filter((stop) => stop.status !== 'closed-day')
      .map(({ place, arrive }) => ({ ...place, addr: place.addr ?? undefined, areaCode: place.areaCode ?? undefined, plannedTime: formatClock(arrive) }));
    const started = await startTrip({ title: `${date} 저장 장소 코스`, travelDate: date, source: 'saved', places });
    setTrip(started ? 'started' : 'failed');
    if (started) onNavigate('/TRIP_LIVE');
  };

  if (sync === 'loading' || (sync === 'syncing' && list.length === 0)) {
    return (
      <View className="mt-8 items-center gap-3">
        <ActivityIndicator color="#e50914" />
        <Text accessibilityLiveRegion="polite" className="text-gray-700">저장한 장소를 불러오는 중…</Text>
      </View>
    );
  }
  if (sync === 'relogin' || (sync === 'guest' && list.length === 0)) {
    return (
      <Panel title="로그인하면 저장한 장소로 코스를 만들어요" text="♥로 저장한 장소를 가까운 순서로 잇고, 문 닫는 시간과 겹치는지 알려 드려요.">
        <Button label="로그인하기" onPress={onLogin} />
        <Button quiet label="탐색에서 장소 둘러보기" onPress={() => onNavigate('/TOUR_EXPLORE?category=HOLY')} />
      </Panel>
    );
  }
  if (sync === 'error' && list.length === 0) {
    return (
      <Panel title="저장한 장소를 불러오지 못했어요" text="인터넷 연결을 확인한 뒤 다시 시도해 주세요.">
        <Button label="다시 시도" onPress={() => void refreshSavedPlaces()} />
      </Panel>
    );
  }
  if (list.length === 0) {
    return (
      <Panel title="아직 저장한 장소가 없어요" text="탐색에서 마음에 드는 곳의 ♥를 누르면 여기서 가까운 순서로 이어 드려요.">
        <Button label="탐색에서 장소 고르기" onPress={() => onNavigate('/TOUR_EXPLORE?category=HOLY')} />
      </Panel>
    );
  }

  const conflicts = countConflicts(stops);
  const unknown = stops.filter((stop) => stop.status === 'unknown').length;
  const check =
    hours.status === 'loading'
      ? '운영시간을 확인하는 중…'
      : hours.status === 'error'
        ? '운영시간 자료를 불러오지 못했어요. 순서만 정했어요.'
        : conflicts > 0
          ? `${conflicts}곳이 이날 쉬거나 도착할 때 문을 닫아요. 날짜나 출발 시각을 바꿔 보세요.`
          : `문 닫힌 시간에 도착하는 곳은 없어요.${unknown > 0 ? ` 운영시간 자료가 없는 ${unknown}곳은 직접 확인해 주세요.` : ''}`;

  return (
    <View testID="saved-course">
      <ChoiceRow label="방문 날짜">
        {dates.map((item) => <Choice key={item.value} label={item.label} on={date === item.value} onPress={() => setDate(item.value)} />)}
      </ChoiceRow>
      <ChoiceRow label="출발 시각">
        {START_TIMES.map((minutes) => (
          <Choice key={minutes} label={formatClock(minutes)} accessibilityLabel={`${formatClock(minutes)} 출발`} on={start === minutes} onPress={() => setStart(minutes)} />
        ))}
      </ChoiceRow>

      <Text accessibilityRole="header" className="mt-7 text-xl font-extrabold text-gray-900">{`저장한 ${list.length}곳 코스`}</Text>
      {sync === 'error' ? (
        <Text accessibilityLiveRegion="polite" className="mt-2 text-sm leading-5 text-gray-700">계정의 목록을 아직 못 읽어서, 이 휴대폰에 있는 목록으로 이었어요.</Text>
      ) : null}
      <View className={`mt-3 rounded-xl border px-4 py-3 ${conflicts > 0 ? 'border-[#f2d8a7] bg-[#fff6e5]' : 'border-gray-200 bg-white'}`}>
        <Text accessibilityLiveRegion="polite" className="text-sm leading-5 text-gray-800">{check}</Text>
      </View>
      <KrideTileMap markers={pins} style={{ height: 260, borderRadius: 16, marginTop: 16 }} />

      <View className="mt-4">
        {stops.map((stop, index) => {
          const { place } = stop;
          const next = stops[index + 1]?.place;
          const closed = stop.status === 'closed-day' || stop.status === 'closed-time';
          return (
            <View key={place.id}>
              <View className="flex-row gap-3 rounded-2xl border border-gray-200 bg-white p-4">
                <Text className="w-14 text-base font-extrabold text-gray-900">{formatClock(stop.arrive)}</Text>
                <View className="flex-1 gap-1">
                  <Text className="text-base font-bold leading-6 text-gray-900">{`${index + 1}. ${place.title}`}</Text>
                  <Text className={`text-sm font-semibold ${closed ? 'text-[#8b0610]' : 'text-gray-700'}`}>
                    {`${STOP_STATUS_LABEL[stop.status]}${stop.status === 'wait' ? ` · ${formatClock(stop.arrive)}에 열어요` : ''}`}
                  </Text>
                  <Text className="text-sm leading-5 text-gray-600">
                    {stop.hours
                      ? `운영시간 ${formatIntervals(stop.todayIntervals)} · ${stop.hours.status === 'verified' ? '검수 완료' : '확인 필요'}`
                      : '운영시간 자료 없음'}
                  </Text>
                  {stop.hours?.note ? <Text className="text-xs leading-5 text-gray-600">{stop.hours.note}</Text> : null}
                  <Pressable
                    accessibilityRole="link"
                    accessibilityLabel={`${place.title} 카카오맵 길찾기`}
                    className="min-h-11 justify-center"
                    onPress={() => openMap(kakaoDirections({ ...place, name: place.title }))}
                  >
                    <Text className="font-bold text-[#8b0610]">여기로 길찾기</Text>
                  </Pressable>
                </View>
              </View>
              {next && stop.legKm !== undefined ? (
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel={`${place.title}에서 ${next.title}까지 카카오맵 길찾기`}
                  className="min-h-11 flex-row flex-wrap items-center gap-x-2 px-4 py-2"
                  onPress={() => openMap(kakaoDirections({ ...next, name: next.title }, { ...place, name: place.title }))}
                >
                  <Text className="text-sm text-gray-600">{`↓ ${stop.legKm <= 1.5 ? '도보' : '이동'} ${stop.legKm}km · 약 ${stop.legMinutes}분`}</Text>
                  <Text className="text-sm font-bold text-[#8b0610]">길 보기</Text>
                </Pressable>
              ) : null}
            </View>
          );
        })}
      </View>
      <Text className="mt-3 text-xs leading-5 text-gray-600">한 곳에 1시간 머물고 1km에 15분 걸린다고 어림한 시각이에요.</Text>

      <View className="mt-5 gap-3">
        {trip === 'started' ? (
          <>
            {/* Same place and height as the button just pressed: a taller card put its words below the screen. */}
            <View className="min-h-12 items-center justify-center rounded-xl border border-gray-300 bg-white px-4 py-3">
              <Text accessibilityLiveRegion="polite" className="text-center font-bold text-gray-900">이 코스로 여행을 시작했어요</Text>
            </View>
            <Button label="여행 중 모드 열기" onPress={() => onNavigate('/TRIP_LIVE')} />
          </>
        ) : openCount === 0 ? (
          <Text className="text-sm leading-5 text-gray-700">이날은 모두 쉬는 곳이라 여행을 시작할 수 없어요. 날짜를 바꿔 주세요.</Text>
        ) : openCount > MAX_STOPS ? (
          <Text className="text-sm leading-5 text-gray-700">{`한 여행에는 ${MAX_STOPS}곳까지 넣을 수 있어요. 저장한 장소를 줄이면 여행을 시작할 수 있어요.`}</Text>
        ) : sync === 'guest' ? (
          <>
            <Text className="text-sm leading-5 text-gray-700">여행은 계정에 저장돼요. 로그인하면 바로 시작할 수 있어요.</Text>
            <Button label="로그인하고 여행 시작하기" onPress={onLogin} />
          </>
        ) : (
          <Button
            label={trip === 'starting' ? '여행을 시작하는 중…' : '여행 시작하기'}
            disabled={trip === 'starting' || hours.status === 'loading'}
            onPress={() => void beginTrip()}
          />
        )}
        {trip === 'failed' ? <Text accessibilityLiveRegion="polite" className="text-sm font-semibold text-[#8b0610]">여행을 시작하지 못했어요. 다시 눌러 주세요.</Text> : null}
        <Button quiet label="장소 더 고르기" onPress={() => onNavigate('/TOUR_EXPLORE?category=HOLY')} />
      </View>
    </View>
  );
}
