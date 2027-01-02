import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import KpopTabs from '../components/KpopTabs';
import { englishName, shortName } from '../concerts/concerts';
import { coverColors } from '../concerts/covers';
import { showDetailPath } from '../concerts/HomeShows';
import { artistPlaceStatus, fetchArtistPlaces, shortAddress, sidoOf, type HolyPlace } from '../concerts/places';
import SaveButton from '../concerts/SaveButton';
import { BigButton, Chip, CoverBox, KopisSource, Note, PlaceRow, PosterName, ShowRowTicket } from '../concerts/ShowParts';
import { useShows } from '../concerts/useShows';
import { ArtistDetailBody } from '../leaves';

type Artist = { id: number; nameKo?: string; nameEn?: string; [key: string]: unknown };
type Props = { apiBase: string; artistRef: string; onNavigate: (path: string) => void };
const TABS = [['overview', '한눈에'], ['shows', '공연'], ['places', '장소'], ['products', '상품'], ['events', '소식']] as const;
type Tab = (typeof TABS)[number][0];
const PREVIEW = 4;
const PAGE = 20;

function useArtist(apiBase: string, ref: string) {
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState<{ status: 'loading' | 'ready' | 'missing' | 'error'; artist?: Artist }>({ status: 'loading' });
  useEffect(() => {
    let active = true;
    setState({ status: 'loading' });
    fetch(`${apiBase}/api/v1/kpop/artists/${encodeURIComponent(ref)}`)
      .then(async (response) => {
        if (response.status === 404) return { status: 'missing' as const };
        if (!response.ok) throw new Error(String(response.status));
        const artist = (await response.json())?.data;
        if (!Number.isSafeInteger(artist?.id)) throw new Error('contract');
        return { status: 'ready' as const, artist: artist as Artist };
      })
      .catch(() => ({ status: 'error' as const }))
      .then((next) => { if (active) setState(next); });
    return () => { active = false; };
  }, [apiBase, ref, retry]);
  return { ...state, retry: () => setRetry((value) => value + 1) };
}

/** 아티스트 화면 (웹 components/concerts/ArtistProfile.tsx 와 같다): 공연 · 장소 · 상품 · 소식을 탭으로 나란히 둔다. */
export default function ArtistNativeScreen({ apiBase, artistRef, onNavigate }: Props) {
  const { status, artist, retry } = useArtist(apiBase, artistRef);
  return (
    <ScrollView className="flex-1 bg-[#f3f4f6]" contentContainerClassName="px-5 pb-32 pt-16">
      <KpopTabs selected="artists" selectedOpensList onNavigate={onNavigate} />
      {status === 'loading' ? <ActivityIndicator className="mt-8" color="#e50914" accessibilityLabel="아티스트를 불러오는 중" /> : null}
      {status === 'error' ? <Note action={<BigButton label="다시 시도" onPress={retry} />}>아티스트를 불러오지 못했어요. 잠시 뒤에 다시 눌러 주세요.</Note> : null}
      {status === 'missing' ? <Note action={<BigButton label="아티스트 목록 보기" onPress={() => onNavigate('/KPOP_EXPLORE')} />}>아티스트를 찾을 수 없어요.</Note> : null}
      {artist ? <Profile apiBase={apiBase} artist={artist} onNavigate={onNavigate} /> : null}
    </ScrollView>
  );
}

