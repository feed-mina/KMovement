import type { ReactNode } from 'react';
import { Image, Pressable, Text, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import { useFonts } from 'expo-font';
import { coverColors } from './covers';
import {
  dayRange, dday, monthLabel, nextRound, posterLines, posterWidth, priceFrom, roundTimes, SOURCE_LABEL, weekdayRange, type Lang, type Show,
} from './concerts';
import type { PlaceStatus } from './places';
import { KOPIS_SOURCE, nameText, otherLang, TEXT, titleText, venueText } from './showText';

/** "엑소 유닛, 카이·세훈" 이 있으면 그것, 팀과 무대 이름이 다르면 팀 이름. */
export const actLine = (show: Show) => show.actNote ?? (show.name !== show.artist ? show.artist : '');

/** 표지 글꼴 Big Shoulders (SIL OFL 1.1, assets/fonts). 아직 못 읽었으면 휴대폰 글꼴을 굵게 쓴다. */
const usePoster = (weight: 800 | 900) => {
  const [loaded] = useFonts({
    'BigShoulders-800': require('../../assets/fonts/BigShoulders-800.ttf'),
    'BigShoulders-900': require('../../assets/fonts/BigShoulders-900.ttf'),
  });
  return loaded ? { fontFamily: `BigShoulders-${weight}` } : { fontWeight: String(weight) as '800' | '900' };
};

/** 표지: 색 하나 + 객석 불빛 무늬. */
export const CoverBox = ({ artist, className = '', style, children }: { artist?: string | null; className?: string; style?: StyleProp<ViewStyle>; children: ReactNode }) => {
  const { bg, on } = coverColors(artist);
  return (
    <View className={`overflow-hidden ${className}`} style={[{ backgroundColor: bg }, style]}>
      <Image
        source={require('../../assets/images/concert-seats.png')}
        accessible={false}
        style={{ position: 'absolute', top: 0, right: 0, width: 390, height: 320, tintColor: on }}
      />
      {children}
    </View>
  );
};

/** 날짜 숫자. 영문 글꼴에 있는 글자만 쓴다. */
export const PosterNumber = ({ children, size, color = '#111111' }: { children: string; size: number; color?: string }) => {
  const poster = usePoster(800);
  return <Text allowFontScaling={false} style={[poster, { fontSize: size, lineHeight: size * 1.06, color, includeFontPadding: false }]} numberOfLines={1}>{children}</Text>;
};

/** 표지 이름. 글자 수에 맞춰 폭을 채운다. inset 은 화면 폭에서 빠지는 여백. */
export const PosterName = ({ show, artist, inset = 76, max = 93, header = false, lang = 'ko' }: { show: Pick<Show, 'name' | 'nameEn'>; artist?: string | null; inset?: number; max?: number; header?: boolean; lang?: Lang }) => {
  const { width } = useWindowDimensions();
  const poster = usePoster(900);
  const lines = posterLines(show);
  const size = Math.min(max, Math.floor((width - inset) / (posterWidth(lines) * 0.53)));
  return (
    <View accessible accessibilityRole={header ? 'header' : 'text'} accessibilityLabel={nameText(show, lang)}>
      {lines.map((line) => (
        <Text key={line} allowFontScaling={false} numberOfLines={1} style={[show.nameEn ? poster : { fontWeight: '800' }, { fontSize: size, lineHeight: size * 1.02, color: coverColors(artist).on, includeFontPadding: false }]}>
          {line.toUpperCase()}
        </Text>
      ))}
    </View>
  );
};

export const DdayChip = ({ artist, label }: { artist?: string | null; label: string }) => {
  const { bg, on } = coverColors(artist);
  return (
    <View className="h-7 justify-center self-start rounded-full px-3" style={{ backgroundColor: on }}>
      <Text className="text-[13px] font-extrabold" style={{ color: on === '#111111' ? '#FFFFFF' : bg }}>{label}</Text>
    </View>
  );
};

/** 공연 목록과 상세의 말을 바꾸는 단추. */
export const LangChip = ({ lang, onChange }: { lang: Lang; onChange: (lang: Lang) => void }) => (
  <Pressable accessibilityRole="button" accessibilityLabel={lang === 'ko' ? 'Read in English' : '한국어로 보기'} className="min-h-11 justify-center rounded-full border border-gray-300 bg-white px-4" onPress={() => onChange(otherLang(lang))}>
    <Text className="text-sm font-semibold text-gray-900">{TEXT[lang].other}</Text>
  </Pressable>
);

/** 엄지로 누르는 큰 단추. */
export const BigButton = ({ label, onPress, line = false, disabled = false }: { label: string; onPress: () => void; line?: boolean; disabled?: boolean }) => (
  <Pressable
    accessibilityRole="button"
    accessibilityState={{ disabled }}
    disabled={disabled}
    className={`min-h-[50px] items-center justify-center rounded-2xl px-5 ${line ? 'border border-gray-400 bg-white' : 'bg-kride'} ${disabled ? 'opacity-50' : ''}`}
    onPress={onPress}
  >
    <Text className={`text-base font-bold ${line ? 'text-gray-900' : 'text-white'}`}>{label}</Text>
  </Pressable>
);

export const Chip = ({ label, on = false, dot, onPress }: { label: string; on?: boolean; dot?: string; onPress: () => void }) => (
  <Pressable
    accessibilityRole="button"
    accessibilityState={{ selected: on }}
    className={`min-h-11 flex-row items-center gap-2 rounded-full border px-4 ${on ? 'border-gray-900 bg-gray-900' : 'border-gray-200 bg-white'}`}
    onPress={onPress}
  >
    {dot ? <View className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: dot }} /> : null}
    <Text className={`text-sm font-semibold ${on ? 'text-white' : 'text-gray-900'}`}>{label}</Text>
  </Pressable>
);

