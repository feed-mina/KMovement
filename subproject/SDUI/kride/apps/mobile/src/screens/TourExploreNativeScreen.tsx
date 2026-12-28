import type React from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Image, Linking, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import KrideTileMap from '../components/KrideTileMap';
import { MAX_SAVED_PLACES, refreshSavedPlaces, toSavedPlace, toggleSavedPlace } from '../travel/savedPlaces';
import type { SavedState } from '../travel/savedPlaces';
import { useSavedPlaces } from '../travel/useSavedPlaces';
import { TRAVEL_AREAS, resolveArea } from '../travelAreas';

const PAGE_SIZE = 24;

export type Place = {
  contentId?: string;
  contentTypeId?: string;
  areaCode?: string;
  title: string;
  addr?: string;
  mapX?: number;
  mapY?: number;
  firstImage?: string;
  thumbnail?: string;
  imageCredit?: string;
  tel?: string;
  artist?: string;
  fandomInfo?: string;
  recommendReason?: string;
  sourceUrl?: string;
  verificationStatus?: string | null;
};
type District = { code: string; name: string };
type Sort = 'A' | 'C';
type State = { status: 'loading' } | { status: 'error' } | { status: 'ready'; places: Place[]; page: number; more: boolean };

/** Same five categories, names and order as the web's TourExploreScreen. */
export const CATEGORIES: Array<[string, string]> = [
  ['HOLY', '성지'],
  ['HOLY_FOOD', '성지 맛집'],
  ['39', '맛집'],
  ['12', '관광지'],
  ['14', '문화시설'],
];
const isHoly = (category: string) => category.startsWith('HOLY');
export const resolveCategory = (value?: string | null) =>
  CATEGORIES.some(([id]) => id === value) ? String(value) : '39';

type Query = { category: string; area: string; district: District | null; sort: Sort };

/** The addresses behind the web's fetchHolyPois / fetchRestaurants / fetchTourPois. */
export const placesUrl = (apiBase: string, { category, area, district, sort }: Query, page: number) => {
  const params: string[] = [`areaCode=${area}`];
  if (isHoly(category)) {
    // Nationwide 성지 rows carry no TourAPI district code; the server matches the address text.
    if (district) params.push(`sigunguName=${encodeURIComponent(district.name)}`);
    if (category === 'HOLY_FOOD') params.push('kind=FOOD');
    return `${apiBase}/api/v1/tour/holy?${params.join('&')}`;
  }
  if (district) params.push(`sigunguCode=${district.code}`);
  params.push(`arrange=${sort}`, `numOfRows=${PAGE_SIZE}`, `pageNo=${page}`);
  if (category === '39') return `${apiBase}/api/v1/tour/restaurants?${params.join('&')}`;
  return `${apiBase}/api/v1/tour/poi?contentTypeId=${category}&${params.join('&')}`;
};

const readList = async <T,>(url: string): Promise<T[]> => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(String(res.status));
  const data = (await res.json())?.data;
  if (!Array.isArray(data)) throw new Error('invalid list');
  return data;
};

