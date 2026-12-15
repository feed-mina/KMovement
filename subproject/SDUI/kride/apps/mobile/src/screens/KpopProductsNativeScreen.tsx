import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { normalizeKpopProductCandidate, type KpopProductCandidate } from '@kride/core';
import { ProductCandidateCardLeaf } from '../kpopProductLeaves';
import { webScreenUrl } from '../screenPolicy';

const MAX_QUERY = 120;
const PUBLIC_POLICY = 'public-evidence-v1';

type Mode = 'upload' | 'url' | 'text';
type State =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'invalid' }
  | { status: 'ready'; items: KpopProductCandidate[] };

export type ProductFilters = { q?: string; artistId?: string; eventId?: string };

/**
 * Reads the public product list the way the web's PublicProductCatalogScreen
 * does: `view=public`, no sign-in, and only trusts answers that carry the
 * public-evidence header. The older call without `view=public` is what
 * showed "서버 오류가 발생했습니다" in the app.
 */
export const fetchPublicProductCandidates = async (
  apiBase: string,
  filters: ProductFilters,
  signal?: AbortSignal,
): Promise<KpopProductCandidate[]> => {
  const params = new URLSearchParams({ view: 'public', limit: '20' });
  if (filters.q) params.set('q', filters.q);
  if (filters.artistId) params.set('artistId', filters.artistId);
  if (filters.eventId) params.set('eventId', filters.eventId);
  const response = await fetch(`${apiBase}/api/v1/kpop/product-candidates?${params.toString()}`, {
    signal,
    credentials: 'omit',
  });
  if (response.status === 400) throw new Error('invalid');
  if (!response.ok) throw new Error(String(response.status));
  const body = await response.json();
  if (!Array.isArray(body?.data) || response.headers.get('X-Candidate-Policy') !== PUBLIC_POLICY) {
    throw new Error('invalid public contract');
  }
  return body.data.map(normalizeKpopProductCandidate);
};

const MODES: [Mode, string][] = [
  ['upload', '사진 올리기'],
  ['url', '이미지·게시물 주소'],
  ['text', '상품명·브랜드'],
];

type Props = {
  apiBase: string;
  initial?: ProductFilters;
  onNavigate: (path: string) => void;
};

/**
 * KPOP_PRODUCTS, drawn like the web (PublicProductCatalogScreen + KpopNav):
 * a light page with the 아티스트·이벤트·상품 tabs, the 「사진 속 아이템 찾기」
 * heading, the evidence guide and three ways to search.
 *
 * Photo and address search run the AI analysis, which stays on the web for now
 * (the owner asked to leave the AI find page as it is), so those two tabs offer
 * the web page. The app opens on 상품명·브랜드, the search that works here.
 */
