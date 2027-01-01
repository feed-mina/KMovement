import { useEffect, useState } from 'react';
import { AppState, Linking, Pressable, Text, View } from 'react-native';
import { useSessionStore } from '@kride/core';
import { openTrips, sessionOwner, useTripStore } from '../travel/tripStore';
import { fullDate, koreaMinutes, koreaToday } from './concerts';
import PackList from './PackList';
import { ARRIVE_BEFORE, timeOf } from './showCourse';
import { countdown, findShowDay, mapSearchUrl, nowOf } from './showDay';
import { BigButton, PosterNumber } from './ShowParts';
import { directionsUrl } from './venues';

const open = (url: string) => () => void Linking.openURL(url);

/** 공연 날에만 홈 맨 위에 나오는 검은 화면 (웹 components/concerts/ConcertDay.tsx 와 같다). 오늘 공연이 든 여행이 없으면 아무것도 그리지 않는다. */
export default function ConcertDay({ onNavigate }: { onNavigate: (path: string) => void }) {
  const owner = useSessionStore(sessionOwner);
  const trips = useTripStore((state) => state.trips);
  const [, tick] = useState(0);
  useEffect(() => { if (owner !== undefined) void openTrips(owner); }, [owner]);
  useEffect(() => {
    const again = () => tick((value) => value + 1);
    const timer = setInterval(again, 30_000);
    const back = AppState.addEventListener('change', (state) => { if (state === 'active') again(); });
    return () => { clearInterval(timer); back.remove(); };
  }, []);
  const today = koreaToday();
  const now = koreaMinutes();
  const day = findShowDay(trips, today);
  if (!day) return null;
  const doing = nowOf(day, now);
  const station = day.known?.station;
  const quick: Array<[string, string, () => void]> = [
    ['▤', '보관함 찾기', open(mapSearchUrl(`${day.venue} 물품보관함`))],
    ['▭', station ? '역 찾기' : '정류장 찾기', open(mapSearchUrl(station ?? `${day.venue} 정류장`))],
    ['↝', '오늘 코스', () => onNavigate('/TRIP_LIVE')],
    ['♪', '공연 정보', () => onNavigate(`/KPOP_EVENT_DETAIL?eventId=${day.eventId}`)],
  ];
  const task = doing.kind === 'stop'
    ? { head: `지금은 ${doing.stop.title}`, body: doing.at === undefined ? '공연장으로 떠나기 전에 들를 곳이에요.' : now < doing.at ? `${timeOf(doing.at)}에 가기로 했어요.` : `${timeOf(doing.at)}부터 둘러보는 시간이에요.`, label: '길 안내 열기', url: directionsUrl(doing.stop) }
    : doing.kind === 'go'
      ? { head: '지금은 공연장으로 갈 시간', body: `${day.venue}, ${doing.leg ? `${doing.from}에서 ${doing.leg.by === 'walk' ? '걸어서' : '지하철·버스로'} 약 ${doing.leg.minutes}분이에요. ` : ''}본인 확인 줄이 길 수 있어요.`, label: '길 안내 열기', url: directionsUrl(day.place) }
      : { head: station ? `끝나면 ${station}으로` : '돌아가는 길을 먼저 확인하세요', body: '끝나는 시간은 공지에 없어요. 사람이 몰려 역까지 평소보다 오래 걸려요.', label: station ? '역 위치 보기' : '지도 열기', url: mapSearchUrl(station ?? day.venue) };
  return (
    <View testID="concert-day" className="-mx-5 mb-8 bg-[#0b0b0d] px-5 pb-6 pt-4">
      <View className="flex-row items-center justify-between">
        <Text accessibilityRole="header" className="text-[17px] font-extrabold text-white">오늘은 공연 날</Text>
        <Text className="text-sm text-neutral-300">{fullDate(today).slice(6)}</Text>
      </View>
      <View className="my-4 flex-row items-end gap-3.5">
        {day.showAt !== undefined && doing.kind !== 'show' ? <PosterNumber size={78} color="#FFFFFF">{countdown(day.showAt - now)}</PosterNumber> : null}
        <View className="flex-1 pb-1.5">
          <Text className="text-lg font-bold text-white">{day.name}</Text>
          <Text className="text-sm text-neutral-300">{day.showAt === undefined ? '시작 시간은 예매처에서 확인하세요' : doing.kind === 'show' ? `${timeOf(day.showAt)}에 시작했어요` : '공연 시작까지 남은 시간'}</Text>
        </View>
      </View>
      <View className="rounded-2xl bg-[#1c1c21] p-[18px]">
        <Text accessibilityRole="header" className="text-xl font-extrabold leading-7 text-white">{task.head}</Text>
        <Text className="mb-3.5 mt-1.5 text-sm leading-[22px] text-neutral-300">{task.body}</Text>
        <BigButton label={task.label} onPress={open(task.url)} />
      </View>
      <PackList eventId={day.eventId} dark />
      <View className="mt-3 flex-row gap-2">
        {quick.map(([icon, label, go]) => (
          <Pressable key={label} accessibilityRole="button" accessibilityLabel={label} className="min-h-[66px] flex-1 items-center justify-center gap-1 rounded-2xl bg-[#1c1c21]" onPress={go}>
            <Text className="text-lg text-white" accessibilityElementsHidden importantForAccessibility="no">{icon}</Text>
            <Text className="text-[12.5px] font-bold text-white">{label}</Text>
          </Pressable>
        ))}
      </View>
      {day.showAt !== undefined ? (
        <View className="mt-4 flex-row justify-between">
          {([[timeOf(day.showAt - ARRIVE_BEFORE), '도착'], [timeOf(day.showAt), '공연']] as const).map(([time, label]) => <View key={label} className="flex-1"><PosterNumber size={25} color="#FFFFFF">{time}</PosterNumber><Text className="text-[13px] text-neutral-300">{label}</Text></View>)}
          <View className="flex-1 justify-end"><Text className="text-[15px] font-bold text-white">정보 없음</Text><Text className="text-[13px] text-neutral-300">막차</Text></View>
        </View>
      ) : null}
      <Text className="mt-3 text-[13px] leading-5 text-neutral-300">막차 시간은 모아 둔 자료가 없어요. 나가기 전에 지도 앱이나 역 안내에서 꼭 확인해 주세요.</Text>
    </View>
  );
}
