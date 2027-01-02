import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { artistText, clock, dayTime, dday, koreaToday, monthWeekday, priceFrom, priceRange, type Lang, type Show } from '../concerts/concerts';
import { coverColors } from '../concerts/covers';
import { readShowLang, setShowLang, useShowLang } from '../concerts/lang';
import LangMenu from '../concerts/LangMenu';
import PackList from '../concerts/PackList';
import PartnerRows from '../concerts/PartnerRows';
import SaleAlertButton from '../concerts/SaleAlertButton';
import SaveButton from '../concerts/SaveButton';
import { useShow, useSpots } from '../concerts/showData';
import { BigButton, CoverBox, DdayChip, KopisSource, Note, PlaceRow, PosterName, PosterNumber } from '../concerts/ShowParts';
import { actText, ageText, checkedText, kmText, saleText, seatText, sellerText, stationLine, stationText, TEXT, titleText, venueText } from '../concerts/showText';
import { areaCodeOf, directionsUrl, type Venue } from '../concerts/venues';

const TABS = ['about', 'go', 'way', 'pack'] as const;
type Tab = (typeof TABS)[number];
const NEAR_KM = 3;
/** 이 화면에만 있는 말. 나머지는 웹과 함께 쓰는 showText.ts 에 있다. */
const SAY: Record<Lang, { back: string; /** 아래 단추는 폭이 좁아서 웹보다 짧게 적는다. */ buy: string }> = {
  ko: { back: '뒤로', buy: '예매하기' }, en: { back: 'Back', buy: 'Open ticket page' }, ja: { back: '戻る', buy: 'チケットを見る' }, 'zh-Hant': { back: '返回', buy: '前往購票' },
};
export const showCoursePath = (eventId: number) => `/SHOW_COURSE?eventId=${eventId}`;
type Props = { apiBase: string; eventId?: number; onNavigate: (path: string, replace?: boolean) => void; onBack: () => void; onAbroad: () => void };

/** 공연 상세 (웹 components/concerts/ShowDetailScreen.tsx 와 같다). 한국 공연이 아니면 onAbroad 로 원래 상세 화면에 맡긴다. */
export default function ShowDetailNativeScreen({ apiBase, eventId, onNavigate, onBack, onAbroad }: Props) {
  const { status, show, today, retry } = useShow(apiBase, eventId);
  const lang = useShowLang((state) => state.lang);
  const text = TEXT[lang];
  useEffect(readShowLang, []);
  useEffect(() => { if (status === 'abroad') onAbroad(); }, [status, onAbroad]);
  if (!show || !eventId) {
    return (
      <ScrollView className="flex-1 bg-white" contentContainerClassName="px-5 pb-16 pt-16">
        {status === 'loading' || status === 'abroad' ? <ActivityIndicator className="mt-8" color="#e50914" accessibilityLabel={lang === 'ko' ? '공연을 불러오는 중' : text.loading} /> : null}
        {status === 'missing' ? <Note action={<BigButton label={lang === 'ko' ? '공연 목록 보기' : text.back} onPress={() => onNavigate('/KPOP_EVENTS')} />}>{text.missing}</Note> : null}
        {status === 'error' ? <Note action={<BigButton label={text.retry} onPress={retry} />}>{lang === 'ko' ? '공연을 불러오지 못했어요.' : text.failed}</Note> : null}
      </ScrollView>
    );
  }
  return <Detail lang={lang} apiBase={apiBase} show={show} eventId={eventId} today={today ?? koreaToday()} onNavigate={onNavigate} onBack={onBack} />;
}

const LinkText = ({ label, url }: { label: string; url: string }) => (
  <Pressable accessibilityRole="link" className="min-h-11 justify-center pr-3" onPress={() => void Linking.openURL(url)}>
    <Text className="text-sm font-semibold text-gray-800 underline">{label}</Text>
  </Pressable>
);
const Fact = ({ name, children }: { name: string; children: ReactNode }) => (
  <View className="flex-row gap-2 border-b border-gray-200 py-2.5">
    <Text className="w-[70px] text-[14.5px] text-gray-500">{name}</Text>
    <View className="flex-1">{children}</View>
  </View>
);

