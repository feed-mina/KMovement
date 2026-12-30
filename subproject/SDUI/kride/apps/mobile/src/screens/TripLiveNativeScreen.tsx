import { useEffect, useRef, useState } from 'react';
import { Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { Actions, SaveNote, StopLine, TripButton, TripsEmpty, TripsLoading } from '../components/TripParts';
import { directionsUrl, distanceLabel, fetchAlternatives, fetchWeather, nearbyUrl, type Alternative, type SwapKind, type Weather } from '../travel/tripPlaces';
import { changeTrip, setActiveTrip } from '../travel/tripStore';
import { nextStop, sortTrips, tripProgress, withReplacement, withStop, type TripReason } from '../travel/trips';
import { useTrips } from '../travel/useTrips';

type Filter = 'all' | SwapKind | 'delay';
const FILTERS: Array<[Filter, string]> = [
  ['all', '전부'], ['rain', '비'], ['waiting', '웨이팅'], ['delay', '교통 지연'], ['closed', '임시 휴무'],
];
const SWAP_TITLE: Record<SwapKind, string> = { waiting: '1km 안 다른 맛집', rain: '근처 실내 장소', closed: '근처 대체 장소' };
const NEARBY = [['🚻 화장실', '공중화장실'], ['🚬 흡연구역', '흡연구역'], ['🚭 금연구역', '금연구역']] as const;

type Swap = { stopId: string; kind: SwapKind; status: 'loading' | 'error' } | { stopId: string; kind: SwapKind; status: 'ready'; items: Alternative[] };

const open = (url: string) => void Linking.openURL(url).catch(() => undefined);

function Card({ title, text, tone = 'plain', children }: { title: string; text: string; tone?: 'plain' | 'alert' | 'muted'; children: React.ReactNode }) {
  const color = { plain: 'border-gray-200 bg-white', alert: 'border-blue-300 bg-blue-50', muted: 'border-gray-200 bg-gray-50' }[tone];
  return (
    <View className={`rounded-2xl border p-4 ${color}`}>
      <Text accessibilityRole="header" className="text-base font-bold text-gray-900">{title}</Text>
      <Text className="mt-1 text-sm leading-5 text-gray-600">{text}</Text>
      <Actions>{children}</Actions>
    </View>
  );
}

type Props = { apiBase: string; onNavigate: (path: string) => void };

/**
 * TRIP_LIVE (여행 중 모드), the app's version of the web's TripLiveScreen: the next place,
 * 도착 · 건너뛰기, and a nearby place instead when it rains, the queue is long or the door is shut.
 * Every press is kept on the phone first, so closing the app never loses the place in the course.
 */
export default function TripLiveNativeScreen({ apiBase, onNavigate }: Props) {
  const { ready, unreadable, trips, activeId, guestCanMove, save, refresh } = useTrips(apiBase);
  const trip = trips.find((t) => t.id === activeId);
  const next = nextStop(trip);
  const [filter, setFilter] = useState<Filter>('all');
  const [weather, setWeather] = useState<Weather | null>(null);
  const [swap, setSwap] = useState<Swap | null>(null);
  const search = useRef<AbortController | null>(null);
  const lastPress = useRef(0);

  const lat = next?.lat;
  const lng = next?.lng;
  useEffect(() => {
    setWeather(null);
    if (lat === undefined || lng === undefined) return undefined;
    const abort = new AbortController();
    void fetchWeather(apiBase, { lat, lng }, abort.signal).then((found) => {
      if (!abort.signal.aborted) setWeather(found);
    });
    return () => abort.abort();
  }, [apiBase, lat, lng]);
  useEffect(() => () => search.current?.abort(), []);

  if (!ready) {
    return (
      <Page>
        <TripsLoading unreadable={unreadable} onRetry={() => void refresh()} />
      </Page>
    );
  }
  if (!trip) {
    // Which trip is under way is known only to the device it was started on, so one started on the web is offered here.
    const unfinished = sortTrips(trips).filter((t) => tripProgress(t).state !== '완료').slice(0, 3);
    return (
      <Page>
        <TripsEmpty
          title={unfinished.length ? '어느 여행을 이어 갈까요?' : '진행 중인 여행이 없어요'}
          text={
            unfinished.length
              ? '아직 마치지 않은 여행이에요. 고르면 다음에 갈 곳부터 보여 드려요.'
              : '먼저 여행을 저장해 주세요. 코스를 만들고 「여행 시작하기」를 누르면, 다음에 갈 곳과 돌발 상황 카드를 여기서 보여 드려요.'
          }
          first={unfinished.map((t) => (
            <TripButton key={t.id} label={`${t.title} · ${t.travelDate}`} hint={`${t.title} 이어 가기`} primary onPress={() => setActiveTrip(t.id)} />
          ))}
          guest={save === 'guest' ? '/TRIP_LIVE' : null}
          onNavigate={onNavigate}
        >
          <TripButton label="내 여행 목록" onPress={() => onNavigate('/TRIP_LOG')} />
        </TripsEmpty>
      </Page>
    );
  }

  /** The buttons stay in the same spot for the next place, so a double tap must not count twice. */
  const once = (act: () => void) => {
    if (Date.now() - lastPress.current < 600) return;
    lastPress.current = Date.now();
    search.current?.abort();
    setSwap(null);
    act();
  };
  const mark = (status: 'VISITED' | 'SKIPPED', reason?: TripReason) =>
    next && once(() => changeTrip(trip.id, (t) => withStop(t, next.id, { status, reason: status === 'SKIPPED' ? (reason ?? 'other') : undefined })));
  const choose = (place: Alternative, kind: SwapKind) => {
    const { km: _km, ...rest } = place;
    if (next) once(() => changeTrip(trip.id, (t) => withReplacement(t, next.id, rest, kind)));
  };
  const find = (kind: SwapKind) => {
    if (!next) return;
    search.current?.abort();
    const abort = (search.current = new AbortController());
    const base = { stopId: next.id, kind };
    setSwap({ ...base, status: 'loading' });
    fetchAlternatives(apiBase, kind, next, trip.stops.map((s) => s.id), abort.signal).then(
      (items) => !abort.signal.aborted && setSwap({ ...base, status: 'ready', items }),
      () => !abort.signal.aborted && setSwap({ ...base, status: 'error' }),
    );
  };

  const progress = tripProgress(trip);
  const shows = (kind: Filter) => filter === 'all' || filter === kind;
  // A trip changed on another device can move the next place while a list is open.
  const swapNow = swap && next && swap.stopId === next.id ? swap : null;

  return (
    <Page>
      <View className="flex-row items-start justify-between gap-3">
        <View className="flex-1">
          <Text className="text-sm font-bold text-[#8b0610]">{`여행 중 · ${trip.travelDate}`}</Text>
          <Text accessibilityRole="header" className="mt-1 text-2xl font-extrabold leading-8 text-gray-900">
            {next ? `다음: ${next.title}` : '오늘 코스를 모두 마쳤어요'}
          </Text>
          <Text className="mt-1 text-sm text-gray-600">{`${progress.total}곳 중 ${progress.visited}곳 방문`}</Text>
        </View>
        <TripButton label="기록 보기" onPress={() => onNavigate('/TRIP_LOG')} />
      </View>

      {next ? (
        <>
          <View testID="trip-next" className="mt-5 rounded-2xl bg-[#fff0f1] p-4">
            <Text className="text-lg font-bold text-gray-900">{`${next.plannedTime ? `${next.plannedTime} · ` : ''}${next.title}`}</Text>
            {next.addr ? <Text className="mt-1 text-sm leading-5 text-gray-700">{next.addr}</Text> : null}
            <Actions>
              <TripButton label="도착했어요 ✓" primary onPress={() => mark('VISITED')} />
              <TripButton label="건너뛰기" onPress={() => mark('SKIPPED')} />
              <TripButton label="길찾기" link onPress={() => open(directionsUrl(next))} />
            </Actions>
            <Text className="mt-3 text-xs leading-5 text-gray-600">로그인해서 남긴 기록은 같은 장소에 3명 이상 모이면 사람 수만 다음 추천과 AI 채팅에 써요. 이름과 메모는 쓰지 않아요.</Text>
          </View>

          <Text accessibilityRole="header" className="mt-7 text-lg font-extrabold text-gray-900">계획대로 안 될 때</Text>
          <View className="mb-3 mt-2 flex-row flex-wrap gap-2">
            {FILTERS.map(([id, label]) => (
              <Pressable
                key={id}
                accessibilityRole="button"
                accessibilityState={{ selected: filter === id }}
                className={`min-h-11 justify-center rounded-full border px-4 ${filter === id ? 'border-kride bg-[#fff0f1]' : 'border-gray-300 bg-white'}`}
                onPress={() => setFilter(id)}
              >
                <Text className={filter === id ? 'font-bold text-[#8b0610]' : 'text-gray-700'}>{label}</Text>
              </Pressable>
            ))}
          </View>

          <View className="gap-3">
            {shows('rain') && weather ? (
              <Card
                tone={weather.rainy ? 'alert' : 'plain'}
                title={`${weather.rainy ? '🌧' : '🌤'} ${weather.label}${weather.pop === null ? '' : ` (비 올 확률 ${weather.pop}%)`}`}
                text={weather.rainy ? `「${next.title}」 대신 실내 장소를 골라 보세요.` : '지금은 비 소식이 없어요. 일정 그대로 가도 좋아요.'}
              >
                <TripButton label="근처 실내 장소 보기" onPress={() => find('rain')} />
              </Card>
            ) : null}
            {filter === 'rain' && !weather ? (
              <Card tone="muted" title="🌦 날씨" text="날씨 정보를 지금 받을 수 없어요. 실내 장소는 아래 버튼으로 찾아볼 수 있어요.">
                <TripButton label="근처 실내 장소 보기" onPress={() => find('rain')} />
              </Card>
            ) : null}
            {shows('waiting') ? (
              <Card title="⏳ 웨이팅이 길어요?" text="1km 안에 있는 다른 맛집을 보여 드려요.">
                <TripButton label="다른 맛집 보기" onPress={() => find('waiting')} />
              </Card>
            ) : null}
            {shows('delay') ? (
              <Card tone="muted" title="🚇 교통 지연" text="실시간 지연 정보는 아직 없어요. 지도 앱에서 다른 교통편을 확인해 주세요.">
                <TripButton label="카카오맵 길찾기" link onPress={() => open(directionsUrl(next))} />
              </Card>
            ) : null}
            {shows('closed') ? (
              <Card title="🚫 오늘 문을 닫았나요?" text="가까운 다른 장소를 대신 넣거나, 이곳을 빼고 이어 갈 수 있어요.">
                <TripButton label="대신 갈 곳 보기" onPress={() => find('closed')} />
                <TripButton label="빼고 이어 가기" onPress={() => mark('SKIPPED', 'closed')} />
              </Card>
            ) : null}
          </View>

          {swapNow ? (
            <View testID="trip-alternatives" accessibilityLiveRegion="polite" className="mt-3 gap-3 rounded-2xl border border-gray-400 bg-white p-4">
              <Text accessibilityRole="header" className="text-base font-bold text-gray-900">{SWAP_TITLE[swapNow.kind]}</Text>
              {swapNow.status === 'loading' ? <Text className="text-gray-600">찾는 중…</Text> : null}
              {swapNow.status === 'error' ? <Text className="leading-6 text-gray-700">장소를 불러오지 못했어요. 잠시 후 다시 눌러 주세요.</Text> : null}
              {swapNow.status === 'ready' && swapNow.items.length === 0 ? <Text className="text-gray-700">가까운 곳에서 찾지 못했어요.</Text> : null}
              {swapNow.status === 'ready'
                ? swapNow.items.map((place) => (
                    <View key={place.id} className="flex-row items-center justify-between gap-3">
                      <Text className="flex-1 text-base text-gray-900">{`${place.title} · ${distanceLabel(place.km)}`}</Text>
                      <TripButton label="여기로 바꾸기" primary hint={`${place.title}, 여기로 바꾸기`} onPress={() => choose(place, swapNow.kind)} />
                    </View>
                  ))
                : null}
            </View>
          ) : null}

          <Text accessibilityRole="header" className="mt-7 text-lg font-extrabold text-gray-900">주변 찾기</Text>
          <Text className="mt-1 text-sm leading-5 text-gray-600">지도 앱에서 다음 장소 근처를 찾아 드려요.</Text>
          <Actions>
            {NEARBY.map(([label, keyword]) => (
              <TripButton key={keyword} label={label} link hint={`${keyword} 찾기`} onPress={() => open(nearbyUrl(keyword, next))} />
            ))}
          </Actions>
        </>
      ) : (
        <Actions>
          <TripButton
            label="여행 마치고 기록 보기"
            primary
            onPress={() => {
              setActiveTrip(null);
              onNavigate('/TRIP_LOG');
            }}
          />
        </Actions>
      )}

      <Text accessibilityRole="header" className="mb-2 mt-7 text-lg font-extrabold text-gray-900">오늘 코스</Text>
      <View className="gap-2">
        {trip.stops.map((stop) => (
          <StopLine key={stop.id} stop={stop} />
        ))}
      </View>
      <SaveNote save={save} guestCanMove={guestCanMove} onRetry={() => void refresh()} />
    </Page>
  );
}

function Page({ children }: { children: React.ReactNode }) {
  return (
    <ScrollView className="flex-1 bg-[#fdfbf7]" contentContainerClassName="px-5 pb-32 pt-16">
      <Text className="mb-4 text-2xl font-bold text-kride">KRIDE</Text>
      {children}
    </ScrollView>
  );
}
