import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, Text, TextInput, View } from 'react-native';

const PAGE_SIZE = 8;

type Artist = { id: number | string; slug?: string; nameKo?: string; nameEn?: string; name?: string; imageUrl?: string; image_url?: string };
type ArtistPage = { items: Artist[]; totalCount: number };
type State =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; items: Artist[]; totalCount: number; page: number };

const artistName = (a: Artist) => String(a.nameKo || a.nameEn || a.name || '이름 없음');

/** Reads `/api/v1/kpop/artists` the same way the web's ArtistCatalogScreen does. */
export const fetchArtistPage = async (apiBase: string, query: string, page: number): Promise<ArtistPage> => {
  const params = `q=${encodeURIComponent(query)}&page=${page}&pageSize=${PAGE_SIZE}`;
  const res = await fetch(`${apiBase}/api/v1/kpop/artists?${params}`);
  if (!res.ok) throw new Error(String(res.status));
  const body = await res.json();
  const data = body?.data;
  if (!data || !Array.isArray(data.items) || !Number.isFinite(Number(data.totalCount))) {
    throw new Error('invalid artist response');
  }
  return { items: data.items, totalCount: Number(data.totalCount) };
};

type Props = {
  apiBase: string;
  onNavigate: (path: string) => void;
};

/**
 * KPOP_EXPLORE, drawn like the web (ArtistCatalogScreen + KpopNav, H6):
 * 아티스트·이벤트·상품 tabs, a search box that searches as you type, and the
 * artist list with "더 보기". The metadata version was a black header and three
 * red buttons; the web draws this page with its own code.
 */
