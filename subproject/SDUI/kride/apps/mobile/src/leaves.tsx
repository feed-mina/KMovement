import React, { useState } from 'react';
import { Image, Linking, Pressable, Text, View } from 'react-native';
import { authFetch, type SduiLeafProps } from '@kride/core';
import ArtistPhoto from './components/ArtistPhoto';
import { useToned } from './tone';
import { detailLines, sourceKind, SOURCE_LABEL } from './concerts/concerts';

/**
 * Mobile display leaves (P4, 1st pass) — direct RN ports of the web atoms.
 * Display-only; stateful/interactive leaves (SELECTION_CARD, sliders, COLLAPSE_*,
 * ITINERARY_PANEL) are deferred to a later pass that needs the shared onboarding
 * store and a gesture/slider library.
 */

export const CardImageLeaf: React.FC<SduiLeafProps> = ({ meta, data }) => {
  const src = data?.imageUrl || meta?.imageUrl;
  const circle = String(meta?.cssClass || meta?.css_class || '').includes('circle');
  return (
    <View className={`aspect-square w-full overflow-hidden ${circle ? 'rounded-full' : 'rounded-lg'}`}>
      {src ? <Image source={{ uri: src }} className="h-full w-full" resizeMode="cover" /> : null}
    </View>
  );
};

/**
 * Web-app images the app ships itself. INTRO1's hero is an SVG on the web
 * (ImageField maps `/images/kride_hero.png` to `/img/kride/intro1_hero.svg`);
 * React Native can't draw SVG without a native module, so the same picture is
 * bundled as a PNG, already cut to the web slot's 16:10 frame.
 */
const BUNDLED_IMAGES: Record<string, number> = {
  '/images/kride_hero.png': require('../assets/kride/intro1_hero.png'),
  '/img/kride/intro1_hero.svg': require('../assets/kride/intro1_hero.png'),
};

/**
 * Generic IMAGE leaf. Absolute URLs render from the network; the few web-app
 * paths in BUNDLED_IMAGES render from the app. Any other relative path is a web
 * public asset that does not exist on the device or the API host, so it is skipped.
 */
