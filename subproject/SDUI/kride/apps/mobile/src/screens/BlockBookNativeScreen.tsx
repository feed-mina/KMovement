import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import BlockAlertPanel from '../components/BlockAlertPanel';
import BlockThumb from '../components/BlockThumb';
import BlockViewerNative from '../components/BlockViewerNative';
import { Actions, TripButton } from '../components/TripParts';
import { collectBlock, setProgress, slotInfo, useBlockBookStore, visitedPlaceKeys, type CollectedBlock } from '../blocks/blockBook';
import { BLOCK_SETS, blockShape, findBlockPlace, findBlockSet, placeRegion, type BlockPlace, type BlockSet } from '../blocks/blockCatalog';
import { COLLECT_RADIUS_M, distanceMeters, formatDistance, readBlockLocation, type BlockLocation } from '../blocks/blockLocation';
import { useBlockBook } from '../blocks/useBlockBook';
import { useTrips } from '../travel/useTrips';

const day = (at: number) => {
  const date = new Date(at);
  return `${date.getFullYear()}년 ${date.getMonth() + 1}월 ${date.getDate()}일`;
};
const FALLBACK = "방문 체크한 성지의 블록은 받을 수 있지만 '위치 확인 안 됨'으로 남아요.";

/** 아직 못 받은 곳 가운데 가장 가까운 성지. 모든 묶음에서 고른다. */
const nearestLeft = (at: { lat: number; lng: number }, collected: CollectedBlock[]) =>
  BLOCK_SETS.flatMap((set) => set.places)
    .filter((place) => !collected.some((block) => block.placeKey === place.placeKey))
    .map((place) => ({ place, meters: distanceMeters(at, place) }))
    .sort((a, b) => a.meters - b.meters)[0] as { place: BlockPlace; meters: number } | undefined;

const nameOf = (place: BlockPlace) => {
  const artist = findBlockSet(place.placeKey)?.artist;
  return artist ? `${place.title}(${artist})` : place.title;
};

const locationNote = (location: BlockLocation, collected: CollectedBlock[]) => {
  switch (location.status) {
    case 'idle':
      return `성지 ${COLLECT_RADIUS_M}m 안에 있으면 블록을 받을 수 있어요. 위치는 이 휴대폰에서 거리 계산에만 써요.`;
    case 'asking':
      return '위치를 확인하는 중…';
    case 'denied':
      return `위치를 쓸 수 없어요(허락되지 않음). ${FALLBACK}`;
    case 'unavailable':
      return `위치를 알아내지 못했어요. ${FALLBACK}`;
    case 'imprecise':
      return `위치가 정확하지 않아요(오차 ${Number.isFinite(location.accuracy) ? `약 ${location.accuracy}m` : '모름'}). ${FALLBACK}`;
    case 'ok': {
      const left = nearestLeft(location, collected);
      if (!left) return '위치를 확인했어요. 도감의 블록을 모두 받았어요.';
      return left.meters <= COLLECT_RADIUS_M
        ? `${nameOf(left.place)}에 도착했어요. 블록을 받아 보세요.`
        : `위치를 확인했어요. 가장 가까운 성지는 ${nameOf(left.place)} · ${formatDistance(left.meters)}`;
    }
  }
};

function Slot({ place, set, collected, visited, location, onPress }: {
  place: BlockPlace;
  set: BlockSet;
  collected: CollectedBlock[];
  visited: Set<string>;
  location: BlockLocation;
  onPress: () => void;
}) {
  const slot = slotInfo(place, collected, visited, location);
  const got = collected.find((block) => block.placeKey === place.placeKey);
  const locked = slot.state === 'locked';
  const line = got
    ? `${day(got.collectedAt)}에 받음`
    : slot.state === 'available'
      ? slot.proof === 'location' ? '여기 있어요 · 블록 받기' : '방문 체크 · 블록 받기'
      : slot.state === 'locked' && slot.distanceM !== undefined ? `${formatDistance(slot.distanceM)} 떨어져 있어요` : '아직 못 받았어요';
  const unsure = got ? got.proof === 'visit' : slot.state === 'available' && slot.proof === 'visit';
  return (
    <Pressable
      testID={`block-slot-${place.placeKey}`}
      accessibilityRole={locked ? undefined : 'button'}
      accessibilityLabel={`${place.title}, ${line}${place.unofficial ? ', 비공식' : ''}`}
      disabled={locked}
      onPress={onPress}
      className={`mb-3 w-[48.5%] gap-1 rounded-2xl border px-3 py-3 ${slot.state === 'available' ? 'border-kride bg-[#fff0f1]' : 'border-gray-200 bg-white'}`}
    >
      <BlockThumb blockId={place.blockId} dim={locked} />
      <Text className="text-base font-bold text-gray-900">{place.title}</Text>
      {set.artist ? <Text className="text-xs text-gray-600">{`${placeRegion(place.addr)}${place.shop ? ' · 가게' : ''}`}</Text> : null}
      {place.note ? <Text className="text-xs text-gray-600">{place.note}</Text> : null}
      {place.unofficial ? <Text className="self-start overflow-hidden rounded-full bg-gray-100 px-2 py-0.5 text-xs font-semibold text-gray-700">비공식</Text> : null}
      <Text className={`text-xs ${slot.state === 'available' ? 'font-bold text-[#8b0610]' : 'text-gray-600'}`}>{line}</Text>
      {unsure ? <Text className="text-xs text-gray-600">위치 확인 안 됨</Text> : null}
    </Pressable>
  );
}

