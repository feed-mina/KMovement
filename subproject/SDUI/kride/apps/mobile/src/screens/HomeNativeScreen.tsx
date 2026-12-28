import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSessionStore } from '@kride/core';
import { FEATURED_AREAS, resolveHomeSearch } from '../travelAreas';

type Props = { apiBase: string; onNavigate: (path: string) => void };

const CHIP_AREAS = [...FEATURED_AREAS.map(({ code, name }) => ({ code, name })), { code: '31', name: '경기' }];

type Tile = { path: string; icon: string; title: string; note: string; live?: { url: string; text: (count: string) => string } };

const TILES: Tile[] = [
  { path: '/TOUR_EXPLORE?category=HOLY', icon: '🎤', title: '성지', note: '촬영지 · 공연장 · 팝업' },
  { path: '/TOUR_EXPLORE?category=39', icon: '🍜', title: '맛집', note: '17개 시·도 맛집' },
  {
    path: '/KPOP_EXPLORE',
    icon: '💜',
    title: '아티스트',
    note: '공식 채널 모음',
    live: { url: '/api/v1/kpop/artists?q=&page=1&pageSize=1', text: (count) => `${count}팀` },
  },
  {
    path: '/KPOP_EVENTS',
    icon: '📅',
    title: '팬 일정',
    note: '다가오는 일정',
    live: { url: '/api/v1/kpop/event-feed?geography=all&page=1', text: (count) => `다가오는 ${count}건` },
  },
];

const APP_TOOLS: Tile[] = [
  { path: '/KRIDE_FOCUS', icon: '🧭', title: '여행봇', note: '물어보고 코스 받기' },
  { path: '/TRIP_LIVE', icon: '📍', title: '여행 중 모드', note: '다음 장소 · 비 · 웨이팅 대체' },
  { path: '/TRIP_LOG', icon: '📒', title: '내 여행 기록', note: '다녀옴 · 건너뜀 · 메모' },
  { path: '/KRIDE_MY_LIST', icon: '♥', title: '내 여행 목록', note: '저장한 코스 다시 보기' },
  { path: '/COMMUNITY_LIST', icon: '💬', title: '커뮤니티', note: '다른 팬의 여행 이야기' },
  { path: '/BLOCK_PREVIEW', icon: '🧱', title: '블록 기념품', note: '미리보기' },
];

/** Pages the app can only hand over to the web; the arrow and the heading say so before the press. */
const WEB_TOOLS = [
  { path: '/BENEFITS', title: '혜택함', note: '쿠폰 · 샘플' },
  { path: '/AI_ENGLISH_CHAT_PAGE', title: 'AI 영어 채팅', note: '프리미엄 · 로그인 필요' },
  { path: '/AI_JAPANESE_CHAT_PAGE', title: 'AI 일본어 채팅', note: '프리미엄 · 로그인 필요' },
];