export const RemoteImageLeaf: React.FC<SduiLeafProps> = ({ meta, data }) => {
  const raw = (typeof data === 'string' && data) || data?.src || meta?.labelText || meta?.label_text || '';
  const src = String(raw);
  const bundled = BUNDLED_IMAGES[src];
  if (bundled) {
    // Web KRIDE.css .kride-intro1-hero-slot: 16:10, 18px corners, dark fill.
    return (
      <View
        testID="intro1-hero"
        className="mb-6 mt-2 w-full overflow-hidden bg-[#161616]"
        style={{ aspectRatio: 16 / 10, borderRadius: 18 }}
      >
        <Image source={bundled} className="h-full w-full" resizeMode="cover" accessibilityIgnoresInvertColors />
      </View>
    );
  }
  if (!/^https?:\/\//.test(src)) return null;
  return <Image source={{ uri: src }} className="h-48 w-full rounded-xl" resizeMode="cover" />;
};

export const CardLabelLeaf: React.FC<SduiLeafProps> = ({ meta, data }) => {
  const text = data?.name || meta?.labelText || meta?.label_text || '';
  const cls = useToned('mt-1 w-full text-center text-sm text-white');
  return <Text className={cls} numberOfLines={1}>{String(text)}</Text>;
};

export const DurationLabelLeaf: React.FC<SduiLeafProps> = ({ meta, data }) => {
  const text = data?.label || meta?.labelText || meta?.label_text || '';
  const cls = useToned('text-base font-semibold text-white');
  return <Text className={cls}>{String(text)}</Text>;
};

const PURPOSE_EMOJI: Record<string, string> = {
  food: '🍜', kculture: '🎤', nature: '🌿', history: '🏛️', shopping: '🛍️', rest: '🛁',
};

export const PurposeIconLeaf: React.FC<SduiLeafProps> = ({ meta, data }) => {
  const key = data?.purposeKey || meta?.cssClass || meta?.css_class || '';
  const emoji = PURPOSE_EMOJI[key] || '📍';
  return <Text className="text-2xl">{emoji}</Text>;
};

export const RouteNodeLeaf: React.FC<SduiLeafProps> = ({ meta, data }) => {
  const index = Number(meta?.index ?? data?.index ?? 0);
  const name = data?.name || data?.placeName || data?.place_name || '';
  const desc = data?.description || data?.address || '';
  return (
    <View className="flex-row items-start gap-3 py-2">
      <View className="h-6 w-6 items-center justify-center rounded-full bg-kride">
        <Text className="text-xs font-bold text-white">{index + 1}</Text>
      </View>
      <View className="flex-1">
        <Text className="text-sm font-medium text-white" numberOfLines={1}>{String(name)}</Text>
        {desc ? <Text className="text-xs text-gray-400" numberOfLines={1}>{String(desc)}</Text> : null}
      </View>
    </View>
  );
};

export const RangeLabelLeaf: React.FC<SduiLeafProps> = ({ meta, data }) => {
  const value = Number(data?.value ?? meta?.value ?? 0);
  const cls = useToned('text-sm font-medium text-white');
  return <Text className={cls}>{`₩${value.toLocaleString('ko-KR')}`}</Text>;
};

export const CheckIndicatorLeaf: React.FC<SduiLeafProps> = ({ meta, data }) => {
  const selected = data?.selected ?? meta?.selected ?? false;
  if (!selected) return null;
  return (
    <View className="absolute inset-0 items-center justify-center rounded-lg border-4 border-kride">
      <View className="rounded-full bg-kride p-1">
        <Text className="text-xs font-bold text-white">✓</Text>
      </View>
    </View>
  );
};

const kpopName = (data?: Record<string, any>) =>
  data?.nameKo || data?.name_ko || data?.nameEn || data?.name || 'K-POP';

const requestKpop = async (apiBase: string, path: string, method = 'POST') => {
  const response = await authFetch(`${apiBase}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
  });
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
};

const actionError = (error: unknown) =>
  error instanceof Error && error.message === '401'
    ? '로그인 후 이용해 주세요.'
    : '요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.';

/**
 * The same card draws both the list and the detail screen (V82 metadata reuses
 * ARTIST_CARD / EVENT_CARD). Same rule as the web's KpopCards: a `_detail`
 * component is the detail itself, so it must not offer "상세 보기" again.
 */
const isDetailCard = (meta?: Record<string, any>) =>
  String(meta?.componentId || meta?.component_id || '').includes('_detail');

const httpsUrl = (value: unknown) => (typeof value === 'string' && /^https:\/\/\S+$/.test(value) ? value : '');

const artistChannels = (data?: Record<string, any>) =>
  [
    { label: '공식 사이트', url: httpsUrl(data?.officialUrl || data?.official_url) },
    { label: 'Instagram', url: httpsUrl(data?.instagramUrl || data?.instagram_url) },
    { label: 'YouTube', url: httpsUrl(data?.youtubeUrl || data?.youtube_url) },
    { label: 'X', url: httpsUrl(data?.xUrl || data?.x_url) },
  ].filter((channel) => channel.url);

/** Calendar day in Korea, the same day the server uses to call an event past. */
const koreaToday = () => new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);

const EVENTS_SHOWN = 5;

/** Channels and events the artist detail API already returns; the web's detail page shows them too. */
export const ArtistDetailBody: React.FC<Pick<SduiLeafProps, 'data' | 'meta' | 'onAction'>> = ({ data, meta, onAction }) => {
  const [showAll, setShowAll] = useState(false);
  const name = String(kpopName(data));
  const channels = artistChannels(data);
  const events: Record<string, any>[] = Array.isArray(data?.events) ? data.events : [];
  const today = koreaToday();
  const shown = showAll ? events : events.slice(0, EVENTS_SHOWN);

  return (
    <View className="gap-3 border-t border-neutral-200 p-4">
      <Text accessibilityRole="header" className="text-base font-bold text-neutral-950">공식 채널</Text>
      {channels.length > 0 ? (
        <View className="flex-row flex-wrap gap-2">
          {channels.map((channel) => (
            <Pressable
              key={channel.label}
              accessibilityRole="link"
              accessibilityLabel={`${name} ${channel.label} 열기`}
              className="min-h-12 justify-center rounded-full border border-neutral-300 px-4 py-2"
              onPress={() => void Linking.openURL(channel.url)}
            >
              <Text className="font-semibold text-neutral-800">{channel.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : (
        <Text className="text-sm text-neutral-600">등록된 공식 채널이 아직 없습니다.</Text>
      )}

      <Text accessibilityRole="header" className="mt-2 text-base font-bold text-neutral-950">{`${name} 일정`}</Text>
      {events.length === 0 ? (
        <Text className="text-sm text-neutral-600">아직 확인된 일정이 없어요.</Text>
      ) : null}
      {shown.map((event) => {
        const title = String(event.titleKo || event.titleEn || '일정');
        const date = typeof event.date === 'string' ? event.date : '';
        const past = Boolean(date) && date < today;
        return (
          <Pressable
            key={String(event.id)}
            accessibilityRole="button"
            accessibilityLabel={`${title} 일정 보기`}
            className="min-h-12 justify-center rounded-xl border border-neutral-200 px-4 py-3"
            onPress={() => onAction?.({ ...meta, actionType: 'ROUTE', actionUrl: `/kpop/event?eventId=${event.id}` }, event)}
          >
            <Text className="font-semibold text-neutral-950">{title}</Text>
            <Text className="mt-1 text-xs text-neutral-600">
              {[past ? '지난 일정' : '', date, event.region, event.venue].filter(Boolean).join(' · ')}
            </Text>
          </Pressable>
        );
      })}
      {!showAll && events.length > EVENTS_SHOWN ? (
        <Pressable accessibilityRole="button" className="min-h-12 items-center justify-center" onPress={() => setShowAll(true)}>
          <Text className="font-semibold text-kride">{`일정 ${events.length - EVENTS_SHOWN}개 더 보기`}</Text>
        </Pressable>
      ) : null}
    </View>
  );
};

export const ArtistCardLeaf: React.FC<SduiLeafProps> = ({ data, meta, onAction, apiBase = '' }) => {
  const name = kpopName(data);
  const isDetail = isDetailCard(meta);
  const imageUrl = data?.imageUrl || data?.image_url;
  const [followed, setFollowed] = useState(Boolean(data?.followed));
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  const follow = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await requestKpop(apiBase, `/api/v1/kpop/artists/${data?.id}/follow`, followed ? 'DELETE' : 'POST');
      setFollowed((current) => !current);
      setStatus(followed ? '팔로우를 취소했습니다.' : '팔로우했습니다.');
    } catch (error) {
      setStatus(actionError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View className="mb-3 overflow-hidden rounded-xl border border-neutral-200 bg-white">
      <View className="w-full items-center bg-[#fff0f1] py-5">
        <View className={isDetail ? 'w-36' : 'w-24'}>
          <ArtistPhoto
            value={imageUrl}
            name={String(name)}
            apiBase={apiBase}
            label={`${name} 아티스트 이미지`}
            emptyLabel={`${name} 아티스트 이미지 없음`}
          />
        </View>
      </View>
      <View className="gap-2 p-4">
        <Text className="text-xs font-semibold uppercase text-kride">아티스트</Text>
        <Text accessibilityRole="header" className="text-lg font-bold text-neutral-950">{String(name)}</Text>
        <Text className="text-sm text-neutral-600" numberOfLines={isDetail ? undefined : 2}>
          {String(data?.profile || '이벤트, 팬 동선, 근거가 확인된 상품 후보 소식을 확인해 보세요.')}
        </Text>
        <View className="mt-2 flex-row gap-2">
          {isDetail ? null : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${name} 상세 보기`}
              accessibilityHint="아티스트 상세 화면으로 이동합니다."
              className="min-h-12 justify-center rounded-full border border-kride px-4 py-2"
              onPress={() => onAction?.({ ...meta, actionType: 'ROUTE', actionUrl: `/kpop/artists?artistId=${data?.id}` }, data)}
            >
              <Text className="font-semibold text-kride">상세 보기</Text>
            </Pressable>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${name} ${followed ? '팔로우 취소' : '팔로우'}`}
            accessibilityState={{ disabled: busy, selected: followed }}
            className="min-h-12 justify-center rounded-full bg-kride px-4 py-2"
            disabled={busy}
            onPress={follow}
          >
            <Text className="font-semibold text-white">{busy ? '처리 중…' : followed ? '팔로잉' : '팔로우'}</Text>
          </Pressable>
        </View>
        {status ? <Text accessibilityLiveRegion="polite" className="text-xs text-neutral-700">{status}</Text> : null}
      </View>
      {isDetail && data?.id ? <ArtistDetailBody data={data} meta={meta} onAction={onAction} /> : null}
    </View>
  );
};

export const EventCardLeaf: React.FC<SduiLeafProps> = ({ data, meta, onAction, apiBase = '' }) => {
  const title = data?.titleKo || data?.title_ko || data?.titleEn || data?.title || 'K-POP event';
  const isDetail = isDetailCard(meta);
  const sourceUrl = httpsUrl(data?.officialUrl || data?.official_url);
  const [bookmarked, setBookmarked] = useState(Boolean(data?.bookmarked));
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  const bookmark = async () => {
    if (busy) return;
    setBusy(true);
    try {
      // 팔로우와 동일한 토글: 저장된 상태에서 다시 누르면 DELETE로 해제한다.
      await requestKpop(apiBase, `/api/v1/kpop/events/${data?.id}/bookmark`, bookmarked ? 'DELETE' : 'POST');
      setBookmarked((current) => !current);
      setStatus(bookmarked ? '이벤트 저장을 취소했습니다.' : '이벤트를 저장했습니다.');
    } catch (error) {
      setStatus(actionError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View className="mb-3 rounded-xl border border-neutral-200 bg-white p-4">
      <Text className="text-xs font-semibold uppercase text-kride">
        {String(data?.artistNameKo || data?.artistName || 'Event')}
      </Text>
      <Text accessibilityRole="header" className="mt-1 text-lg font-bold text-neutral-950">{String(title)}</Text>
      <Text className="mt-2 text-sm text-neutral-600" numberOfLines={isDetail ? undefined : 2}>
        {[data?.region, data?.venue, data?.date].filter(Boolean).join(' - ')}
      </Text>
      {isDetail && data?.ended === true ? (
        <Text className="mt-2 text-sm font-semibold text-neutral-700">종료된 일정 · 행사 날짜 지남</Text>
      ) : null}
      {isDetail && data?.description ? (
        <View className="mt-2 gap-1">
          {detailLines(String(data.description)).map((line) => <Text key={line} className="text-sm leading-5 text-neutral-700">{line}</Text>)}
        </View>
      ) : null}
      {isDetail && sourceUrl ? (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`${title} 일정 출처 열기`}
          className="mt-2 min-h-12 justify-center"
          onPress={() => void Linking.openURL(sourceUrl)}
        >
          <Text className="font-semibold text-kride">{`${SOURCE_LABEL.ko[sourceKind(sourceUrl, data?.description) ?? 'reference']} 열기`}</Text>
        </Pressable>
      ) : null}
      <Text className="mt-2 text-xs text-neutral-500" numberOfLines={2}>
        공식 또는 운영 검수를 거친 링크인지 확인한 뒤 이용해 주세요.
      </Text>
      <View className="mt-3 flex-row gap-2">
        {isDetail ? null : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${title} 상세 보기`}
            accessibilityHint="이벤트 상세 화면으로 이동합니다."
            className="min-h-12 justify-center rounded-full border border-kride px-4 py-2"
            onPress={() => onAction?.({ ...meta, actionType: 'ROUTE', actionUrl: `/kpop/event?eventId=${data?.id}` }, data)}
          >
            <Text className="font-semibold text-kride">상세 보기</Text>
          </Pressable>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${title} ${bookmarked ? '저장 취소' : '저장'}`}
          accessibilityState={{ disabled: busy, selected: bookmarked }}
          className="min-h-12 justify-center rounded-full bg-kride px-4 py-2"
          disabled={busy}
          onPress={bookmark}
        >
          <Text className="font-semibold text-white">{busy ? '저장 중…' : bookmarked ? '저장됨' : '저장'}</Text>
        </Pressable>
      </View>
      {status ? <Text accessibilityLiveRegion="polite" className="mt-2 text-xs text-neutral-700">{status}</Text> : null}
    </View>
  );
};
