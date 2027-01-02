import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { useSessionStore } from '@kride/core';
import { monthLabel, monthsOf, nextRound, shortName } from './concerts';
import { coverColors } from './covers';
import { BigButton, Chip, KopisSource, MiniTicket, ShowTicket } from './ShowParts';
import { useShows } from './useShows';

const SHORTCUTS: Array<[string, string, string]> = [
  ['/KPOP_EVENTS', '♪', '공연 보기'],
  ['/TOUR_EXPLORE?category=HOLY', '◎', '성지 걷기'],
  ['/TOUR_EXPLORE?category=39', '♨', '맛집'],
  ['/KPOP_PRODUCTS', '▣', '굿즈 찾기'],
];
export const showDetailPath = (id: number) => `/KPOP_EVENT_DETAIL?eventId=${id}`;

/** 홈 맨 위의 다음 한국 공연 (웹 components/concerts/HomeShows.tsx 와 같다). 공연이 없거나 못 읽으면 아무것도 그리지 않는다. */
export default function HomeShows({ apiBase, onNavigate }: { apiBase: string; onNavigate: (path: string) => void }) {
  const isLoggedIn = useSessionStore((state) => state.isLoggedIn);
  const all = useShows(apiBase);
  const mine = useShows(apiBase, { mine: true, skip: !isLoggedIn });
  const [picked, setPicked] = useState<number | null>(null);
  const followed = useMemo(() => new Set(mine.artists.map((artist) => artist.id)), [mine.artists]);
  const artists = useMemo(() => {
    const found = new Map<number, string>();
    for (const show of all.shows) if (!found.has(show.artistId)) found.set(show.artistId, shortName(show.artist));
    return [...found].map(([id, name]) => ({ id, name })).sort((a, b) => Number(followed.has(b.id)) - Number(followed.has(a.id))).slice(0, 8);
  }, [all.shows, followed]);

  if (all.status === 'loading') return <View className="mb-6 min-h-[120px] items-center justify-center rounded-2xl bg-gray-100"><ActivityIndicator color="#e50914" accessibilityLabel="공연을 불러오는 중" /></View>;
  if (all.status !== 'ready' || all.shows.length === 0) return null;

  const { shows, today } = all;
  const mineNext = shows.find((show) => followed.has(show.artistId));
  const hero = (picked !== null && shows.find((show) => show.artistId === picked)) || mineNext || shows[0];
  const round = nextRound(hero, today);
  const month = monthsOf(shows, today)[0];
  const others = shows.filter((show) => show.id !== hero.id).slice(0, 8);
  return (
    <View testID="home-shows" className="mb-8">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} className="-mx-5 mb-3" contentContainerClassName="gap-2 px-5">
        <Chip label={mineNext ? '내 아티스트' : '다음 공연'} on={picked === null} onPress={() => setPicked(null)} />
        {artists.map((artist) => <Chip key={artist.id} label={artist.name} dot={coverColors(artist.name).bg} on={picked === artist.id} onPress={() => setPicked(artist.id)} />)}
        <Chip label="추가" onPress={() => onNavigate('/KPOP_EXPLORE')} />
      </ScrollView>
      <ShowTicket show={hero} today={today} action={(
        <View className="gap-1">
          <BigButton label="이 공연으로 코스 만들기" onPress={() => onNavigate(`/SHOW_COURSE?eventId=${round.id}`)} />
          <Pressable accessibilityRole="button" className="min-h-11 items-center justify-center" onPress={() => onNavigate(showDetailPath(round.id))}><Text className="text-sm font-semibold text-gray-700">공연 자세히 보기</Text></Pressable>
        </View>
      )} />
      <View className="mb-2 mt-6 flex-row items-center justify-between">
        <Text accessibilityRole="header" className="text-lg font-extrabold text-gray-900">{`${monthLabel(`${month.key}-01`)} 한국 공연 `}<Text className="text-kride">{`${month.count}건`}</Text></Text>
        <Pressable accessibilityRole="button" accessibilityLabel="한국 공연 모두 보기" className="min-h-11 justify-center" onPress={() => onNavigate('/KPOP_EVENTS')}><Text className="text-sm font-semibold text-gray-600">모두 보기</Text></Pressable>
      </View>
      {others.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} className="-mx-5" contentContainerClassName="gap-2.5 px-5">
          {others.map((show) => <MiniTicket key={show.id} show={show} today={today} onOpen={() => onNavigate(showDetailPath(show.id))} />)}
        </ScrollView>
      ) : null}
      <View className="mt-3.5 flex-row gap-2">
        {SHORTCUTS.map(([path, icon, label]) => (
          <Pressable key={path} accessibilityRole="button" accessibilityLabel={label} className="min-h-[68px] flex-1 items-center justify-center gap-1 rounded-2xl border border-gray-200 bg-white" onPress={() => onNavigate(path)}>
            <Text className="text-xl text-gray-900" accessibilityElementsHidden importantForAccessibility="no">{icon}</Text>
            <Text className="text-[13px] font-bold text-gray-900">{label}</Text>
          </Pressable>
        ))}
      </View>
      <KopisSource shows={[hero, ...others]} />
    </View>
  );
}