function Profile({ apiBase, artist, onNavigate }: { apiBase: string; artist: Artist; onNavigate: (path: string) => void }) {
  const [tab, setTab] = useState<Tab>('overview');
  const [area, setArea] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [retry, setRetry] = useState(0);
  const [places, setPlaces] = useState<{ status: 'loading' | 'ready' | 'error'; rows: HolyPlace[] }>({ status: 'loading', rows: [] });
  const fullName = String(artist.nameKo || artist.nameEn || '아티스트');
  const name = shortName(fullName);
  const shows = useShows(apiBase, { artistId: artist.id });
  useEffect(() => {
    let active = true;
    setPlaces({ status: 'loading', rows: [] });
    fetchArtistPlaces(apiBase, artist.id)
      .then((rows) => { if (active) setPlaces({ status: 'ready', rows }); })
      .catch(() => { if (active) setPlaces({ status: 'error', rows: [] }); });
    return () => { active = false; };
  }, [apiBase, artist.id, retry]);

  const areas = useMemo(() => {
    const count = new Map<string, number>();
    for (const place of places.rows) { const sido = sidoOf(place.addr); if (sido) count.set(sido, (count.get(sido) ?? 0) + 1); }
    return [...count].sort((a, b) => b[1] - a[1]);
  }, [places.rows]);
  const inArea = places.rows.filter((place) => !area || sidoOf(place.addr) === area);
  const counts: Partial<Record<Tab, number>> = { shows: shows.status === 'ready' ? shows.shows.length : undefined, places: places.status === 'ready' ? places.rows.length : undefined };

  const showList = (limitTo?: number) =>
    shows.status === 'loading' ? <ActivityIndicator color="#e50914" accessibilityLabel="공연을 불러오는 중" />
      : shows.status !== 'ready' ? <Note action={<BigButton label="공연 다시 불러오기" onPress={shows.retry} />}>공연을 불러오지 못했어요.</Note>
        : shows.shows.length === 0 ? <Note>확인된 한국 공연이 아직 없어요. 확인되면 여기에 먼저 보여 드릴게요.</Note>
          : shows.shows.slice(0, limitTo).map((show) => <ShowRowTicket key={show.id} show={show} onOpen={() => onNavigate(showDetailPath(show.id))} />);
  const placeRows = (rows: HolyPlace[]) =>
    places.status === 'loading' ? <ActivityIndicator color="#e50914" accessibilityLabel="장소를 불러오는 중" />
      : places.status === 'error' ? <Note action={<BigButton label="장소 다시 불러오기" onPress={() => setRetry((value) => value + 1)} />}>장소를 불러오지 못했어요.</Note>
        : places.rows.length === 0 ? <Note>{`${name}와 이어진 장소를 아직 찾지 못했어요.`}</Note>
          : rows.map((place, index) => <PlaceRow key={place.contentId ?? index} title={place.title} note={shortAddress(place.addr)} status={artistPlaceStatus(place)} />);
  const heading = (text: string, count?: number) => (
    <Text accessibilityRole="header" className="mb-2 mt-6 text-lg font-extrabold text-gray-900">{text}{count !== undefined ? <Text className="text-kride">{` ${count}곳`}</Text> : null}</Text>
  );

  return (
    <View>
      <CoverBox artist={name} className="min-h-[200px] justify-end rounded-2xl p-[18px]">
        <PosterName show={{ name, nameEn: englishName(fullName) }} artist={name} header max={104} />
        <View className="mt-3 flex-row items-center justify-between gap-3">
          <Text className="flex-1 text-[15px] font-bold" style={{ color: coverColors(name).on }}>{fullName}</Text>
          <SaveButton apiBase={apiBase} kind="artists" id={artist.id} onLogin={() => onNavigate(`/LOGIN_PAGE?returnTo=${encodeURIComponent(`/KPOP_ARTIST_DETAIL?artistId=${artist.id}`)}`)} />
        </View>
      </CoverBox>
      <View accessibilityRole="tablist" className="mt-3 flex-row justify-between border-b border-gray-300">
        {TABS.map(([key, label]) => (
          <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected: tab === key }} className={`min-h-12 justify-center px-1 ${tab === key ? '-mb-px border-b-2 border-gray-900' : ''}`} onPress={() => setTab(key)}>
            <Text className={`text-[15px] ${tab === key ? 'font-bold text-gray-900' : 'font-semibold text-gray-500'}`}>{counts[key] === undefined ? label : `${label} ${counts[key]}`}</Text>
          </Pressable>
        ))}
      </View>
      {tab === 'overview' ? (
        <>
          {heading('다음 한국 공연')}
          {showList(1)}
          {heading(`${name} 장소`, counts.places)}
          {placeRows(places.rows.slice(0, PREVIEW))}
          {places.rows.length > PREVIEW ? <View className="mt-3"><BigButton line label="장소 모두 보기" onPress={() => setTab('places')} /></View> : null}
        </>
      ) : null}
      {tab === 'shows' ? <>{heading('한국 공연')}{showList()}</> : null}
      {tab === 'places' ? (
        <>
          {heading(`${name} 장소`, places.status === 'ready' ? inArea.length : undefined)}
          {areas.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} className="-mx-5 mb-1" contentContainerClassName="gap-2 px-5">
              <Chip label="전체" on={!area} onPress={() => { setArea(''); setLimit(PAGE); }} />
              {areas.map(([sido, count]) => <Chip key={sido} label={`${sido} ${count}`} on={area === sido} onPress={() => { setArea(sido); setLimit(PAGE); }} />)}
            </ScrollView>
          ) : null}
          {placeRows(inArea.slice(0, limit))}
          {inArea.length > limit ? <View className="mt-3"><BigButton line label={`더 보기 · ${inArea.length - limit}곳 남음`} onPress={() => setLimit(limit + PAGE)} /></View> : null}
          <Text className="mt-4 text-[13px] leading-5 text-gray-600">확인된 장소는 기사나 공식 자료로 확인한 곳이에요. 비공식은 팬 자료로만, 확인 필요는 아직 확인하고 있는 곳이에요.</Text>
        </>
      ) : null}
      {tab === 'products' ? <Note action={<BigButton label={`${name} 상품 보기`} onPress={() => onNavigate(`/KPOP_PRODUCTS?artistId=${artist.id}`)} />}>공개된 상품 정보만 모았어요. 아티스트의 실제 사용이나 협찬을 뜻하지는 않아요.</Note> : null}
      {tab === 'events' ? <View className="mt-4 rounded-2xl border border-gray-200 bg-white"><ArtistDetailBody data={artist} meta={{}} onAction={(_meta, data) => { if (data?.id) onNavigate(showDetailPath(Number(data.id))); }} /></View> : null}
      {tab === 'overview' || tab === 'shows' || tab === 'events' ? <KopisSource shows={tab === 'overview' ? shows.shows.slice(0, 1) : shows.shows} /> : null}
    </View>
  );
}
