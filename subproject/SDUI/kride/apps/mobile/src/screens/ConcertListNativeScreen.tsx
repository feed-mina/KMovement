import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import KpopTabs from '../components/KpopTabs';
import { areaOf, groupByWeek, monthLabel, monthsOf, nextRound, type AreaFilter } from '../concerts/concerts';
import { showDetailPath } from '../concerts/HomeShows';
import { readShowLang, setShowLang, useShowLang } from '../concerts/lang';
import LangMenu from '../concerts/LangMenu';
import type { Lang } from '../concerts/showLang';
import { BigButton, Chip, KopisSource, Note, ShowRowTicket } from '../concerts/ShowParts';
import { TEXT } from '../concerts/showText';
import { useShows } from '../concerts/useShows';

const AREAS: Array<Exclude<AreaFilter, ''>> = ['seoul', 'capital', 'busan', 'other'];
/** 이 화면에만 있는 말. 나머지는 웹과 함께 쓰는 showText.ts 에 있다. */
const SAY: Record<Lang, Record<Exclude<AreaFilter, ''>, string> & { month: (month: string, count: number) => string; mine: string; loading: string; login: string; loginNote: string; pick: string; pickNote: string; none: string; abroad: string }> = {
  ko: {
    seoul: '서울', capital: '인천·경기', busan: '부산', other: '그 밖의 지역', month: (month, count) => `${month} ${count}건`, mine: '내 아티스트', loading: '공연을 불러오는 중',
    login: '로그인하기', loginNote: '로그인하면 저장한 아티스트의 공연만 모아 볼 수 있어요.', pick: '아티스트 고르기', pickNote: '아직 저장한 아티스트가 없어요. 아티스트를 먼저 골라 보세요.',
    none: `${TEXT.ko.none} 해외와 온라인 일정은 아래에서 볼 수 있어요.`, abroad: '해외·온라인 일정까지 보기',
  },
  en: {
    seoul: 'Seoul', capital: 'Incheon · Gyeonggi', busan: 'Busan', other: 'Elsewhere', month: (month, count) => `${month} (${count})`, mine: 'My artists', loading: TEXT.en.loading,
    login: 'Log in', loginNote: 'Log in to see only the artists you saved.', pick: 'Pick artists', pickNote: 'You have not saved any artists yet.', none: TEXT.en.none, abroad: 'Overseas and online dates (in Korean)',
  },
  ja: {
    seoul: 'ソウル', capital: '仁川・京畿道', busan: '釜山', other: 'その他の地域', month: (month, count) => `${month} ${count}件`, mine: 'マイアーティスト', loading: TEXT.ja.loading,
    login: 'ログイン', loginNote: 'ログインすると、保存したアーティストの公演だけを表示できます。', pick: 'アーティストを選ぶ', pickNote: '保存したアーティストはまだいません。', none: TEXT.ja.none, abroad: '海外・オンラインの日程も見る（韓国語）',
  },
  'zh-Hant': {
    seoul: '首爾', capital: '仁川・京畿道', busan: '釜山', other: '其他地區', month: (month, count) => `${month} ${count}場`, mine: '我的藝人', loading: TEXT['zh-Hant'].loading,
    login: '登入', loginNote: '登入後可以只看已收藏藝人的演出。', pick: '選擇藝人', pickNote: '你還沒有收藏任何藝人。', none: TEXT['zh-Hant'].none, abroad: '查看海外和線上日程（韓文）',
  },
};

/** 공연 목록 (웹 components/concerts/ConcertListScreen.tsx 와 같다): 고르기 칸 없이 첫 화면부터 공연이 보인다. */
export default function ConcertListNativeScreen({ apiBase, onNavigate }: { apiBase: string; onNavigate: (path: string) => void }) {
  const lang = useShowLang((state) => state.lang);
  const text = TEXT[lang];
  const say = SAY[lang];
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
        <Text accessibilityRole="header" className={`flex-1 font-extrabold text-gray-900 ${lang === 'ko' ? 'text-3xl' : 'text-2xl'}`}>{text.listTitle}</Text>
        <LangMenu lang={lang} onChange={setShowLang} />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} className="-mx-5 mt-4" contentContainerClassName="gap-2 px-5">
        {monthsOf(inArea, today).map(({ key, count }) => <Chip key={key} label={say.month(monthLabel(`${key}-01`, lang), count)} on={month === key} onPress={() => setMonth(month === key ? '' : key)} />)}
        <Chip label={say.mine} on={mine} onPress={() => { reset(); setMine(!mine); }} />
        {AREAS.filter((key) => key === area || shows.some((show) => areaOf(show.region) === key)).map((key) => (
          <Chip key={key} label={say[key]} on={area === key} onPress={() => { setMonth(''); setArea(area === key ? '' : key); }} />
        ))}
      </ScrollView>
      {status === 'loading' ? <ActivityIndicator className="mt-8" color="#e50914" accessibilityLabel={say.loading} /> : null}
      {status === 'error' ? <Note action={<BigButton label={text.retry} onPress={retry} />}>{text.failed}</Note> : null}
      {status === 'login' ? <Note action={<BigButton label={say.login} onPress={() => onNavigate(`/LOGIN_PAGE?returnTo=${encodeURIComponent('/KPOP_EVENTS')}`)} />}>{say.loginNote}</Note> : null}
      {status === 'ready' && shown.length === 0 ? (
        mine && artists.length === 0
          ? <Note action={<BigButton label={say.pick} onPress={() => onNavigate('/KPOP_EXPLORE')} />}>{say.pickNote}</Note>
          : filtered
            ? <Note action={<BigButton label={text.showAll} onPress={reset} />}>{text.noneHere}</Note>
            : <Note>{say.none}</Note>
      ) : null}
      {status === 'ready' ? groupByWeek(shown, today, lang).map((week) => (
        <View key={week.key}>
          <Text accessibilityRole="header" className="mb-2 mt-5 text-sm font-bold text-gray-600">{week.label}</Text>
          {week.shows.map((show) => <ShowRowTicket key={show.id} show={show} lang={lang} onOpen={() => onNavigate(showDetailPath(show.id))} />)}
        </View>
      )) : null}
      <Text className="mb-3 mt-5 text-[13px] leading-5 text-gray-600">{text.listIntro}</Text>
      <BigButton line label={say.abroad} onPress={() => onNavigate('/KPOP_EVENTS?scope=all')} />
      <KopisSource shows={shown} lang={lang} />
    </ScrollView>
  );
}