export const Note = ({ children, action }: { children: string; action?: ReactNode }) => (
  <View className="my-3 gap-3 rounded-2xl border border-gray-200 bg-white p-5">
    <Text className="text-base leading-6 text-gray-700">{children}</Text>
    {action}
  </View>
);

/** KOPIS 에서 온 공연이 하나라도 보이는 화면의 맨 아래에 적는 출처. 없으면 아무것도 그리지 않는다. */
export const KopisSource = ({ shows, lang = 'ko' }: { shows: Array<Pick<Show, 'kopis'>>; lang?: Lang }) =>
  shows.some((show) => show.kopis) ? <Text className="mt-5 text-[13px] leading-5 text-gray-600">{[TEXT[lang].kopis, KOPIS_SOURCE].filter(Boolean).join(' ')}</Text> : null;

/** 공연 목록의 한 줄: 왼쪽 색 칸에 날짜, 오른쪽에 이름·공연장·가격·확인한 곳. */
export const ShowRowTicket = ({ show, lang = 'ko', onOpen }: { show: Show; lang?: Lang; onOpen: () => void }) => {
  const days = dayRange(show.rounds);
  const { on } = coverColors(show.artist);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${nameText(show, lang)}, ${monthLabel(show.rounds[0].date, lang)} ${days}, ${venueText(show.venue, lang)}, ${priceFrom(show, lang)}`}
      className="mb-2.5 min-h-[88px] flex-row overflow-hidden rounded-2xl border border-gray-200 bg-white"
      onPress={onOpen}
    >
      <CoverBox artist={show.artist} className="w-[82px] items-center justify-center gap-1">
        <PosterNumber size={days.length > 5 ? 23 : 32} color={on}>{days}</PosterNumber>
        <Text className="text-xs font-bold" style={{ color: on }}>{`${monthLabel(show.rounds[0].date, lang)} ${weekdayRange(show.rounds, lang)}`}</Text>
      </CoverBox>
      <View className="flex-1 justify-center gap-0.5 border-l border-dashed border-gray-300 py-2.5 pl-4 pr-3">
        <Text className="text-base font-extrabold text-gray-900" numberOfLines={1}>{nameText(show, lang)}</Text>
        <Text className="text-[13px] text-gray-600" numberOfLines={1}>{[titleText(show, lang), show.venue && venueText(show.venue, lang)].filter(Boolean).join(' · ')}</Text>
        <View className="mt-0.5 flex-row items-center justify-between gap-2">
          <Text className="flex-1 text-[12.5px] text-gray-700" numberOfLines={1}>{priceFrom(show, lang)}</Text>
          {show.source ? <Text className={`text-[12.5px] font-bold ${show.source === 'reference' ? 'text-[#8a4b00]' : 'text-[#166534]'}`}>{`${show.source === 'reference' ? '' : '✓ '}${SOURCE_LABEL[lang][show.source]}`}</Text> : null}
        </View>
      </View>
    </Pressable>
  );
};

/** 홈 맨 위의 큰 티켓. */
export const ShowTicket = ({ show, today, action }: { show: Show; today: string; action: ReactNode }) => (
  <View className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
    <CoverBox artist={show.artist} className="min-h-[210px] justify-between p-[18px]">
      <DdayChip artist={show.artist} label={dday(nextRound(show, today).date, today)} />
      <View className="mt-5 gap-2">
        <PosterName show={show} artist={show.artist} inset={78} />
        <Text className="text-[15px] font-bold leading-5" style={{ color: coverColors(show.artist).on }}>{show.title}</Text>
      </View>
    </CoverBox>
    <View className="border-t border-dashed border-gray-300 p-[18px]">
      <View className="flex-row items-end justify-between gap-3">
        <View className="flex-row items-end gap-1.5">
          <Text className="pb-1 text-xl font-extrabold text-gray-900">{monthLabel(show.rounds[0].date)}</Text>
          <PosterNumber size={46}>{dayRange(show.rounds)}</PosterNumber>
        </View>
        <View className="flex-1 items-end">
          <Text className="text-right text-base font-bold text-gray-900">{show.venue || '장소 확인 중'}</Text>
          <Text className="text-[13px] text-gray-600">{show.region}</Text>
        </View>
      </View>
      <Text className="mb-3.5 mt-2 text-sm text-gray-700">{roundTimes(show.rounds)}</Text>
      {action}
    </View>
  </View>
);

/** 홈에서 옆으로 넘기는 작은 티켓. */
export const MiniTicket = ({ show, today, onOpen }: { show: Show; today: string; onOpen: () => void }) => {
  const { on } = coverColors(show.artist);
  const left = dday(nextRound(show, today).date, today);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${show.name} ${left} 공연 보기`} className="w-[136px] overflow-hidden rounded-2xl border border-gray-200 bg-white" onPress={onOpen}>
      <CoverBox artist={show.artist} className="h-[92px] justify-between px-3 py-2.5">
        <Text className="text-[13px] font-extrabold" style={{ color: on }}>{left}</Text>
        <PosterNumber size={36} color={on}>{dayRange(show.rounds)}</PosterNumber>
      </CoverBox>
      <View className="px-3 py-2">
        <Text className="text-sm font-bold text-gray-900" numberOfLines={1}>{show.name}</Text>
        <Text className="text-xs text-gray-600" numberOfLines={1}>{show.venue || '장소 확인 중'}</Text>
      </View>
    </Pressable>
  );
};