/** Android refuses plain http pictures; TourAPI serves the same file over https. */
export const secureImage = (url?: string) => {
  const value = String(url ?? '').trim().replace(/^http:\/\//i, 'https://');
  return /^https:\/\/\S+$/.test(value) ? value : '';
};

const coordinates = (place: Place) => {
  const lat = Number(place.mapY);
  const lng = Number(place.mapX);
  return lat >= 33 && lat <= 39 && lng >= 124 && lng <= 132 ? { lat, lng } : null;
};

const shortAddress = (addr?: string) => String(addr ?? '').trim().split(/\s+/).slice(0, 2).join(' ');

export const mapLink = (place: Place) => {
  const at = coordinates(place);
  if (at) return `https://map.kakao.com/link/map/${encodeURIComponent(place.title.replace(/,/g, ' '))},${at.lat},${at.lng}`;
  return `https://map.kakao.com/link/search/${encodeURIComponent([shortAddress(place.addr), place.title].filter(Boolean).join(' '))}`;
};

const BADGES: Record<string, { label: string; tip: string }> = {
  PENDING: { label: '확인 필요', tip: '아티스트와 이 장소의 관계를 아직 확인하고 있어요.' },
  UNOFFICIAL: { label: '비공식', tip: '공식 발표나 언론 보도는 없고 팬들이 찾아낸 장소예요.' },
};

/** Muted pairs from the web's placeholderThumbnail: most 성지 have no photo, and grey boxes read as broken. */
const TONES = [
  ['#F4DADB', '#7C3B3F'], ['#F6E4CE', '#7A5426'], ['#DEE7DC', '#3E5140'], ['#D9E3EF', '#35506E'],
  ['#E3DCEC', '#4C3F66'], ['#EFE0D6', '#6B4632'], ['#D6E7E5', '#2F5551'], ['#EEDCE4', '#6B3A4C'],
];
const toneOf = (seed: string) => {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (Math.imul(hash, 31) + seed.charCodeAt(i)) >>> 0;
  return TONES[hash % TONES.length];
};

const PlacePhoto = ({ place, large = false }: { place: Place; large?: boolean }) => {
  const src = secureImage(large ? place.firstImage || place.thumbnail : place.thumbnail || place.firstImage);
  const [failed, setFailed] = useState('');
  const [background, ink] = toneOf(place.title);
  const size = large ? 'h-52 w-full' : 'aspect-[16/11] w-full';
  if (src && failed !== src) {
    return (
      <Image source={{ uri: src }} className={size} resizeMode="cover" accessible accessibilityLabel={`${place.title} 사진`} onError={() => setFailed(src)} />
    );
  }
  return (
    <View className={`${size} items-center justify-center`} style={{ backgroundColor: background }}>
      <Text className="text-4xl font-bold" style={{ color: ink }} accessibilityElementsHidden importantForAccessibility="no">
        {Array.from(place.title.trim())[0] ?? '·'}
      </Text>
    </View>
  );
};

const Chip = ({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) => (
  <Pressable
    accessibilityRole="button"
    accessibilityState={{ selected: on }}
    className={`min-h-11 justify-center rounded-full border px-4 ${on ? 'border-kride bg-[#fff0f1]' : 'border-gray-300 bg-white'}`}
    onPress={onPress}
  >
    <Text className={on ? 'font-bold text-[#8b0610]' : 'text-gray-700'}>{label}</Text>
  </Pressable>
);

const Rail = ({ children }: { children: React.ReactNode }) => (
  <ScrollView horizontal showsHorizontalScrollIndicator={false} className="-mx-5 mt-2" contentContainerClassName="gap-2 px-5">
    {children}
  </ScrollView>
);

/** Presses ♡ for one place, and says why when it cannot be kept. */
const pressHeart = (place: Place) => {
  const target = toSavedPlace(place);
  if (!target) {
    Alert.alert('저장할 수 없는 장소예요', '위치 정보가 없어서 계정과 코스에 넣을 수 없어요.');
    return;
  }
  const result = toggleSavedPlace(target);
  if (result === 'full') {
    Alert.alert(`${MAX_SAVED_PLACES}곳까지 저장할 수 있어요`, '저장한 장소의 ♥를 눌러 몇 곳을 뺀 뒤 다시 눌러 주세요.');
  } else if (result === 'relogin') {
    Alert.alert('다시 로그인해 주세요', '회원 정보를 확인하지 못했어요. 마이에서 로그아웃한 뒤 다시 로그인하면 저장할 수 있어요.');
  } else if (result === 'not-ready') {
    Alert.alert('저장한 장소를 불러오는 중이에요', '잠시 뒤에 다시 눌러 주세요.');
  }
};

/** 44dp round button. The label is the web's: "이름 저장" / "이름 저장 취소". */
const Heart = ({ place, saved, className = '' }: { place: Place; saved: boolean; className?: string }) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={`${place.title} ${saved ? '저장 취소' : '저장'}`}
    accessibilityState={{ selected: saved }}
    className={`h-11 w-11 items-center justify-center rounded-full border border-gray-200 bg-white ${className}`}
    onPress={() => pressHeart(place)}
  >
    <Text className={`text-xl ${saved ? 'text-kride' : 'text-gray-700'}`}>{saved ? '♥' : '♡'}</Text>
  </Pressable>
);

/** Where the hearts are kept right now, and what to do when they are not in the account yet. */
const savedNote = ({ sync, places, pending, guestMoves, refused }: SavedState): { text: string; action?: 'login' | 'retry' } | null => {
  const count = `♥ 저장 ${places.length}곳`;
  if (sync === 'error') {
    return {
      text: pending > 0
        ? `${count} · 아직 계정에 올리지 못한 것이 ${pending}개 있어요. 휴대폰에 두었다가 다시 올릴게요.`
        : '계정의 저장 장소를 확인하지 못했어요.',
      action: 'retry',
    };
  }
  if (sync === 'relogin') return { text: '마이에서 로그아웃한 뒤 다시 로그인하면 장소를 저장할 수 있어요.' };
  if (sync === 'synced' && refused > 0) {
    return { text: `${count} · ${refused}곳은 계정에 넣지 못했어요. 계정에는 ${MAX_SAVED_PLACES}곳까지 저장돼요.` };
  }
  if (places.length === 0) return null;
  if (sync === 'synced') return { text: `${count} · 내 계정에 저장됨` };
  if (sync === 'syncing') return { text: `${count} · 계정과 맞추는 중…` };
  return {
    text: guestMoves
      ? `${count} · 이 휴대폰에 보관 중이에요. 로그인하면 계정으로 옮겨요.`
      : `${count} · 이 휴대폰에만 있어요. 계정에 저장하려면 로그인한 뒤 ♡를 눌러 주세요.`,
    action: 'login',
  };
};

const PlaceDetail = ({ place, saved, onClose }: { place: Place; saved: boolean; onClose: () => void }) => {
  const at = coordinates(place);
  const badge = place.verificationStatus ? BADGES[place.verificationStatus] : undefined;
  const phone = String(place.tel ?? '').replace(/[^0-9+]/g, '');
  const source = /^https?:\/\/\S+$/.test(String(place.sourceUrl ?? '')) ? String(place.sourceUrl) : '';
  const markers = useMemo(() => (at ? [{ id: place.contentId, ...at, name: place.title }] : []), [at?.lat, at?.lng, place.contentId, place.title]);
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <ScrollView className="flex-1 bg-[#fdfbf7]" contentContainerClassName="pb-12 pt-12">
        <View className="flex-row justify-end px-5 pb-2">
          <Pressable accessibilityRole="button" accessibilityLabel="닫기" className="min-h-12 justify-center px-2" onPress={onClose}>
            <Text className="text-base font-bold text-gray-800">닫기</Text>
          </Pressable>
        </View>
        <PlacePhoto place={place} large />
        <View className="gap-3 px-5 pt-5">
          <View className="flex-row items-start gap-3">
            <Text accessibilityRole="header" className="flex-1 text-2xl font-extrabold leading-8 text-gray-900">{place.title}</Text>
            {place.contentId ? <Heart place={place} saved={saved} /> : null}
          </View>
          {badge ? (
            <View className="gap-1 rounded-xl border border-[#f2d8a7] bg-[#fff6e5] px-4 py-3">
              <Text className="font-bold text-gray-900">{badge.label}</Text>
              <Text className="text-sm leading-5 text-gray-700">{`${badge.tip} 방문 전에 영업 정보와 함께 다시 확인해 주세요.`}</Text>
            </View>
          ) : null}
          {place.artist ? <Text className="font-bold text-[#8b0610]">{place.artist}</Text> : null}
          {place.addr ? <Text className="text-base leading-6 text-gray-700">{place.addr}</Text> : null}
          {place.recommendReason ? <Text className="text-base leading-6 text-gray-800">{place.recommendReason}</Text> : null}
          {place.fandomInfo && place.fandomInfo !== place.recommendReason ? (
            <Text className="text-sm leading-6 text-gray-700">{place.fandomInfo}</Text>
          ) : null}
          {at ? <KrideTileMap center={[at.lat, at.lng]} markers={markers} style={{ height: 200, borderRadius: 16 }} /> : null}
          <Pressable
            accessibilityRole="link"
            className="min-h-12 items-center justify-center rounded-xl bg-kride px-4 py-3"
            onPress={() => void Linking.openURL(mapLink(place))}
          >
            <Text className="font-bold text-white">카카오맵에서 보기</Text>
          </Pressable>
          {phone.length >= 7 ? (
            <Pressable
              accessibilityRole="link"
              className="min-h-12 items-center justify-center rounded-xl border border-gray-300 bg-white px-4 py-3"
              onPress={() => void Linking.openURL(`tel:${phone}`)}
            >
              <Text className="font-bold text-gray-800">{`전화 ${place.tel}`}</Text>
            </Pressable>
          ) : null}
          {source ? (
            <Pressable accessibilityRole="link" className="min-h-12 justify-center" onPress={() => void Linking.openURL(source)}>
              <Text className="font-semibold text-[#8b0610]">성지 정보 출처 보기</Text>
            </Pressable>
          ) : null}
          {place.imageCredit ? <Text className="text-xs text-gray-500">{`사진: ${place.imageCredit}`}</Text> : null}
        </View>
      </ScrollView>
    </Modal>
  );
};

