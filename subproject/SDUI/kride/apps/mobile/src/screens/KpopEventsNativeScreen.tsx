import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { authFetch } from '@kride/core';
import ArtistPhoto from '../components/ArtistPhoto';
import KpopTabs from '../components/KpopTabs';
import { isHttps, showLine, sourceKind, SOURCE_LABEL } from '../concerts/concerts';
import { KOPIS_SOURCE } from '../concerts/showText';

const POLICY = 'fan-events-v1';
/** Faces shown before "+N". The feed lists every artist; drawing them all at once is slow on a phone. */
const ARTISTS_SHOWN = 12;

type FanEvent = {
  id: number;
  artistId?: number;
  artistNameKo?: string;
  titleKo?: string;
  date?: string;
  region?: string;
  venue?: string;
  geography?: string;
  officialUrl?: string;
  description?: string;
  kopisId?: string;
};
type Feed = {
  items: FanEvent[];
  totalCount: number;
  artists: Array<{ id: number; name: string }>;
  counts: Record<string, number>;
};
type Scope = 'all' | 'mine';
type State = { status: 'loading' } | { status: 'error' } | { status: 'login' } | { status: 'ready'; feed: Feed; page: number };

export const GEOGRAPHIES: Array<[string, string]> = [
  ['all', '전체'],
  ['domestic', '국내'],
  ['overseas', '해외'],
  ['online', '온라인'],
  ['unknown', '위치 미확인'],
];

type PeriodKey = 'year' | 'month' | 'next' | 'quarter';
const PERIODS: Array<[PeriodKey, string]> = [
  ['year', '1년'],
  ['month', '이번 달'],
  ['next', '다음 달'],
  ['quarter', '3개월'],
];

const pad = (n: number) => String(n).padStart(2, '0');
const day = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

/** Same calendar day `months` later, or that month's last day (1월 31일 → 2월 28일). */
const addMonths = (start: Date, months: number) => {
  const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + months, start.getUTCDate()));
  if (end.getUTCDate() !== start.getUTCDate()) end.setUTCDate(0);
  return end;
};

/** Dates to ask for, by Korea's calendar. "1년" is the web's default (today to the same day next year). */
export const periodRange = (period: PeriodKey, now = new Date()) => {
  const today = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  const y = today.getUTCFullYear();
  const m = today.getUTCMonth();
  if (period === 'month') return { from: day(today), to: day(new Date(Date.UTC(y, m + 1, 0))) };
  if (period === 'next') return { from: day(new Date(Date.UTC(y, m + 1, 1))), to: day(new Date(Date.UTC(y, m + 2, 0))) };
  return { from: day(today), to: day(addMonths(today, period === 'quarter' ? 3 : 12)) };
};

type Query = { scope: Scope; geography: string; artistId: string; from: string; to: string };

/** Reads the fan-event feed the web's FanEventFeed uses. */
export const fetchFanEvents = async (apiBase: string, query: Query, page: number): Promise<Feed> => {
  const params = [
    `geography=${query.geography}`,
    `page=${page}`,
    query.artistId ? `artistId=${encodeURIComponent(query.artistId)}` : '',
    `from=${query.from}`,
    `to=${query.to}`,
  ].filter(Boolean).join('&');
  const mine = query.scope === 'mine';
  const url = `${apiBase}/api/v1/kpop/${mine ? 'me/' : ''}event-feed?${params}`;
  const res = mine ? await authFetch(url) : await fetch(url);
  if (res.status === 401 || res.status === 403) throw new Error('login');
  if (!res.ok) throw new Error(String(res.status));
  const data = (await res.json())?.data;
  if (
    res.headers.get('X-Event-Feed-Policy') !== POLICY ||
    !Array.isArray(data?.items) ||
    !Array.isArray(data?.artists) ||
    !Number.isInteger(data?.totalCount)
  ) {
    throw new Error('invalid event feed');
  }
  return { items: data.items, totalCount: data.totalCount, artists: data.artists, counts: data.counts ?? {} };
};

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

const DateBadge = ({ date }: { date?: string }) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(date || '');
  if (!match) {
    return (
      <View className="w-16 items-center justify-center rounded-xl bg-gray-100 py-3">
        <Text className="text-xs font-bold text-gray-600">날짜 미정</Text>
      </View>
    );
  }
  const [, y, m, d] = match;
  const weekday = WEEKDAYS[new Date(Date.UTC(Number(y), Number(m) - 1, Number(d))).getUTCDay()];
  return (
    <View className="w-16 items-center justify-center rounded-xl bg-[#fff0f1] py-3">
      <Text className="text-xs font-bold text-[#8b0610]">{`${Number(m)}월`}</Text>
      <Text className="text-2xl font-extrabold text-gray-900">{String(Number(d))}</Text>
      <Text className="text-[11px] text-gray-600">{`${y} · ${weekday}`}</Text>
    </View>
  );
};

