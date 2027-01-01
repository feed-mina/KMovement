import { useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import KpopTabs from '../components/KpopTabs';
import { areaOf, groupByWeek, monthLabel, monthsOf, nextRound, type AreaFilter } from '../concerts/concerts';
import { showDetailPath } from '../concerts/HomeShows';
import { BigButton, Chip, Note, ShowRowTicket } from '../concerts/ShowParts';
import { useShows } from '../concerts/useShows';

const AREAS: Array<[Exclude<AreaFilter, ''>, string]> = [['seoul', '서울'], ['capital', '인천·경기'], ['busan', '부산'], ['other', '그 밖의 지역']];

/** 공연 목록 (웹 components/concerts/ConcertListScreen.tsx 와 같다): 고르기 칸 없이 첫 화면부터 공연이 보인다. */
export default function ConcertListNativeScreen({ apiBase, onNavigate }: { apiBase: string; onNavigate: (path: string) => void }) {
  const [mine, setMine] = useState(false);
  const [month, setMonth] = useState('');
  const [area, setArea] = useState<AreaFilter>('');
  const { status, shows, artists, today, retry } = useShows(apiBase, { mine });
  const inArea = shows.filter((show) => !area || areaOf(show.region) === area);
  const shown = inArea.filter((show) => !month || nextRound(show, today).date.startsWith(month));
  const filtered = Boolean(month || area || mine);
  const reset = () => { setMine(false); setMonth(''); setArea(''); };

  return (
    <ScrollView className="flex-1 bg-[#f3f4f6]" contentContainerClassName="px-5 pb-32 pt-16">
      <KpopTabs selected="events" count={status === 'ready' && !mine ? shows.length : undefined} onNavigate={onNavigate} />
      <Text accessibilityRole="header" className="text-3xl font-extrabold text-gray-900">한국 공연</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} className="-mx-5 mt-4" contentContainerClassName="gap-2 px-5">
        {monthsOf(inArea, today).map(({ key, count }) => <Chip key={key} label={`${monthLabel(`${key}-01`)} ${count}건`} on={month === key} onPress={() => setMonth(month === key ? '' : key)} />)}
        <Chip label="내 아티스트" on={mine} onPress={() => { reset(); setMine(!mine); }} />
        {AREAS.filter(([key]) => key === area || shows.some((show) => areaOf(show.region) === key)).map(([key, label]) => (
          <Chip key={key} label={label} on={area === key} onPress={() => { setMonth(''); setArea(area === key ? '' : key); }} />
        ))}
      </ScrollView>
      {status === 'loading' ? <ActivityIndicator className="mt-8" color="#e50914" accessibilityLabel="공연을 불러오는 중" /> : null}
      {status === 'error' ? <Note action={<BigButton label="다시 시도" onPress={retry} />}>공연을 불러오지 못했어요. 공연이 없는 것이 아니라 잠깐 연결이 안 된 거예요.</Note> : null}
      {status === 'login' ? <Note action={<BigButton label="로그인하기" onPress={() => onNavigate(`/LOGIN_PAGE?returnTo=${encodeURIComponent('/KPOP_EVENTS')}`)} />}>로그인하면 저장한 아티스트의 공연만 모아 볼 수 있어요.</Note> : null}
      {status === 'ready' && shown.length === 0 ? (
        mine && artists.length === 0
          ? <Note action={<BigButton label="아티스트 고르기" onPress={() => onNavigate('/KPOP_EXPLORE')} />}>아직 저장한 아티스트가 없어요. 아티스트를 먼저 골라 보세요.</Note>
          : filtered
            ? <Note action={<BigButton label="모든 한국 공연 보기" onPress={reset} />}>이 조건에 맞는 한국 공연이 아직 없어요.</Note>
            : <Note>지금 확인된 한국 공연이 없어요. 해외와 온라인 일정은 아래에서 볼 수 있어요.</Note>
      ) : null}
      {status === 'ready' ? groupByWeek(shown, today).map((week) => (
        <View key={week.key}>
          <Text accessibilityRole="header" className="mb-2 mt-5 text-sm font-bold text-gray-600">{week.label}</Text>
          {week.shows.map((show) => <ShowRowTicket key={show.id} show={show} onOpen={() => onNavigate(showDetailPath(show.id))} />)}
        </View>
      )) : null}
      <Text className="mb-3 mt-5 text-[13px] leading-5 text-gray-600">날짜와 시간은 바뀔 수 있어요. 예매하기 전에 공연을 눌러 확인한 곳을 열어 보세요.</Text>
      <BigButton line label="해외·온라인 일정까지 보기" onPress={() => onNavigate('/KPOP_EVENTS?scope=all')} />
    </ScrollView>
  );
}