function Detail({ lang, apiBase, show, eventId, today, onNavigate, onBack }: Omit<Props, 'onAbroad' | 'eventId'> & { lang: Lang; show: Show; eventId: number; today: string }) {
  const text = TEXT[lang];
  const ko = lang === 'ko';
  // 한국어가 아니면 해외 팬이 살 수 있는 예매 화면을 먼저 보여 준다.
  const ticketPages = [{ url: show.globalUrl, label: text.openGlobal }, { url: show.ticketUrl, label: text.openSeller }];
  if (ko) ticketPages.reverse();
  const buy = ko ? undefined : show.globalUrl ?? show.ticketUrl;
  const [tab, setTab] = useState<Tab>('about');
  const { venue, status, spots, retry } = useSpots(apiBase, show);
  const round = show.rounds.find((item) => item.id === eventId) ?? show.rounds[0];
  const near = spots.filter((spot) => spot.km <= NEAR_KM);
  const { on } = coverColors(show.artist);
  return (
    <View className="flex-1 bg-white">
      <ScrollView className="flex-1" contentContainerClassName="px-5 pb-8 pt-14">
        <CoverBox artist={show.artist} className="min-h-[250px] justify-between rounded-2xl p-[18px]">
          <View className="flex-row items-start justify-between">
            <Pressable accessibilityRole="button" accessibilityLabel={SAY[lang].back} className="min-h-11 min-w-11 justify-center" onPress={onBack}><Text className="text-2xl font-bold" style={{ color: on }}>‹</Text></Pressable>
            <View className="flex-row items-start gap-2">
              <LangMenu lang={lang} onChange={setShowLang} />
              <SaveButton lang={lang} apiBase={apiBase} kind="events" id={eventId} onLogin={() => onNavigate(`/LOGIN_PAGE?returnTo=${encodeURIComponent(`/KPOP_EVENT_DETAIL?eventId=${eventId}`)}`)} />
            </View>
          </View>
          <View className="mt-4 gap-2">
            <DdayChip artist={show.artist} label={dday(round.date, today, lang)} />
            <PosterName show={show} artist={show.artist} header max={92} lang={lang} />
            <Text className="text-sm font-bold leading-5" style={{ color: on }}>{[actText(show, lang), titleText(show, lang)].filter(Boolean).join(' · ')}</Text>
          </View>
        </CoverBox>
        <View className="mt-3.5 flex-row flex-wrap gap-2">
          {show.rounds.map((item) => {
            const picked = item.id === round.id;
            return (
              <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={dayTime(item.date, item.time, lang)} accessibilityState={{ selected: picked }} className={`min-h-14 min-w-[47%] flex-row items-center gap-3 rounded-2xl bg-white px-3.5 py-2 ${picked ? 'border-2 border-gray-900' : 'border border-gray-300'}`} onPress={() => { if (!picked) onNavigate(`/KPOP_EVENT_DETAIL?eventId=${item.id}`, true); }}>
                <PosterNumber size={34}>{String(Number(item.date.slice(8)))}</PosterNumber>
                <View>
                  <Text className="text-[15px] font-bold text-gray-900">{item.time ? clock(item.time, lang) : text.timeUnknown}</Text>
                  <Text className="text-[13px] text-gray-600">{monthWeekday(item.date, lang)}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
        <View className="mt-2">
          <Fact name={text.venue}><Text className="text-[14.5px] leading-6 text-gray-700"><Text className="font-bold text-gray-900">{venueText(show.venue, lang)}</Text>{ko ? ` ${venue ? venue.address.split(' ').slice(0, 2).join(' ') : show.region}` : venueText(show.venue, lang) !== show.venue ? ` ${show.venue}` : ''}</Text></Fact>
          <Fact name={text.price}><Text className="text-[14.5px] leading-6 text-gray-700"><Text className="font-bold text-gray-900">{priceRange(show, lang)}</Text>{show.age ? ` ${ageText(show.age, lang)}` : ''}</Text>{seatText(show, lang) ? <Text className="text-[13px] leading-5 text-gray-600">{seatText(show, lang)}</Text> : null}</Fact>
          <Fact name={text.tickets}>
            <Text className="text-[14.5px] font-bold leading-6 text-gray-900">{sellerText(show.seller, lang)}</Text>
            <View className="flex-row flex-wrap">
              {ticketPages.map(({ url, label }) => (url ? <LinkText key={label} label={label} url={url} /> : null))}
            </View>
          </Fact>
          {show.opens.map((open) => { const sale = saleText(open, lang); return <Fact key={open.label + open.date} name={text.saleOpens}><Text className="text-[14.5px] leading-6 text-gray-700"><Text className="font-bold text-gray-900">{sale.label}</Text>{` ${sale.when}`}</Text></Fact>; })}
        </View>
        <View className="mt-1 min-h-11 flex-row items-center justify-between gap-2">
          <Text className={`flex-1 text-[13.5px] font-semibold ${!show.source || show.source === 'reference' ? 'text-[#8a4b00]' : 'text-[#166534]'}`}>{`${show.source && show.source !== 'reference' ? '✓ ' : ''}${checkedText(show, lang)}`}</Text>
          {show.sourceUrl ? <LinkText label={text.source} url={show.sourceUrl} /> : null}
        </View>
        <SaleAlertButton show={show} lang={lang} />
        {ko ? null : <View className="mt-3 rounded-2xl bg-[#fff3d6] p-3.5"><Text className="text-sm leading-[21px] text-gray-900"><Text className="font-bold">{text.id}</Text>{` ${text.idNote}`}</Text></View>}
        <View accessibilityRole="tablist" className="mt-1 flex-row flex-wrap gap-x-5 border-b border-gray-300">
          {TABS.map((key) => (
            <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected: tab === key }} className={`min-h-12 justify-center ${tab === key ? '-mb-px border-b-2 border-gray-900' : ''}`} onPress={() => setTab(key)}>
              <Text className={`text-[15px] ${tab === key ? 'font-bold text-gray-900' : 'font-semibold text-gray-500'}`}>{text[key]}</Text>
            </Pressable>
          ))}
        </View>
        {tab === 'about' ? (
          !venue ? <Note>{text.nearUnknown}</Note> : (
            <>
              <Text accessibilityRole="header" className="mb-1 mt-4 text-base font-extrabold text-gray-900">{text.near(NEAR_KM)}{status === 'ready' ? <Text className="text-kride">{` ${text.count(near.length)}`}</Text> : null}</Text>
              {status === 'loading' ? <ActivityIndicator className="my-4" color="#e50914" accessibilityLabel={ko ? '가까운 장소를 찾는 중' : text.nearLoading} /> : null}
              {status === 'error' ? <Note action={<BigButton label={ko ? '장소 다시 불러오기' : text.retry} onPress={retry} />}>{text.nearFailed}</Note> : null}
              {status === 'ready' && near.length === 0 ? <Note>{text.nearNone(NEAR_KM)}</Note> : null}
              {near.length > 0 && text.placeNames ? <Text className="text-[13px] leading-5 text-gray-600">{text.placeNames}</Text> : null}
              {near.slice(0, 5).map((spot) => <PlaceRow key={spot.id} lang={lang} title={spot.title} note={[artistText(spot.artist, lang), kmText(spot.km, lang)].filter(Boolean).join(' · ')} status={spot.status} />)}
            </>
          )
        ) : null}
        {tab === 'about' ? <PartnerRows apiBase={apiBase} areaCode={venue?.areaCode ?? areaCodeOf(show.region)} lang={lang} /> : null}
        {tab === 'go' ? <WayThere venue={venue} show={show} lang={lang} /> : null}
        {tab === 'way' ? <WayBack venue={venue} lang={lang} /> : null}
        {tab === 'pack' ? <PackList eventId={round.id} lang={lang} /> : null}
        <KopisSource shows={[show]} lang={lang} />
      </ScrollView>
      <View className="flex-row items-center gap-3.5 border-t border-gray-200 bg-white px-5 py-3">
        <View className="max-w-[42%]">
          <Text className="text-base font-bold text-gray-900" numberOfLines={1}>{priceFrom(show, lang)}</Text>
          <Text className="text-xs text-gray-600" numberOfLines={1}>{!ko ? sellerText(show.seller, lang) : show.seller ? `${show.seller}에서 예매` : '예매처 확인 중'}</Text>
        </View>
        <View className="flex-1">{round.date < today ? <BigButton line disabled label={text.ended} onPress={() => undefined} /> : buy ? <BigButton label={SAY[lang].buy} onPress={() => void Linking.openURL(buy)} /> : <BigButton label={text.plan} onPress={() => onNavigate(showCoursePath(round.id))} />}</View>
      </View>
    </View>
  );
}

const Para = ({ head, children }: { head: string; children: string }) => (
  <View><Text className="text-[15px] font-bold leading-6 text-gray-900">{head}</Text><Text className="text-[14.5px] leading-6 text-gray-700">{children}</Text></View>
);

function WayThere({ venue, show, lang }: { venue?: Venue; show: Show; lang: Lang }) {
  const text = TEXT[lang];
  if (!venue) return <Note>{text.venueUnknown}</Note>;
  const station = stationLine(venue, lang);
  return (
    <View className="mt-4 gap-3.5">
      <Para head={venueText(show.venue, lang)}>{venue.address}</Para>
      <Para head={station.head}>{station.note}</Para>
      <BigButton line label={text.map} onPress={() => void Linking.openURL(directionsUrl({ title: venue.name, lat: venue.lat, lng: venue.lng }))} />
    </View>
  );
}

export const LastTrain = ({ lang = 'ko' }: { lang?: Lang }) => (
  <View className="rounded-2xl bg-gray-100 p-3.5">
    <Para head={TEXT[lang].lastTrain}>{TEXT[lang].lastTrainNote}</Para>
  </View>
);
const WayBack = ({ venue, lang }: { venue?: Venue; lang: Lang }) => {
  const station = venue && stationText(venue, lang);
  return (
    <View className="mt-4 gap-3.5">
      <Para head={station ? TEXT[lang].takeFrom(station) : TEXT[lang].wayHome}>{TEXT[lang].endUnknown}</Para>
      <LastTrain lang={lang} />
    </View>
  );
};