const STATUS: Record<PlaceStatus, { ko: string; en: string; box: string; text: string }> = {
  verified: { ko: '확인된 장소', en: 'Verified', box: 'bg-[#e4f6ea]', text: 'text-[#166534]' },
  unofficial: { ko: '비공식', en: 'Fan info', box: 'bg-[#efe8ff]', text: 'text-[#5b21b6]' },
  pending: { ko: '확인 필요', en: 'Not checked', box: 'bg-[#fff3d6]', text: 'text-[#8a4b00]' },
};
export const StatusChip = ({ status, lang = 'ko' }: { status?: PlaceStatus; lang?: Lang }) =>
  status ? <View className={`rounded-full px-2.5 py-1 ${STATUS[status].box}`}><Text className={`text-xs font-bold ${STATUS[status].text}`}>{STATUS[status][lang]}</Text></View> : null;

/** 장소 한 줄. 사진 대신 표지 색을 쓴다. */
export const PlaceRow = ({ title: placeTitle, note, status, lang = 'ko' }: { title: string; note?: string; status?: PlaceStatus; lang?: Lang }) => (
  <View className="min-h-[66px] flex-row items-center gap-3 border-b border-gray-200 py-2">
    <CoverBox artist={placeTitle} className="h-[46px] w-[46px] items-center justify-center rounded-lg">
      <Text style={{ color: coverColors(placeTitle).on, fontSize: 20 }} accessibilityElementsHidden importantForAccessibility="no">◎</Text>
    </CoverBox>
    <View className="flex-1">
      <Text className="text-[15px] font-bold text-gray-900">{placeTitle}</Text>
      {note ? <Text className="text-[13px] leading-5 text-gray-600">{note}</Text> : null}
    </View>
    <StatusChip status={status} lang={lang} />
  </View>
);