const EventRow = ({ event, apiBase, onOpen }: { event: FanEvent; apiBase: string; onOpen: () => void }) => {
  const title = String(event.titleKo || '이름 없는 일정');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const save = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await authFetch(`${apiBase}/api/v1/kpop/events/${event.id}/bookmark`, {
        method: saved ? 'DELETE' : 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      if (!res.ok) throw new Error(String(res.status));
      setSaved(!saved);
      setMessage(saved ? '저장을 취소했어요.' : '일정을 저장했어요.');
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      setMessage(code === '401' || code === '403' ? '로그인하면 일정을 저장할 수 있어요.' : '저장하지 못했어요. 잠시 뒤에 다시 눌러 주세요.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <View className="mb-3 rounded-2xl border border-gray-200 bg-white p-3">
      <View className="flex-row items-center gap-3">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${title} 상세 보기`}
          className="flex-1 flex-row items-center gap-3"
          onPress={onOpen}
        >
          <DateBadge date={event.date} />
          <View className="flex-1 gap-1">
            <Text className="text-xs font-bold text-[#8b0610]" numberOfLines={1}>{String(event.artistNameKo || '아티스트 확인 중')}</Text>
            <Text className="text-base font-bold leading-6 text-gray-900" numberOfLines={2}>{title}</Text>
            <Text className="text-sm text-gray-600" numberOfLines={1}>
              {[event.region, event.venue].filter(Boolean).join(' · ') || '장소 확인 중'}
            </Text>
            <Text className="text-xs text-gray-600" numberOfLines={2}>{showLine(event.description) || '시간과 가격은 확인 중이에요.'}</Text>
          </View>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${title} ${saved ? '저장 취소' : '저장'}`}
          accessibilityState={{ selected: saved, disabled: busy }}
          className="h-12 w-12 items-center justify-center rounded-full border border-gray-200"
          onPress={() => void save()}
        >
          <Text className="text-xl text-kride">{saved ? '♥' : '♡'}</Text>
        </Pressable>
      </View>
      {isHttps(event.officialUrl) ? (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`${title} ${SOURCE_LABEL.ko[sourceKind(event.officialUrl, event.description) ?? 'reference']} 열기`}
          className="mt-1 min-h-11 justify-center self-start pr-4"
          onPress={() => void Linking.openURL(event.officialUrl!)}
        >
          <Text className="text-sm font-semibold text-kride">{`${SOURCE_LABEL.ko[sourceKind(event.officialUrl, event.description) ?? 'reference']} ↗`}</Text>
        </Pressable>
      ) : null}
      {message ? <Text accessibilityLiveRegion="polite" className="mt-2 text-xs text-gray-700">{message}</Text> : null}
    </View>
  );
};

const Chip = ({ label, on, onPress, role = 'button' }: { label: string; on: boolean; onPress: () => void; role?: 'button' | 'radio' }) => (
  <Pressable
    accessibilityRole={role}
    accessibilityState={{ selected: on }}
    className={`min-h-11 justify-center rounded-full border px-4 ${on ? 'border-kride bg-[#fff0f1]' : 'border-gray-300 bg-white'}`}
    onPress={onPress}
  >
    <Text className={on ? 'font-bold text-[#8b0610]' : 'text-gray-700'}>{label}</Text>
  </Pressable>
);

type Props = {
  apiBase: string;
  initialArtistId?: string;
  onNavigate: (path: string) => void;
};

/**
 * KPOP_EVENTS, drawn like the web's FanEventFeed: tabs, "내/전체 아티스트",
 * artist and place filters, a period, and dated cards. The metadata version was
 * white cards on a black box with no way to narrow the list.
 */
