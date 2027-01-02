import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import KpopTabs from '../components/KpopTabs';
import { areaOf, groupByWeek, monthLabel, monthsOf, nextRound, type AreaFilter } from '../concerts/concerts';
import { showDetailPath } from '../concerts/HomeShows';
import { readShowLang, setShowLang, useShowLang } from '../concerts/lang';
import { BigButton, Chip, KopisSource, LangChip, Note, ShowRowTicket } from '../concerts/ShowParts';
import { TEXT } from '../concerts/showText';
import { useShows } from '../concerts/useShows';

const AREAS: Array<[Exclude<AreaFilter, ''>, string, string]> = [['seoul', '서울', 'Seoul'], ['capital', '인천·경기', 'Incheon · Gyeonggi'], ['busan', '부산', 'Busan'], ['other', '그 밖의 지역', 'Elsewhere']];

/** 공연 목록 (웹 components/concerts/ConcertListScreen.tsx 와 같다): 고르기 칸 없이 첫 화면부터 공연이 보인다. */
export default function ConcertListNativeScreen({ apiBase, onNavigate }: { apiBase: string; onNavigate: (path: string) => void }) {
  const lang = useShowLang((state) => state.lang);
  const text = TEXT[lang];
  const en = lang === 'en';
  useEffect(readShowLang, []);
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
      <View className="flex-row items-center justify-between gap-3">
        <Text accessibilityRole="header" className={`flex-1 font-extrabold text-gray-900 ${en ? 'text-2xl' : 'text-3xl'}`}>{text.listTitle}</Text>
        <LangChip lang={lang} onChange={setShowLang} />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} className="-mx-5 mt-4" contentContainerClassName="gap-2 px-5">
        {monthsOf(inArea, today).map(({ key, count }) => <Chip key={key} label={en ? `${monthLabel(`${key}-01`, lang)} (${count})` : `${monthLabel(`${key}-01`)} ${count}건`} on={month === key} onPress={() => setMonth(month === key ? '' : key)} />)}
        <Chip label={en ? 'My artists' : '내 아티스트'} on={mine} onPress={() => { reset(); setMine(!mine); }} />
        {AREAS.filter(([key]) => key === area || shows.some((show) => areaOf(show.region) === key)).map(([key, ko, english]) => (
          <Chip key={key} label={en ? english : ko} on={area === key} onPress={() => { setMonth(''); setArea(area === key ? '' : key); }} />
        ))}
      </ScrollView>
      {status === 'loading' ? <ActivityIndicator className="mt-8" color="#e50914" accessibilityLabel={en ? text.loading : '공연을 불러오는 중'} /> : null}
      {status === 'error' ? <Note action={<BigButton label={text.retry} onPress={retry} />}>{text.failed}</Note> : null}
      {status === 'login' ? <Note action={<BigButton label={en ? 'Log in' : '로그인하기'} onPress={() => onNavigate(`/LOGIN_PAGE?returnTo=${encodeURIComponent('/KPOP_EVENTS')}`)} />}>{en ? 'Log in to see only the artists you saved.' : '로그인하면 저장한 아티스트의 공연만 모아 볼 수 있어요.'}</Note> : null}
      {status === 'ready' && shown.length === 0 ? (
        mine && artists.length === 0
          ? <Note action={<BigButton label={en ? 'Pick artists' : '아티스트 고르기'} onPress={() => onNavigate('/KPOP_EXPLORE')} />}>{en ? 'You have not saved any artists yet.' : '아직 저장한 아티스트가 없어요. 아티스트를 먼저 골라 보세요.'}</Note>
          : filtered
            ? <Note action={<BigButton label={text.showAll} onPress={reset} />}>{text.noneHere}</Note>
            : <Note>{en ? text.none : `${text.none} 해외와 온라인 일정은 아래에서 볼 수 있어요.`}</Note>
      ) : null}
      {status === 'ready' ? groupByWeek(shown, today, lang).map((week) => (
        <View key={week.key}>
          <Text accessibilityRole="header" className="mb-2 mt-5 text-sm font-bold text-gray-600">{week.label}</Text>
          {week.shows.map((show) => <ShowRowTicket key={show.id} show={show} lang={lang} onOpen={() => onNavigate(showDetailPath(show.id))} />)}
        </View>
      )) : null}
      <Text className="mb-3 mt-5 text-[13px] leading-5 text-gray-600">{text.listIntro}</Text>
      <BigButton line label={en ? 'Overseas and online dates (in Korean)' : '해외·온라인 일정까지 보기'} onPress={() => onNavigate('/KPOP_EVENTS?scope=all')} />
      <KopisSource shows={shown} lang={lang} />
    </ScrollView>
  );
}