type Props = {
  apiBase: string;
  initialArea?: string;
  initialCategory?: string;
  onNavigate: (path: string) => void;
};

/**
 * TOUR_EXPLORE (탐색 tab), the app's version of the web's TourExploreScreen:
 * category, province, district, list search, list/map switch and a place page.
 * Until 0.3.10 this tab only said "웹에서 열기". Hearts (♡) go to the same
 * account list as the web's; see travel/savedPlaces.ts.
 */
export default function TourExploreNativeScreen({ apiBase, initialArea, initialCategory, onNavigate }: Props) {
  const [category, setCategory] = useState(resolveCategory(initialCategory));
  const [area, setArea] = useState(resolveArea(initialArea));
  const [district, setDistrict] = useState<District | null>(null);
  const [districts, setDistricts] = useState<District[]>([]);
  const [sort, setSort] = useState<Sort>('A');
  const [view, setView] = useState<'list' | 'map'>('list');
  const [filter, setFilter] = useState('');
  const [state, setState] = useState<State>({ status: 'loading' });
  const [shown, setShown] = useState(PAGE_SIZE);
  const [moreBusy, setMoreBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const [selected, setSelected] = useState<Place | null>(null);
  const saved = useSavedPlaces(apiBase);
  const savedIds = useMemo(() => new Set(saved.places.map((p) => p.id)), [saved.places]);
  const isSaved = (place: Place) => !!place.contentId && savedIds.has(place.contentId);
  const note = savedNote(saved);

  const query = useMemo<Query>(() => ({ category, area, district, sort }), [category, area, district, sort]);
  const holy = isHoly(category);

  useEffect(() => {
    let active = true;
    setDistricts([]);
    readList<District>(`${apiBase}/api/v1/tour/areas?areaCode=${area}`)
      .then((rows) => {
        if (active) setDistricts(rows);
      })
      .catch(() => undefined); // The province list still works without districts.
    return () => {
      active = false;
    };
  }, [apiBase, area]);

  useEffect(() => {
    let active = true;
    setState({ status: 'loading' });
    setShown(PAGE_SIZE);
    readList<Place>(placesUrl(apiBase, query, 1))
      .then((places) => {
        if (active) setState({ status: 'ready', places, page: 1, more: !isHoly(query.category) && places.length >= PAGE_SIZE });
      })
      .catch(() => {
        if (active) setState({ status: 'error' });
      });
    return () => {
      active = false;
    };
  }, [apiBase, query, retry]);

  const loadMore = useCallback(async () => {
    if (state.status !== 'ready' || moreBusy) return;
    if (!state.more) {
      setShown((n) => n + PAGE_SIZE);
      return;
    }
    setMoreBusy(true);
    try {
      const rows = await readList<Place>(placesUrl(apiBase, query, state.page + 1));
      const known = new Set(state.places.map((p) => p.contentId));
      const fresh = rows.filter((p) => !p.contentId || !known.has(p.contentId));
      setState((current) =>
        current === state
          ? { status: 'ready', places: [...state.places, ...fresh], page: state.page + 1, more: rows.length >= PAGE_SIZE }
          : current,
      );
      setShown((n) => n + PAGE_SIZE);
    } catch {
      // Keep what is shown; the button stays so the person can try again.
    } finally {
      setMoreBusy(false);
    }
  }, [apiBase, moreBusy, query, state]);

  const areaName = TRAVEL_AREAS.find((a) => a.code === area)?.name ?? '서울';
  const categoryName = CATEGORIES.find(([id]) => id === category)?.[1] ?? '맛집';
  const matches = useMemo(() => {
    if (state.status !== 'ready') return [];
    const word = filter.trim().toLowerCase();
    if (!word) return state.places;
    return state.places.filter((p) => `${p.title} ${p.addr ?? ''} ${p.artist ?? ''}`.toLowerCase().includes(word));
  }, [state, filter]);
  const visible = useMemo(() => matches.slice(0, shown), [matches, shown]);
  const pins = useMemo(
    () =>
      visible.flatMap((place) => {
        const at = coordinates(place);
        return at ? [{ place, id: place.contentId, ...at, name: place.title }] : [];
      }),
    [visible],
  );
  const canLoadMore = state.status === 'ready' && (matches.length > shown || state.more);

  return (
    <View className="flex-1 bg-[#fdfbf7]">
      <ScrollView className="flex-1" contentContainerClassName="px-5 pb-16 pt-16" keyboardShouldPersistTaps="handled">
        <Text className="mb-4 text-2xl font-bold text-kride">KRIDE</Text>
        <Text className="text-sm font-bold text-[#8b0610]">탐색</Text>
        <Text accessibilityRole="header" className="mt-1 text-3xl font-extrabold leading-10 text-gray-900">오늘 어디로 떠날까요?</Text>

        <Rail>
          {CATEGORIES.map(([id, label]) => (
            <Chip key={id} label={label} on={category === id} onPress={() => setCategory(id)} />
          ))}
        </Rail>
        <Text className="mt-4 text-sm font-semibold text-gray-500">지역</Text>
        <Rail>
          {TRAVEL_AREAS.map((item) => (
            <Chip
              key={item.code}
              label={item.name}
              on={area === item.code}
              onPress={() => {
                setArea(item.code);
                setDistrict(null);
              }}
            />
          ))}
        </Rail>
        {districts.length > 0 ? (
          <Rail>
            <Chip label={`${areaName} 전체`} on={!district} onPress={() => setDistrict(null)} />
            {districts.map((item) => (
              <Chip key={item.code} label={item.name} on={district?.code === item.code} onPress={() => setDistrict(item)} />
            ))}
          </Rail>
        ) : null}

        <View className="mt-5 flex-row items-center rounded-full border border-gray-300 bg-white px-4">
          <TextInput
            className="min-h-12 flex-1 text-base text-gray-950"
            value={filter}
            onChangeText={(value) => {
              setFilter(value);
              setShown(PAGE_SIZE);
            }}
            placeholder="이 목록에서 이름 · 주소로 찾기"
            placeholderTextColor="#6b7280"
            autoCapitalize="none"
            accessibilityLabel="이 목록에서 찾기"
          />
          {filter ? (
            <Pressable accessibilityRole="button" className="min-h-11 justify-center" onPress={() => setFilter('')}>
              <Text className="text-sm font-semibold text-gray-600">지우기</Text>
            </Pressable>
          ) : null}
        </View>

        <View className="mb-3 mt-6 flex-row flex-wrap items-center justify-between gap-2">
          <Text accessibilityLiveRegion="polite" className="shrink text-xl font-bold text-gray-800">
            {state.status === 'loading'
              ? '장소를 불러오는 중…'
              : state.status === 'error'
                ? '장소를 불러오지 못했어요'
                : `${district ? `${areaName} ${district.name}` : areaName} ${categoryName} ${matches.length}곳${state.more && !filter ? ' 이상' : ''}`}
          </Text>
          <View className="flex-row gap-2">
            <Chip label="목록" on={view === 'list'} onPress={() => setView('list')} />
            <Chip label="지도" on={view === 'map'} onPress={() => setView('map')} />
          </View>
        </View>
        {note ? (
          <View testID="saved-note" className="mb-3 flex-row flex-wrap items-center gap-x-3">
            <Text accessibilityLiveRegion="polite" className="shrink text-sm leading-5 text-gray-700">{note.text}</Text>
            {note.action ? (
              <Pressable
                accessibilityRole="button"
                className="min-h-11 justify-center"
                onPress={() => (note.action === 'retry' ? void refreshSavedPlaces() : onNavigate(`/LOGIN_PAGE?returnTo=${encodeURIComponent('/TOUR_EXPLORE')}`))}
              >
                <Text className="text-sm font-bold text-[#8b0610]">{note.action === 'retry' ? '계정 저장 다시 시도' : '로그인하기'}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {holy ? null : (
          <View className="mb-3 flex-row gap-4">
            {([['A', '이름순'], ['C', '최신순']] as Array<[Sort, string]>).map(([value, label]) => (
              <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: sort === value }} className="min-h-11 justify-center" onPress={() => setSort(value)}>
                <Text className={sort === value ? 'font-bold text-[#8b0610]' : 'text-gray-600'}>{label}</Text>
              </Pressable>
            ))}
          </View>
        )}

        {state.status === 'loading' ? <ActivityIndicator color="#e50914" /> : null}
        {state.status === 'error' ? (
          <Pressable accessibilityRole="button" className="min-h-12 items-center justify-center rounded-xl bg-kride px-4 py-3" onPress={() => setRetry((n) => n + 1)}>
            <Text className="font-bold text-white">다시 시도</Text>
          </Pressable>
        ) : null}
        {state.status === 'ready' && matches.length === 0 ? (
          <Text className="text-base leading-6 text-gray-600">
            {filter ? '불러온 목록에는 그 이름이 없어요. 다른 말로 찾아보세요.' : '이 조건에 맞는 장소가 아직 없어요. 지역이나 종류를 바꿔 보세요.'}
          </Text>
        ) : null}

        {state.status === 'ready' && view === 'map' && matches.length > 0 ? (
          pins.length > 0 ? (
            <View className="gap-2">
              <KrideTileMap markers={pins} showRoute={false} style={{ height: 340, borderRadius: 16 }} />
              {pins.map((pin, index) => (
                <Pressable
                  key={pin.id ?? `${pin.name}-${index}`}
                  accessibilityRole="button"
                  accessibilityLabel={`${pin.name} 상세 보기`}
                  className="min-h-12 flex-row items-center gap-3 rounded-xl border border-gray-200 bg-white px-3 py-2"
                  onPress={() => setSelected(pin.place)}
                >
                  <View className="h-7 w-7 items-center justify-center rounded-full bg-kride">
                    <Text className="text-xs font-bold text-white">{String(index + 1)}</Text>
                  </View>
                  <Text className="flex-1 font-semibold text-gray-900" numberOfLines={1}>{pin.name}</Text>
                  <Text className="text-xs text-gray-600">{shortAddress(pin.place.addr)}</Text>
                </Pressable>
              ))}
            </View>
          ) : (
            <Text className="text-base leading-6 text-gray-600">지도에 표시할 위치 정보가 없어요. 목록에서 확인해 주세요.</Text>
          )
        ) : null}

        {state.status === 'ready' && view === 'list' ? (
          <View className="flex-row flex-wrap justify-between">
            {visible.map((place, index) => {
              const badge = place.verificationStatus ? BADGES[place.verificationStatus] : undefined;
              return (
                // The heart sits beside the card's button, not inside it, so screen readers can reach both.
                <View key={place.contentId ?? `${place.title}-${index}`} className="mb-3 w-[48.5%] overflow-hidden rounded-2xl border border-gray-200 bg-white">
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${place.title} 상세 보기`}
                    onPress={() => setSelected(place)}
                  >
                    <PlacePhoto place={place} />
                    <View className="gap-1 p-3">
                      <Text className="text-base font-bold leading-5 text-gray-900" numberOfLines={2}>{place.title}</Text>
                      {badge ? <Text className="self-start rounded-full bg-[#fff6e5] px-2 py-0.5 text-[11px] font-bold text-[#7a5426]">{badge.label}</Text> : null}
                      {place.addr ? <Text className="text-xs text-gray-600" numberOfLines={1}>{shortAddress(place.addr)}</Text> : null}
                      {place.recommendReason ? <Text className="text-xs leading-4 text-[#8b0610]" numberOfLines={2}>{place.recommendReason}</Text> : null}
                    </View>
                  </Pressable>
                  {place.contentId ? <Heart place={place} saved={isSaved(place)} className="absolute right-2 top-2" /> : null}
                </View>
              );
            })}
          </View>
        ) : null}

        {canLoadMore ? (
          <Pressable
            accessibilityRole="button"
            disabled={moreBusy}
            className="mt-3 min-h-12 items-center justify-center rounded-xl border border-gray-300 bg-white px-4 py-3"
            onPress={() => void loadMore()}
          >
            <Text className="font-bold text-gray-800">{moreBusy ? '불러오는 중…' : '더 보기'}</Text>
          </Pressable>
        ) : null}

        <Pressable
          accessibilityRole="button"
          className="mt-8 min-h-14 flex-row items-center justify-between gap-3 rounded-2xl border border-[#f5c2c5] bg-[#fff0f1] px-4 py-3"
          onPress={() => onNavigate('/BLOCK_PREVIEW')}
        >
          <Text className="flex-1 font-bold text-[#8b0610]">성지에서 받는 블록 기념품 미리보기</Text>
          <Text className="text-lg text-[#8b0610]">→</Text>
        </Pressable>

        {selected ? <PlaceDetail place={selected} saved={isSaved(selected)} onClose={() => setSelected(null)} /> : null}
      </ScrollView>
      {saved.places.length > 0 ? (
        <View className="border-t border-gray-200 bg-white px-5 py-3">
          <Pressable
            accessibilityRole="button"
            className="min-h-12 items-center justify-center rounded-xl bg-kride px-4 py-3"
            onPress={() => onNavigate('/ROUTE_PLANNER?from=saved')}
          >
            <Text className="font-bold text-white">{`♥ 저장한 ${saved.places.length}곳으로 코스 만들기`}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}