export default function KpopEventsNativeScreen({ apiBase, initialArtistId = '', onNavigate }: Props) {
  const [scope, setScope] = useState<Scope>('all');
  const [geography, setGeography] = useState('all');
  const [artistId, setArtistId] = useState(initialArtistId);
  const [period, setPeriod] = useState<PeriodKey>('year');
  const [state, setState] = useState<State>({ status: 'loading' });
  const [artists, setArtists] = useState<Feed['artists']>([]);
  const [showAllArtists, setShowAllArtists] = useState(false);
  const [moreBusy, setMoreBusy] = useState(false);
  const [retry, setRetry] = useState(0);

  const query = useMemo<Query>(
    () => ({ scope, geography, artistId, ...periodRange(period) }),
    [scope, geography, artistId, period],
  );

  useEffect(() => {
    let active = true;
    setState({ status: 'loading' });
    fetchFanEvents(apiBase, query, 1)
      .then((feed) => {
        if (!active) return;
        setArtists(feed.artists);
        setState({ status: 'ready', feed, page: 1 });
      })
      .catch((error) => {
        if (active) setState({ status: error instanceof Error && error.message === 'login' ? 'login' : 'error' });
      });
    return () => {
      active = false;
    };
  }, [apiBase, query, retry]);

  const loadMore = useCallback(async () => {
    if (state.status !== 'ready' || moreBusy) return;
    setMoreBusy(true);
    try {
      const next = await fetchFanEvents(apiBase, query, state.page + 1);
      setState((current) =>
        // A filter may have changed while this page was loading; then its rows don't belong.
        current === state
          ? { status: 'ready', page: state.page + 1, feed: { ...next, items: [...state.feed.items, ...next.items] } }
          : current,
      );
    } catch {
      // Keep what is shown; the button stays so the person can try again.
    } finally {
      setMoreBusy(false);
    }
  }, [apiBase, moreBusy, query, state]);

  const reset = () => {
    setGeography('all');
    setArtistId('');
    setPeriod('year');
  };
  const filtered = geography !== 'all' || Boolean(artistId) || period !== 'year';
  const feed = state.status === 'ready' ? state.feed : null;
  const shownArtists = showAllArtists
    ? artists
    : artists.filter((artist, index) => index < ARTISTS_SHOWN || String(artist.id) === artistId);
  const hiddenArtists = artists.length - shownArtists.length;
  const remaining = feed ? Math.max(0, feed.totalCount - feed.items.length) : 0;

  return (
    <ScrollView className="flex-1 bg-[#fdfbf7]" contentContainerClassName="px-5 pb-32 pt-16">
      <Text className="mb-4 text-2xl font-bold text-kride">KRIDE</Text>
      <KpopTabs selected="events" count={feed?.totalCount} onNavigate={onNavigate} />

      <Text className="text-sm font-bold text-[#8b0610]">FAN MOMENTS · 팬 일정</Text>
      <Text accessibilityRole="header" className="mt-2 text-3xl font-extrabold leading-10 text-gray-900">
        {'좋아하는 아티스트와\n다음에 만날 순간'}
      </Text>

      <View className="mt-5 flex-row gap-2">
        <Chip label="전체 아티스트" on={scope === 'all'} onPress={() => { setScope('all'); setArtistId(''); }} />
        <Chip label="내 아티스트" on={scope === 'mine'} onPress={() => { setScope('mine'); setArtistId(''); }} />
      </View>

      {state.status === 'login' ? (
        <View className="mt-5 gap-3 rounded-2xl border border-gray-200 bg-white p-5">
          <Text className="text-lg font-bold text-gray-900">내 아티스트의 일정을 모아보세요</Text>
          <Text className="text-base leading-6 text-gray-600">로그인하면 저장한 아티스트의 일정만 볼 수 있어요.</Text>
          <Pressable
            accessibilityRole="button"
            className="min-h-12 items-center justify-center rounded-xl bg-kride px-4 py-3"
            onPress={() => onNavigate(`/LOGIN_PAGE?returnTo=${encodeURIComponent('/KPOP_EVENTS')}`)}
          >
            <Text className="font-bold text-white">로그인하기</Text>
          </Pressable>
        </View>
      ) : (
        <>
          {artists.length > 0 ? (
            <>
              <Text className="mt-6 text-sm font-semibold text-gray-500">누구의 일정을 볼까요?</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} className="-mx-5 mt-2" contentContainerClassName="gap-3 px-5">
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: !artistId }}
                  className="w-16 items-center gap-1"
                  onPress={() => setArtistId('')}
                >
                  <View className={`h-16 w-16 items-center justify-center rounded-full border-2 ${artistId ? 'border-gray-200 bg-white' : 'border-kride bg-[#fff0f1]'}`}>
                    <Text className="text-sm font-bold text-[#8b0610]">모두</Text>
                  </View>
                  <Text className="text-xs text-gray-700">함께 보기</Text>
                </Pressable>
                {shownArtists.map((artist) => {
                  const on = artistId === String(artist.id);
                  return (
                    <Pressable
                      key={String(artist.id)}
                      accessibilityRole="button"
                      accessibilityLabel={`${artist.name} 일정만 보기`}
                      accessibilityState={{ selected: on }}
                      className="w-16 items-center gap-1"
                      onPress={() => setArtistId(on ? '' : String(artist.id))}
                    >
                      <View className={`h-16 w-16 rounded-full border-2 p-0.5 ${on ? 'border-kride' : 'border-transparent'}`}>
                        <ArtistPhoto value={undefined} name={artist.name} apiBase={apiBase} />
                      </View>
                      <Text className={`text-xs ${on ? 'font-bold text-[#8b0610]' : 'text-gray-700'}`} numberOfLines={1}>{artist.name}</Text>
                    </Pressable>
                  );
                })}
                {hiddenArtists > 0 ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`아티스트 ${hiddenArtists}명 더 보기`}
                    className="w-16 items-center gap-1"
                    onPress={() => setShowAllArtists(true)}
                  >
                    <View className="h-16 w-16 items-center justify-center rounded-full border border-gray-300 bg-white">
                      <Text className="font-bold text-gray-700">{`+${hiddenArtists}`}</Text>
                    </View>
                    <Text className="text-xs text-gray-700">더 보기</Text>
                  </Pressable>
                ) : null}
              </ScrollView>
            </>
          ) : null}

          <Text className="mt-5 text-sm font-semibold text-gray-500">어디서 열리나요?</Text>
          <View className="mt-2 flex-row flex-wrap gap-2">
            {GEOGRAPHIES.map(([value, label]) => {
              const count = feed?.counts[value];
              return (
                <Chip
                  key={value}
                  label={count === undefined ? label : `${label} ${count}`}
                  on={geography === value}
                  onPress={() => setGeography(value)}
                />
              );
            })}
          </View>

          <Text className="mt-5 text-sm font-semibold text-gray-500">언제 함께할까요?</Text>
          <View className="mt-2 flex-row flex-wrap gap-2">
            {PERIODS.map(([value, label]) => (
              <Chip key={value} label={label} on={period === value} onPress={() => setPeriod(value)} />
            ))}
          </View>

          <View className="mb-3 mt-7 flex-row items-center justify-between gap-2">
            <Text accessibilityLiveRegion="polite" className="flex-1 text-xl font-bold text-gray-800">
              {state.status === 'loading'
                ? '일정을 불러오는 중…'
                : state.status === 'error'
                  ? '일정을 불러오지 못했어요'
                  : `다가오는 팬 일정 ${feed?.totalCount ?? 0}건`}
            </Text>
            {filtered ? (
              <Pressable accessibilityRole="button" className="min-h-11 justify-center px-2" onPress={reset}>
                <Text className="text-sm font-semibold text-gray-600">조건 초기화</Text>
              </Pressable>
            ) : null}
          </View>

          {state.status === 'loading' ? <ActivityIndicator color="#e50914" /> : null}
          {state.status === 'error' ? (
            <Pressable
              accessibilityRole="button"
              className="min-h-12 items-center justify-center rounded-xl bg-kride px-4 py-3"
              onPress={() => setRetry((n) => n + 1)}
            >
              <Text className="font-bold text-white">다시 시도</Text>
            </Pressable>
          ) : null}
          {feed && feed.items.length === 0 ? (
            <Text className="text-base leading-6 text-gray-600">
              {scope === 'mine' && artists.length === 0
                ? '아직 저장한 아티스트가 없어요. 아티스트 탭에서 먼저 골라 보세요.'
                : '이 조건에 맞는 일정이 아직 없어요. 기간이나 장소를 바꿔 보세요.'}
            </Text>
          ) : null}
          {feed
            ? feed.items.map((event) => (
                <EventRow
                  key={String(event.id)}
                  event={event}
                  apiBase={apiBase}
                  onOpen={() => onNavigate(`/KPOP_EVENT_DETAIL?eventId=${encodeURIComponent(String(event.id))}`)}
                />
              ))
            : null}
          {remaining > 0 ? (
            <Pressable
              accessibilityRole="button"
              disabled={moreBusy}
              className="mt-1 min-h-12 items-center justify-center rounded-xl border border-gray-300 bg-white px-4 py-3"
              onPress={() => void loadMore()}
            >
              <Text className="font-bold text-gray-800">{moreBusy ? '불러오는 중…' : `더 보기 · ${remaining}건 남음`}</Text>
            </Pressable>
          ) : null}
          {feed && feed.items.length > 0 ? (
            <Text className="mt-4 text-xs leading-5 text-gray-500">일정은 바뀔 수 있어요. 가기 전에 주최 측 안내를 확인해 주세요.</Text>
          ) : null}
          {feed?.items.some((event) => event.kopisId) ? <Text className="mt-2 text-xs leading-5 text-gray-500">{KOPIS_SOURCE}</Text> : null}
        </>
      )}
    </ScrollView>
  );
}