export default function KpopExploreNativeScreen({ apiBase, onNavigate }: Props) {
  const [draft, setDraft] = useState('');
  const [query, setQuery] = useState('');
  const [state, setState] = useState<State>({ status: 'loading' });
  const [moreBusy, setMoreBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (debounce.current) clearTimeout(debounce.current);
  }, []);

  useEffect(() => {
    let active = true;
    setState({ status: 'loading' });
    fetchArtistPage(apiBase, query, 1)
      .then((page) => {
        if (active) setState({ status: 'ready', items: page.items, totalCount: page.totalCount, page: 1 });
      })
      .catch(() => {
        if (active) setState({ status: 'error' });
      });
    return () => {
      active = false;
    };
  }, [apiBase, query, retry]);

  const type = (value: string) => {
    setDraft(value);
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(() => setQuery(value.trim()), 300);
  };

  const loadMore = useCallback(async () => {
    if (state.status !== 'ready' || moreBusy) return;
    setMoreBusy(true);
    try {
      const next = await fetchArtistPage(apiBase, query, state.page + 1);
      setState({ status: 'ready', items: [...state.items, ...next.items], totalCount: next.totalCount, page: state.page + 1 });
    } catch {
      // Keep what is shown; the button stays so the person can try again.
    } finally {
      setMoreBusy(false);
    }
  }, [apiBase, moreBusy, query, state]);

  const total = state.status === 'ready' ? state.totalCount : undefined;
  const remaining = state.status === 'ready' ? Math.max(0, state.totalCount - state.items.length) : 0;

  return (
    <ScrollView className="flex-1 bg-[#fdfbf7]" contentContainerClassName="px-5 pb-32 pt-16" keyboardShouldPersistTaps="handled">
      <Text className="mb-4 text-2xl font-bold text-kride">KRIDE</Text>

      <View className="mb-5 flex-row border-b border-gray-200" accessibilityRole="tablist">
        <View accessibilityRole="tab" accessibilityState={{ selected: true }} className="-mb-px flex-row items-center gap-2 border-b-2 border-kride px-3 py-3">
          <Text className="font-bold text-[#8b0610]">아티스트</Text>
          {total != null ? (
            <Text className="rounded-full bg-[#fff0f1] px-2 text-xs font-bold text-[#8b0610]">{String(total)}</Text>
          ) : null}
        </View>
        <Pressable accessibilityRole="tab" className="min-h-12 justify-center px-3" onPress={() => onNavigate('/KPOP_EVENTS')}>
          <Text className="font-semibold text-gray-500">이벤트</Text>
        </Pressable>
        <Pressable accessibilityRole="tab" className="min-h-12 justify-center px-3" onPress={() => onNavigate('/KPOP_PRODUCTS')}>
          <Text className="font-semibold text-gray-500">상품</Text>
        </Pressable>
      </View>

      <Text className="text-sm font-bold text-[#8b0610]">K-POP · 아티스트</Text>
      <Text accessibilityRole="header" className="mt-2 text-3xl font-extrabold leading-10 text-gray-900">좋아하는 아티스트를 만나보세요</Text>
      <Text className="mt-2 text-base leading-6 text-gray-600">공식 소식을 살펴보고, 함께하고 싶은 순간을 내 목록에 담아요.</Text>

      <Text className="mt-6 text-sm font-semibold text-gray-500">아티스트 이름</Text>
      <View className="mt-2 flex-row items-center rounded-full border border-gray-300 bg-white px-4">
        <Text accessibilityElementsHidden importantForAccessibility="no">🔍</Text>
        <TextInput
          className="min-h-12 flex-1 px-3 text-base text-gray-950"
          value={draft}
          onChangeText={type}
          placeholder="이름으로 바로 찾기 (한/영)"
          placeholderTextColor="#9ca3af"
          autoCapitalize="none"
          returnKeyType="search"
          accessibilityLabel="아티스트 이름으로 찾기"
          onSubmitEditing={() => setQuery(draft.trim())}
        />
        {draft ? (
          <Pressable accessibilityRole="button" className="min-h-11 justify-center" onPress={() => { setDraft(''); setQuery(''); }}>
            <Text className="text-sm font-semibold text-gray-600">초기화</Text>
          </Pressable>
        ) : null}
      </View>

      <Text accessibilityLiveRegion="polite" className="mb-3 mt-6 text-xl font-bold text-gray-800">
        {state.status === 'loading'
          ? '아티스트를 불러오는 중…'
          : state.status === 'error'
            ? '아티스트를 불러오지 못했어요'
            : `${query ? `“${query}” 검색 · ` : ''}${state.totalCount}명의 아티스트`}
      </Text>

      {state.status === 'loading' ? <ActivityIndicator color="#e50914" /> : null}
      {state.status === 'error' ? (
        <Pressable accessibilityRole="button" className="min-h-12 items-center justify-center rounded-xl bg-kride px-4 py-3" onPress={() => setRetry((n) => n + 1)}>
          <Text className="font-bold text-white">다시 시도</Text>
        </Pressable>
      ) : null}
      {state.status === 'ready' && state.items.length === 0 ? (
        <Text className="text-base text-gray-600">
          {query ? '조건에 맞는 아티스트가 없어요. 이름을 바꿔 보세요.' : '아직 공개된 아티스트가 없어요.'}
        </Text>
      ) : null}
      {state.status === 'ready' ? (
        <View className="flex-row flex-wrap justify-between">
          {state.items.map((artist) => {
            const name = artistName(artist);
            const image = artist.imageUrl || artist.image_url;
            return (
              <Pressable
                key={String(artist.id)}
                accessibilityRole="button"
                accessibilityLabel={`${name} 상세 보기`}
                className="mb-3 w-[48%] items-center gap-2 rounded-2xl border border-gray-200 bg-white px-3 py-4"
                onPress={() => onNavigate(`/KPOP_ARTIST_DETAIL?artistId=${encodeURIComponent(String(artist.id))}`)}
              >
                <View className="h-20 w-20 items-center justify-center overflow-hidden rounded-full bg-[#fff0f1]">
                  {image && /^https?:\/\//.test(image) ? (
                    <Image source={{ uri: image }} className="h-full w-full" resizeMode="cover" accessibilityIgnoresInvertColors />
                  ) : (
                    <Text className="text-2xl font-extrabold text-kride">{name.slice(0, 1).toUpperCase()}</Text>
                  )}
                </View>
                <Text className="text-center text-base font-bold text-gray-900" numberOfLines={1}>{name}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {state.status === 'ready' && remaining > 0 ? (
        <Pressable
          accessibilityRole="button"
          disabled={moreBusy}
          className="mt-2 min-h-12 items-center justify-center rounded-xl border border-gray-300 bg-white px-4 py-3"
          onPress={() => void loadMore()}
        >
          <Text className="font-bold text-gray-800">{moreBusy ? '불러오는 중…' : `더 보기 · ${remaining}명 남음`}</Text>
        </Pressable>
      ) : null}
    </ScrollView>
  );
}