export default function KpopProductsNativeScreen({ apiBase, initial, onNavigate }: Props) {
  const startQuery = (initial?.q || '').trim();
  const [mode, setMode] = useState<Mode>('text');
  const [draft, setDraft] = useState(startQuery);
  const [query, setQuery] = useState(startQuery);
  const [inputError, setInputError] = useState('');
  const [retry, setRetry] = useState(0);
  const [guideOpen, setGuideOpen] = useState(false);
  const [state, setState] = useState<State>({ status: 'loading' });
  const artistId = initial?.artistId || '';
  const eventId = initial?.eventId || '';

  useEffect(() => {
    let active = true;
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 15000);
    setState({ status: 'loading' });
    fetchPublicProductCandidates(apiBase, { q: query, artistId, eventId }, abort.signal)
      .then((items) => {
        if (active) setState({ status: 'ready', items });
      })
      .catch((error) => {
        if (active) setState(error instanceof Error && error.message === 'invalid' ? { status: 'invalid' } : { status: 'error' });
      })
      .finally(() => clearTimeout(timer));
    return () => {
      active = false;
      clearTimeout(timer);
      abort.abort();
    };
  }, [apiBase, query, artistId, eventId, retry]);

  const search = (value: string) => {
    const q = value.trim();
    if (q.length > MAX_QUERY) {
      setInputError('검색어는 120자 이내로 입력해 주세요.');
      return;
    }
    setInputError('');
    if (q === query) setRetry((n) => n + 1);
    else setQuery(q);
  };

  const heading =
    state.status === 'loading'
      ? '후보를 찾는 중…'
      : state.status === 'error'
        ? '불러오기 오류'
        : state.status === 'invalid'
          ? '검색 조건 확인'
          : `공개 후보 ${state.items.length}개`;
  const webUrl = webScreenUrl('KPOP_PRODUCTS', apiBase);

  return (
    <ScrollView className="flex-1 bg-[#fdfbf7]" contentContainerClassName="px-5 pb-32 pt-16" keyboardShouldPersistTaps="handled">
      <Text className="mb-4 text-2xl font-bold text-kride">KRIDE</Text>

      <View className="mb-5 flex-row border-b border-gray-200" accessibilityRole="tablist">
        <Pressable accessibilityRole="tab" className="min-h-12 justify-center px-3" onPress={() => onNavigate('/KPOP_EXPLORE')}>
          <Text className="font-semibold text-gray-500">아티스트</Text>
        </Pressable>
        <Pressable accessibilityRole="tab" className="min-h-12 justify-center px-3" onPress={() => onNavigate('/KPOP_EVENTS')}>
          <Text className="font-semibold text-gray-500">이벤트</Text>
        </Pressable>
        <View accessibilityRole="tab" accessibilityState={{ selected: true }} className="-mb-px justify-center border-b-2 border-kride px-3 py-3">
          <Text className="font-bold text-[#8b0610]">상품</Text>
        </View>
      </View>

      <Text className="text-sm font-bold text-[#8b0610]">K-POP · 공개 상품 후보</Text>
      <Text accessibilityRole="header" className="mt-3 text-3xl font-extrabold leading-10 text-gray-900">사진 속 아이템 찾기</Text>
      <Text className="mt-3 text-base leading-6 text-gray-600">
        사진이나 이미지 주소에서 원하는 물건을 고르고, 상품 후보와 근거를 확인해 보세요.
      </Text>

      <View className="mt-5 rounded-xl border border-gray-300 bg-white">
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: guideOpen }}
          className="min-h-12 flex-row items-center gap-2 px-4 py-3"
          onPress={() => setGuideOpen((open) => !open)}
        >
          <Text className="text-gray-900">{guideOpen ? '▼' : '▶'}</Text>
          <Text className="text-base font-bold text-gray-900">후보와 근거 안내</Text>
        </Pressable>
        {guideOpen ? (
          <View className="gap-2 px-4 pb-4">
            <Text className="text-sm leading-5 text-gray-700">검색 결과는 후보이며 동일 상품·정품·구매 적합성, 현재 재고와 가격을 보장하지 않습니다.</Text>
            <Text className="text-sm leading-5 text-gray-700">사진이 닮은 정도와 실제 착용 근거는 다릅니다. 승인된 카탈로그의 설명·출처·확인 시각을 함께 확인해 주세요. 근거 부족으로 후보가 없을 수 있습니다.</Text>
            <Text className="text-sm leading-5 text-gray-700">확인 시각은 원본 기록입니다. 시간대가 없는 값은 한국시간으로 변환하지 않습니다.</Text>
          </View>
        ) : null}
      </View>

      <View className="mt-6 flex-row flex-wrap gap-2" accessibilityLabel="상품 검색 방식">
        {MODES.map(([value, label]) => {
          const on = mode === value;
          return (
            <Pressable
              key={value}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              className={`min-h-12 justify-center rounded-xl border px-4 py-2 ${on ? 'border-[#c1001f] bg-[#c1001f]' : 'border-gray-300 bg-white'}`}
              onPress={() => setMode(value)}
            >
              <Text className={`font-bold ${on ? 'text-white' : 'text-gray-800'}`}>{label}</Text>
            </Pressable>
          );
        })}
      </View>

      {mode !== 'text' ? (
        <View className="mt-5 gap-3 rounded-xl border border-[#f2d8a7] bg-[#fff6e5] p-4">
          <Text className="text-base font-bold text-gray-900">
            {mode === 'upload' ? '사진으로 찾기는 웹에서 할 수 있어요' : '주소로 찾기는 웹에서 할 수 있어요'}
          </Text>
          <Text className="text-sm leading-5 text-gray-700">
            사진 분석과 주소 불러오기는 아직 앱에 없어요. 웹에서 열거나, 상품명·브랜드로 찾아보세요.
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {webUrl ? (
              <Pressable accessibilityRole="link" className="min-h-12 justify-center rounded-xl bg-kride px-4 py-2" onPress={() => void Linking.openURL(webUrl)}>
                <Text className="font-bold text-white">웹에서 열기</Text>
              </Pressable>
            ) : null}
            <Pressable accessibilityRole="button" className="min-h-12 justify-center rounded-xl border border-gray-300 bg-white px-4 py-2" onPress={() => setMode('text')}>
              <Text className="font-bold text-gray-800">상품명·브랜드로 찾기</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {mode === 'text' ? (
        <View className="mt-5">
          <Text className="text-sm font-semibold text-gray-600">상품명 또는 브랜드</Text>
          <View className="mt-2 flex-row items-center gap-2">
            <TextInput
              className="min-h-12 flex-1 rounded-xl border border-gray-300 bg-white px-4 text-base text-gray-950"
              value={draft}
              onChangeText={(value) => { setDraft(value); setInputError(''); }}
              placeholder="예: 응원봉, 포토카드"
              placeholderTextColor="#9ca3af"
              returnKeyType="search"
              accessibilityLabel="상품명 또는 브랜드"
              onSubmitEditing={() => search(draft)}
            />
            <Pressable accessibilityRole="button" className="min-h-12 justify-center rounded-xl bg-kride px-4" onPress={() => search(draft)}>
              <Text className="font-bold text-white">후보 검색</Text>
            </Pressable>
          </View>
          <View className="mt-2 flex-row items-start justify-between gap-2">
            <Text className="flex-1 text-xs leading-5 text-gray-500">검색어는 120자까지 입력할 수 있어요. 한 번에 최대 20개 후보를 보여요.</Text>
            {draft || query ? (
              <Pressable accessibilityRole="button" className="min-h-11 justify-center px-2" onPress={() => { setDraft(''); search(''); }}>
                <Text className="text-sm font-semibold text-gray-600">초기화</Text>
              </Pressable>
            ) : null}
          </View>
          {inputError ? <Text accessibilityRole="alert" className="mt-1 text-sm text-kride">{inputError}</Text> : null}

          <Text accessibilityLiveRegion="polite" className="mb-3 mt-6 text-xl font-bold text-gray-800">{heading}</Text>
          {state.status === 'loading' ? <ActivityIndicator color="#e50914" /> : null}
          {state.status === 'invalid' ? (
            <Text className="text-base text-gray-600">검색어는 120자 이내로 입력해 주세요. 아티스트·이벤트 번호도 올바른 양수여야 해요.</Text>
          ) : null}
          {state.status === 'error' ? (
            <View className="gap-3">
              <Text className="text-base text-gray-600">상품 후보를 불러오지 못했어요. 검색 조건은 그대로 두었어요.</Text>
              <Pressable accessibilityRole="button" className="min-h-12 items-center justify-center rounded-xl bg-kride px-4 py-3" onPress={() => setRetry((n) => n + 1)}>
                <Text className="font-bold text-white">다시 시도</Text>
              </Pressable>
            </View>
          ) : null}
          {state.status === 'ready' && state.items.length === 0 ? (
            <Text className="text-base leading-6 text-gray-600">
              조건에 맞고 공개 근거가 충분한 후보가 없어요. 상품이 없다는 뜻은 아니며, 근거 부족도 정상적인 결과예요. 검색어를 바꾸거나 초기화해 주세요.
            </Text>
          ) : null}
          {state.status === 'ready' && state.items.length > 0 ? (
            <View className="gap-3">
              {state.items.map((candidate) => (
                <ProductCandidateCardLeaf key={String(candidate.id)} candidate={candidate} apiBase={apiBase} />
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
    </ScrollView>
  );
}