/** The real count, or the plain note while loading and on failure; never a made-up 0 (web HomeLiveCount). */
const LiveNote = ({ tile, apiBase }: { tile: Tile; apiBase: string }) => {
  const [note, setNote] = useState(tile.note);
  const live = tile.live;
  useEffect(() => {
    if (!live) return undefined;
    let active = true;
    fetch(`${apiBase}${live.url}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => {
        const total = body?.data?.totalCount;
        if (active && Number.isInteger(total) && total >= 0) setNote(live.text(Number(total).toLocaleString('ko-KR')));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [apiBase, live]);
  return <Text className="text-xs leading-4 text-gray-600" numberOfLines={2}>{note}</Text>;
};

const TileGrid = ({ tiles, apiBase, onNavigate }: { tiles: Tile[] } & Props) => (
  <View className="flex-row flex-wrap justify-between">
    {tiles.map((tile) => (
      <Pressable
        key={tile.path}
        accessibilityRole="button"
        accessibilityLabel={`${tile.title} 열기`}
        className="mb-3 min-h-20 w-[48.5%] flex-row items-center gap-3 rounded-2xl border border-gray-200 bg-white px-3 py-3"
        onPress={() => onNavigate(tile.path)}
      >
        <View className="h-11 w-11 items-center justify-center rounded-full bg-[#fff0f1]">
          <Text className="text-xl text-kride" accessibilityElementsHidden importantForAccessibility="no">{tile.icon}</Text>
        </View>
        <View className="flex-1 gap-0.5">
          <Text className="text-base font-bold text-gray-900" numberOfLines={1}>{tile.title}</Text>
          <LiveNote tile={tile} apiBase={apiBase} />
        </View>
      </Pressable>
    ))}
  </View>
);

const Heading = ({ children }: { children: string }) => (
  <Text accessibilityRole="header" className="mb-3 mt-8 text-xl font-extrabold text-gray-900">{children}</Text>
);

/**
 * MAIN_PAGE, drawn like the web's landing home (metadata-project app/page.tsx):
 * one search, one main button, four tiles with live counts, popular provinces.
 * The metadata home was a stack of five tall cards, and none of them led to
 * the places, artists and events most people come for.
 */
export default function HomeNativeScreen({ apiBase, onNavigate }: Props) {
  const isLoggedIn = useSessionStore((s) => s.isLoggedIn);
  const isHydrated = useSessionStore((s) => s.isHydrated);
  const [value, setValue] = useState('');
  const submit = () => onNavigate(resolveHomeSearch(value));

  return (
    <ScrollView className="flex-1 bg-[#fdfbf7]" contentContainerClassName="px-5 pb-16 pt-16" keyboardShouldPersistTaps="handled">
      <Text className="mb-4 text-2xl font-bold text-kride">KRIDE</Text>

      <View className="rounded-3xl bg-[#fff0f1] px-5 pb-6 pt-7">
        <Text className="text-sm font-bold text-[#8b0610]">AI K-컬처 여행 플래너</Text>
        <Text accessibilityRole="header" className="mt-2 text-3xl font-extrabold leading-10 text-gray-900">
          {'좋아하는 K-컬처를 따라\n전국을 여행하세요.'}
        </Text>
        <View className="mt-5 flex-row items-center rounded-full border border-gray-300 bg-white pl-4 pr-1">
          <TextInput
            className="min-h-14 flex-1 text-base text-gray-950"
            value={value}
            onChangeText={setValue}
            maxLength={60}
            placeholder="지역 · 아티스트 이름"
            placeholderTextColor="#6b7280"
            autoCapitalize="none"
            returnKeyType="search"
            accessibilityLabel="어디로 떠날까요? 지역이나 아티스트 이름"
            onSubmitEditing={submit}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="검색"
            className="h-12 w-12 items-center justify-center rounded-full bg-gray-900"
            onPress={submit}
          >
            <Text className="text-xl font-bold text-white">→</Text>
          </Pressable>
        </View>
        <View className="mt-3 flex-row flex-wrap gap-2">
          {CHIP_AREAS.map((area) => (
            <Pressable
              key={area.code}
              accessibilityRole="button"
              accessibilityLabel={`${area.name} 둘러보기`}
              className="min-h-11 justify-center rounded-full border border-[#f5c2c5] bg-white px-4"
              onPress={() => onNavigate(`/TOUR_EXPLORE?area=${area.code}`)}
            >
              <Text className="font-semibold text-gray-800">{area.name}</Text>
            </Pressable>
          ))}
        </View>
        <Pressable
          accessibilityRole="button"
          className="mt-5 min-h-14 items-center justify-center rounded-2xl bg-kride px-4 py-3"
          onPress={() => onNavigate('/KRIDE_INTRO1')}
        >
          <Text className="text-base font-bold text-white">조건만 고르고 코스 받기</Text>
        </Pressable>
      </View>

      {isHydrated && !isLoggedIn ? (
        <Pressable
          accessibilityRole="button"
          className="mt-4 min-h-12 flex-row items-center justify-between gap-3 rounded-2xl border border-[#f5c2c5] bg-white px-4 py-3"
          onPress={() => onNavigate(`/LOGIN_PAGE?returnTo=${encodeURIComponent('/MAIN_PAGE')}`)}
        >
          <Text className="flex-1 text-sm leading-5 text-gray-800">로그인하면 저장한 코스와 아티스트를 이어서 볼 수 있어요</Text>
          <Text className="font-bold text-[#8b0610]">로그인</Text>
        </Pressable>
      ) : null}
      {isLoggedIn ? (
        <View className="mt-4 gap-2 rounded-2xl border border-gray-200 bg-white px-4 py-3">
          <Text className="text-sm font-bold text-gray-900">이어서 하기</Text>
          <View className="flex-row flex-wrap gap-2">
            {([['/KPOP_SAVED_ITEMS', '저장한 후보'], ['/KRIDE_MY_LIST', '내 여행 목록'], ['/MY_PAGE', '내 정보']] as const).map(([path, label]) => (
              <Pressable
                key={path}
                accessibilityRole="button"
                className="min-h-11 justify-center rounded-full border border-gray-300 px-4"
                onPress={() => onNavigate(path)}
              >
                <Text className="font-semibold text-gray-800">{label}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      <Heading>무엇부터 찾아볼까요?</Heading>
      <TileGrid tiles={TILES} apiBase={apiBase} onNavigate={onNavigate} />

      <Heading>인기 지역</Heading>
      <View className="flex-row flex-wrap justify-between">
        {FEATURED_AREAS.map((area) => (
          <Pressable
            key={area.code}
            accessibilityRole="button"
            accessibilityLabel={`${area.name} 맛집 보기`}
            className="mb-3 min-h-24 w-[48.5%] justify-center gap-1 rounded-2xl border border-gray-200 bg-white p-4"
            onPress={() => onNavigate(`/TOUR_EXPLORE?area=${area.code}&category=39`)}
          >
            <Text className="text-lg font-extrabold text-gray-900">{area.name}</Text>
            <Text className="text-xs leading-5 text-gray-600">{area.tagline}</Text>
          </Pressable>
        ))}
      </View>

      <Heading>여행을 더 즐겁게</Heading>
      <TileGrid tiles={APP_TOOLS} apiBase={apiBase} onNavigate={onNavigate} />

      <Heading>웹에서 이어서 쓰기</Heading>
      <View className="rounded-2xl border border-gray-200 bg-white px-4">
        {WEB_TOOLS.map((tool, index) => (
          <Pressable
            key={tool.path}
            accessibilityRole="button"
            className={`min-h-14 flex-row items-center justify-between gap-3 py-3 ${index ? 'border-t border-gray-100' : ''}`}
            onPress={() => onNavigate(tool.path)}
          >
            <View className="flex-1">
              <Text className="text-base font-semibold text-gray-900">{tool.title}</Text>
              <Text className="text-xs text-gray-600">{tool.note}</Text>
            </View>
            <Text className="text-lg text-gray-500" accessibilityElementsHidden importantForAccessibility="no">↗</Text>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}
