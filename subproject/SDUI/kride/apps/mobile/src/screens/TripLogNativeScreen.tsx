import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Actions, SaveNote, StopLine, TripButton, TripsEmpty, TripsLoading } from '../components/TripParts';
import { changeTrip, deleteTrip, setActiveTrip, startTrip } from '../travel/tripStore';
import { MAX_MEMO, placesToReuse, sortTrips, todayInSeoul, tripProgress, withStop, type Trip, type TripStop } from '../travel/trips';
import { useTrips } from '../travel/useTrips';

const STATE_COLOR = { 완료: 'bg-green-100 text-green-800', '진행 중': 'bg-[#fff0f1] text-[#8b0610]', 예정: 'bg-blue-100 text-blue-800' } as const;

/** Keeps the words while typing and saves them when typing stops, the box is left or the screen closes. */
function MemoBox({ tripId, stop }: { tripId: string; stop: TripStop }) {
  const saved = stop.memo ?? '';
  const [draft, setDraft] = useState<string | null>(null);
  const latest = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const keep = useRef(() => {});
  keep.current = () => {
    clearTimeout(timer.current);
    const memo = latest.current;
    latest.current = null;
    if (memo !== null && memo !== saved) changeTrip(tripId, (t) => withStop(t, stop.id, { memo }));
  };
  useEffect(() => () => keep.current(), []);

  return (
    <TextInput
      className="mt-1 min-h-11 rounded-lg border border-gray-300 bg-white px-3 text-base text-gray-950"
      accessibilityLabel={`${stop.title} 메모`}
      placeholder="메모 남기기"
      placeholderTextColor="#6b7280"
      maxLength={MAX_MEMO}
      value={draft ?? saved}
      onChangeText={(text) => {
        latest.current = text;
        setDraft(text);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => keep.current(), 1000);
      }}
      onBlur={() => {
        keep.current();
        setDraft(null);
      }}
    />
  );
}

function TripDetail({ trip, onNavigate }: { trip: Trip; onNavigate: (path: string) => void }) {
  const [confirming, setConfirming] = useState(false);
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);

  const reuse = async () => {
    if (busy.current) return;
    busy.current = true;
    const today = todayInSeoul();
    const made = await startTrip({ title: `${today} 다시 쓰는 코스`, travelDate: today, source: trip.source, places: placesToReuse(trip) });
    busy.current = false;
    setFailed(!made);
    if (made) onNavigate('/TRIP_LIVE');
  };

  return (
    <View testID="trip-detail" className="mt-2 gap-2 rounded-2xl border border-gray-200 bg-gray-50 p-3">
      {trip.stops.map((stop) => (
        <StopLine key={stop.id} stop={stop}>
          <MemoBox tripId={trip.id} stop={stop} />
        </StopLine>
      ))}
      <Actions>
        <TripButton label="이 코스 다시 쓰기" primary hint="이 코스 다시 쓰기, 오늘 날짜로 새 여행을 시작해요" onPress={() => void reuse()} />
        {tripProgress(trip).state === '완료' ? null : (
          <TripButton
            label="여행 중 모드로"
            onPress={() => {
              setActiveTrip(trip.id);
              onNavigate('/TRIP_LIVE');
            }}
          />
        )}
        {confirming ? null : <TripButton label="기록 지우기" onPress={() => setConfirming(true)} />}
      </Actions>
      {failed ? <Text className="text-sm text-red-700">이 코스로 여행을 시작하지 못했어요. 잠시 후 다시 눌러 주세요.</Text> : null}
      {confirming ? (
        <View accessibilityLiveRegion="polite" className="mt-2 rounded-xl border border-red-200 bg-white p-3">
          <Text className="leading-6 text-gray-900">이 여행 기록을 지울까요? 로그인했다면 계정과 웹에서도 지워지고, 되돌릴 수 없어요.</Text>
          <Actions>
            <TripButton label="취소" onPress={() => setConfirming(false)} />
            <TripButton label="네, 지울게요" primary onPress={() => deleteTrip(trip.id)} />
          </Actions>
        </View>
      ) : null}
    </View>
  );
}

type Props = { apiBase: string; onNavigate: (path: string) => void };

/** TRIP_LOG (내 여행 목록), the app's version of the web's TripLogScreen. */
export default function TripLogNativeScreen({ apiBase, onNavigate }: Props) {
  const { ready, unreadable, trips, guestCanMove, save, refresh } = useTrips(apiBase);
  const list = sortTrips(trips);
  // undefined: nothing pressed yet, so the newest trip is open, as on the web.
  const [picked, setPicked] = useState<string | null | undefined>(undefined);
  const openId = picked === undefined ? list[0]?.id : picked;
  const done = list.filter((t) => tripProgress(t).state === '완료').length;

  return (
    <ScrollView className="flex-1 bg-[#fdfbf7]" contentContainerClassName="px-5 pb-32 pt-16" keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <Text className="mb-4 text-2xl font-bold text-kride">KRIDE</Text>
      <Text className="text-sm font-bold text-[#8b0610]">마이</Text>
      <Text accessibilityRole="header" className="mt-1 text-3xl font-extrabold leading-10 text-gray-900">내 여행</Text>
      {!ready ? <TripsLoading unreadable={unreadable} onRetry={() => void refresh()} /> : null}
      {ready && list.length === 0 ? (
        <TripsEmpty
          title={save === 'saving' ? '계정의 여행을 불러오는 중…' : '아직 여행 기록이 없어요'}
          text="먼저 여행을 저장해 주세요. 코스를 만들고 「여행 시작하기」를 누르면, 장소마다 다녀옴 · 건너뜀 · 메모가 여기에 남아요."
          guest={save === 'guest' ? '/TRIP_LOG' : null}
          onNavigate={onNavigate}
        />
      ) : null}
      {ready && list.length > 0 ? (
        <>
          <Text className="mt-1 text-sm text-gray-600">{`${done}번 다녀왔어요`}</Text>
          <View className="mt-4 gap-3">
            {list.map((trip) => {
              const progress = tripProgress(trip);
              const isOpen = trip.id === openId;
              return (
                <View key={trip.id}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ expanded: isOpen }}
                    className="min-h-14 flex-row items-center justify-between gap-3 rounded-2xl border border-gray-200 bg-white px-4 py-3"
                    onPress={() => setPicked(isOpen ? null : trip.id)}
                  >
                    <View className="flex-1">
                      <Text className="text-base font-bold text-gray-900">{trip.title}</Text>
                      <Text className="text-xs text-gray-600">{`${trip.travelDate} · ${progress.total}곳 중 ${progress.visited}곳 방문`}</Text>
                    </View>
                    <Text className={`overflow-hidden rounded-full px-3 py-1 text-xs font-bold ${STATE_COLOR[progress.state]}`}>{progress.state}</Text>
                  </Pressable>
                  {isOpen ? <TripDetail trip={trip} onNavigate={onNavigate} /> : null}
                </View>
              );
            })}
          </View>
        </>
      ) : null}
      {ready ? <SaveNote save={save} guestCanMove={guestCanMove} onRetry={() => void refresh()} /> : null}
    </ScrollView>
  );
}