function BlockDetail({ block, isNew, onClose }: { block: CollectedBlock; isNew: boolean; onClose: () => void }) {
  const place = findBlockPlace(block.placeKey);
  const shape = blockShape(block.blockId);
  if (!place || !shape) return null;
  const facts: Array<[string, string]> = [
    ['블록', shape.name],
    ['받은 날', day(block.collectedAt)],
    ['장소', place.addr],
    ['확인', block.proof === 'location' ? `위치 확인됨 (성지 ${COLLECT_RADIUS_M}m 안)` : '위치 확인 안 됨 (방문 체크로 받음)'],
  ];
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <ScrollView testID="block-detail" className="flex-1 bg-[#fdfbf7]" contentContainerClassName="px-5 pb-16 pt-16">
        {isNew ? <Text accessibilityLiveRegion="polite" className="text-base font-bold text-[#8b0610]">{`${shape.name} 블록을 받았어요!`}</Text> : null}
        <Text accessibilityRole="header" className="mb-4 mt-1 text-2xl font-extrabold text-gray-900">{place.title}</Text>
        <BlockViewerNative model={shape} />
        <View className="mt-4 rounded-2xl border border-gray-200 bg-white px-4 py-2">
          {facts.map(([label, value]) => (
            <View key={label} className="flex-row justify-between gap-4 border-b border-gray-100 py-2">
              <Text className="text-sm text-gray-500">{label}</Text>
              <Text className="flex-1 text-right text-sm font-semibold text-gray-900">{value}</Text>
            </View>
          ))}
        </View>
        <Actions>
          <TripButton label="닫기" primary onPress={onClose} />
        </Actions>
      </ScrollView>
    </Modal>
  );
}

type Props = {
  apiBase: string;
  /** 도착 알림을 누르고 들어왔을 때만 있다. 값이 바뀔 때마다 위치를 바로 확인한다. */
  near?: string;
  onNavigate: (path: string) => void;
};

