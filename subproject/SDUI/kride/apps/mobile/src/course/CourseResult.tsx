import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { ArrivalCardLeaf } from '../arrivalCard';
import KrideTileMap from '../components/KrideTileMap';
import { groupByDay, hasPoint, kakaoDirections, legLabel, summarize, type CourseStop } from './courseStops';
import { haversineKm } from './savedCourse';
import { startTrip } from '../travel/tripStore';
import { Button, openMap } from './ui';

const LinkText = ({ label, accessibilityLabel, role = 'link', onPress }: { label: string; accessibilityLabel: string; role?: 'link' | 'button'; onPress: () => void }) => (
  <Pressable accessibilityRole={role} accessibilityLabel={accessibilityLabel} className="min-h-11 justify-center" onPress={onPress}>
    <Text className="font-bold text-[#8b0610]">{label}</Text>
  </Pressable>
);

const Stop = ({ stop, number, next, apiBase }: { stop: CourseStop; number?: number; next?: CourseStop; apiBase: string }) => {
  // Asking for arriving trains costs two calls a place, every minute; ask only where the person looks.
  const [arrivals, setArrivals] = useState(false);
  const here = hasPoint(stop) ? stop : null;
  const after = next && hasPoint(next) ? next : null;
  return (
    <View>
      <View className="gap-1 rounded-2xl border border-gray-200 bg-white p-4">
        <View className="flex-row items-start gap-3">
          <View className="h-7 w-7 items-center justify-center rounded-full bg-kride">
            <Text className="text-xs font-bold text-white">{number ? String(number) : '·'}</Text>
          </View>
          <View className="flex-1 gap-1">
            {stop.when ? <Text className="text-xs font-bold text-[#8b0610]">{stop.when}</Text> : null}
            <Text className="text-base font-bold leading-6 text-gray-900">{stop.name}</Text>
            {stop.address ? <Text className="text-sm leading-5 text-gray-600">{stop.address}</Text> : null}
            {stop.selectionReason ? <Text className="text-sm leading-5 text-gray-700">{`고른 이유 · ${stop.selectionReason}`}</Text> : null}
            {stop.aiReason ? <Text className="text-sm leading-5 text-gray-700">{`AI 설명 · ${stop.aiReason}`}</Text> : null}
          </View>
        </View>
        {here ? (
          <View className="flex-row flex-wrap gap-x-5 pl-10">
            <LinkText label="여기로 길찾기" accessibilityLabel={`${stop.name} 카카오맵 길찾기`} onPress={() => openMap(kakaoDirections(here))} />
            <LinkText
              role="button"
              label={arrivals ? '오는 차 닫기' : '오는 차 보기'}
              accessibilityLabel={`${stop.name}에서 탈 차 ${arrivals ? '닫기' : '보기'}`}
              onPress={() => setArrivals((open) => !open)}
            />
          </View>
        ) : null}
        {here && arrivals ? <ArrivalCardLeaf data={here} apiBase={apiBase} /> : null}
      </View>
      {here && after ? (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`${stop.name}에서 ${after.name}까지 카카오맵 길찾기`}
          className="min-h-11 flex-row flex-wrap items-center gap-x-2 px-4 py-2"
          onPress={() => openMap(kakaoDirections(after, here))}
        >
          <Text className="text-sm text-gray-600">{`↓ ${legLabel(haversineKm(here, after))}`}</Text>
          <Text className="text-sm font-bold text-[#8b0610]">길 보기</Text>
        </Pressable>
      ) : (
        <View className="h-3" />
      )}
    </View>
  );
};

const Fact = ({ value, label }: { value: string; label: string }) => (
  <View className="flex-1 items-center gap-1 rounded-xl border border-gray-200 bg-white px-2 py-3">
    <Text className="text-center text-base font-extrabold text-gray-900">{value}</Text>
    <Text className="text-xs text-gray-600">{label}</Text>
  </View>
);

type Props = { stops: CourseStop[]; apiBase: string; title: string; travelDate: string; onNavigate: (path: string) => void };

/** A finished 기본 or AI course: totals, the map with numbered pins, the places in order, and the button that saves it as a trip. */
export default function CourseResult({ stops, apiBase, title, travelDate, onNavigate }: Props) {
  const [trip, setTrip] = useState<'idle' | 'saving' | 'failed'>('idle');
  const start = async () => {
    if (trip === 'saving') return;
    setTrip('saving');
    const places = stops.filter(hasPoint).map(({ id, name, address, lat, lng, when }) => ({ id, title: name, addr: address, lat, lng, plannedTime: /\d{2}:\d{2}/.exec(when ?? '')?.[0] }));
    const saved = await startTrip({ title, travelDate, source: 'route', places });
    setTrip(saved ? 'idle' : 'failed');
    if (saved) onNavigate('/TRIP_LIVE');
  };
  const pins = useMemo(() => stops.filter(hasPoint).map(({ id, lat, lng, name }) => ({ id, lat, lng, name })), [stops]);
  const total = useMemo(() => summarize(stops), [stops]);
  const days = useMemo(() => groupByDay(stops), [stops]);
  // The list uses the map's numbers, so a place without a position has none.
  const numbers = useMemo(() => new Map(stops.filter(hasPoint).map((stop, index) => [stop, index + 1])), [stops]);
  return (
    <View testID="course-result" className="mt-6 gap-4">
      <View className="flex-row gap-2">
        <Fact value={`${stops.length}곳`} label="방문지" />
        <Fact value={total.time} label="예상 소요" />
        <Fact value={`${total.km}km`} label="이동 거리" />
      </View>
      {pins.length > 0 ? <KrideTileMap markers={pins} style={{ height: 260, borderRadius: 16 }} /> : null}
      {days.map(({ day, stops: list }) => (
        <View key={day}>
          {days.length > 1 ? (
            <Text accessibilityRole="header" className="mb-2 text-lg font-extrabold text-gray-900">{`${day}일차 · ${list.length}곳`}</Text>
          ) : null}
          {list.map((stop, index) => (
            <Stop key={`${stop.id}-${index}`} stop={stop} number={numbers.get(stop as never)} next={list[index + 1]} apiBase={apiBase} />
          ))}
        </View>
      ))}
      {pins.length > 0 ? <Button label={trip === 'saving' ? '여행을 저장하는 중…' : '이 코스로 여행 시작하기'} disabled={trip === 'saving'} onPress={() => void start()} /> : null}
      {trip === 'failed' ? <Text accessibilityLiveRegion="polite" className="text-sm font-semibold text-[#8b0610]">여행을 저장하지 못했어요. 다시 눌러 주세요.</Text> : null}
      <Text className="text-xs leading-5 text-gray-600">걸리는 시간은 1km에 15분, 한 곳에 45분으로 어림한 값이에요. 길찾기는 카카오맵에서 열려요.</Text>
    </View>
  );
}