/** 내 성지 도감 (BLOCK_BOOK), 웹 BlockBookScreen 의 앱용 화면. 성지 반경 안에서 블록을 받고 모아 본다. */
export default function BlockBookNativeScreen({ apiBase, near, onNavigate }: Props) {
  const { ready, unreadable, blocks, saveNote, refresh } = useBlockBook(apiBase);
  const { trips } = useTrips(apiBase);
  const visited = useMemo(() => visitedPlaceKeys(trips), [trips]);
  const [setId, setSetId] = useState(BLOCK_SETS[0].id);
  const [location, setLocation] = useState<BlockLocation>({ status: 'idle' });
  const [open, setOpen] = useState<{ placeKey: string; isNew: boolean } | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const checkLocation = useCallback(async () => {
    setLocation({ status: 'asking' });
    const next = await readBlockLocation();
    if (!alive.current) return;
    setLocation(next);
    // 다른 아티스트의 성지에 와 있으면 그 묶음을 열어 준다. 안 그러면 받을 칸이 안 보인다.
    const left = next.status === 'ok' ? nearestLeft(next, useBlockBookStore.getState().blocks) : undefined;
    const here = left && left.meters <= COLLECT_RADIUS_M ? findBlockSet(left.place.placeKey) : undefined;
    if (here) setSetId(here.id);
  }, []);

  useEffect(() => {
    if (ready && near) void checkLocation();
  }, [ready, near, checkLocation]);

  const press = (place: BlockPlace) => {
    if (blocks.some((block) => block.placeKey === place.placeKey)) {
      setOpen({ placeKey: place.placeKey, isNew: false });
      return;
    }
    // 받지 못했으면 확인한 위치가 오래된 것이다. 다시 확인하게 한다.
    if (collectBlock(place.placeKey, location, visited)) setOpen({ placeKey: place.placeKey, isNew: true });
    else setLocation({ status: 'idle' });
  };

  const shown = BLOCK_SETS.find((set) => set.id === setId) ?? BLOCK_SETS[0];
  const progress = setProgress(shown, blocks);
  const openBlock = open ? blocks.find((block) => block.placeKey === open.placeKey) : undefined;
  const asking = location.status === 'asking';
  // 지금 서 있는 성지. 칸을 찾아 내려가지 않아도 바로 받게 위치 칸에 단추를 둔다.
  const left = location.status === 'ok' ? nearestLeft(location, blocks)?.place : undefined;
  const here = left && slotInfo(left, blocks, visited, location).state === 'available' ? left : undefined;

  return (
    <ScrollView className="flex-1 bg-[#fdfbf7]" contentContainerClassName="px-5 pb-32 pt-16">
      <Text className="mb-4 text-2xl font-bold text-kride">KRIDE</Text>
      <Text className="text-sm font-bold text-[#8b0610]">마이 · 블록 기념품</Text>
      <Text accessibilityRole="header" className="mt-1 text-3xl font-extrabold leading-10 text-gray-900">내 성지 도감</Text>
      {!ready ? (
        <View className="mt-6 items-start gap-3">
          <Text accessibilityLiveRegion="polite" className="text-base text-gray-700">
            {unreadable ? '이 휴대폰에 저장된 도감을 읽지 못했어요.' : '도감을 여는 중…'}
          </Text>
          {unreadable ? <TripButton label="다시 시도" primary onPress={() => void refresh()} /> : null}
        </View>
      ) : (
        <>
          <Text className="mt-1 text-sm leading-6 text-gray-600">{`성지에 가서 위치를 확인하면 블록을 받을 수 있어요. ${saveNote}`}</Text>

          <View className="mt-4 gap-3 rounded-2xl border border-[#f5c2c5] bg-[#fff0f1] px-4 py-4">
            <Text testID="block-where" accessibilityLiveRegion="polite" className="text-sm leading-6 text-gray-900">{locationNote(location, blocks)}</Text>
            {here ? <TripButton label={`${here.title} 블록 받기`} primary onPress={() => press(here)} /> : null}
            <TripButton
              label={asking ? '확인하는 중…' : location.status === 'idle' ? '내 위치 확인' : '위치 다시 확인'}
              primary={!here}
              onPress={() => (asking ? undefined : void checkLocation())}
            />
          </View>

          <BlockAlertPanel collected={blocks.map((block) => block.placeKey)} />

          <View accessibilityLabel="아티스트 고르기" className="mt-6 flex-row flex-wrap gap-2">
            {BLOCK_SETS.map((set) => {
              const { got, total } = setProgress(set, blocks);
              const here = set.places.filter((place) => slotInfo(place, blocks, visited, location).state === 'available').length;
              const selected = set.id === shown.id;
              return (
                <Pressable
                  key={set.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  className={`min-h-11 justify-center rounded-full border px-4 ${selected ? 'border-gray-900 bg-gray-900' : 'border-gray-300 bg-white'}`}
                  onPress={() => setSetId(set.id)}
                >
                  <Text className={`text-sm font-semibold ${selected ? 'text-white' : 'text-gray-800'}`}>
                    {`${set.artist ?? '기본'} ${got}/${total}${here ? ` · 받기 ${here}` : ''}`}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View className="mt-5 flex-row items-end justify-between gap-3">
            <View className="flex-1">
              <Text accessibilityRole="header" className="text-xl font-extrabold text-gray-900">{shown.title}</Text>
              <Text className="text-sm leading-5 text-gray-600">{shown.subtitle}</Text>
            </View>
            <Text className="text-sm font-bold text-gray-900">{`${progress.total}곳 중 ${progress.got}곳`}</Text>
          </View>
          <View className="mb-4 mt-2 h-2 w-full overflow-hidden rounded-full bg-gray-200">
            <View className="h-full rounded-full bg-kride" style={{ width: `${progress.percent}%` }} />
          </View>

          <View className="flex-row flex-wrap justify-between">
            {shown.places.map((place) => (
              <Slot key={place.placeKey} place={place} set={shown} collected={blocks} visited={visited} location={location} onPress={() => press(place)} />
            ))}
          </View>

          <Actions>
            <TripButton label="탐색에서 성지 찾기" primary onPress={() => onNavigate('/TOUR_EXPLORE')} />
            <TripButton label="내 여행 보기" onPress={() => onNavigate('/TRIP_LOG')} />
          </Actions>
          <Text className="mt-4 text-xs leading-5 text-gray-600">
            {`블록은 장소 종류를 본뜬 모양이에요. 받은 블록은 지워지지 않아요. 가게에서는 물건을 사지 않아도 ${COLLECT_RADIUS_M}m 안이면 받을 수 있어요.`}
          </Text>
        </>
      )}
      {open && openBlock ? <BlockDetail block={openBlock} isNew={open.isNew} onClose={() => setOpen(null)} /> : null}
    </ScrollView>
  );
}
