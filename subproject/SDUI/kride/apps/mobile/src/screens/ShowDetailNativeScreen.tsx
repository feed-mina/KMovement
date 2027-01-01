import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { dday, koreaToday, monthLabel, priceFrom, priceRange, SOURCE_LABEL, weekday, type Show } from '../concerts/concerts';
import { coverColors } from '../concerts/covers';
import PackList from '../concerts/PackList';
import SaveButton from '../concerts/SaveButton';
import { useShow, useSpots } from '../concerts/showData';
import { actLine, BigButton, CoverBox, DdayChip, Note, PlaceRow, PosterName, PosterNumber } from '../concerts/ShowParts';
import { directionsUrl, type Venue } from '../concerts/venues';

const TABS = [['about', '개요'], ['go', '가는 길'], ['back', '돌아오는 길'], ['pack', '준비']] as const;
type Tab = (typeof TABS)[number][0];
const NEAR_KM = 3;
const shortDay = (date: string) => `${monthLabel(date)} ${Number(date.slice(8))}일`;
export const showCoursePath = (eventId: number) => `/SHOW_COURSE?eventId=${eventId}`;
type Props = { apiBase: string; eventId?: number; onNavigate: (path: string, replace?: boolean) => void; onBack: () => void; onAbroad: () => void };

/** 공연 상세 (웹 components/concerts/ShowDetailScreen.tsx 와 같다). 한국 공연이 아니면 onAbroad 로 원래 상세 화면에 맡긴다. */
export default function ShowDetailNativeScreen({ apiBase, eventId, onNavigate, onBack, onAbroad }: Props) {
  const { status, show, today, retry } = useShow(apiBase, eventId);
  useEffect(() => { if (status === 'abroad') onAbroad(); }, [status, onAbroad]);
  if (!show || !eventId) {
    return (
      <ScrollView className="flex-1 bg-white" contentContainerClassName="px-5 pb-16 pt-16">
        {status === 'loading' || status === 'abroad' ? <ActivityIndicator className="mt-8" color="#e50914" accessibilityLabel="공연을 불러오는 중" /> : null}
        {status === 'missing' ? <Note action={<BigButton label="공연 목록 보기" onPress={() => onNavigate('/KPOP_EVENTS')} />}>공연을 찾을 수 없어요.</Note> : null}
        {status === 'error' ? <Note action={<BigButton label="다시 시도" onPress={retry} />}>공연을 불러오지 못했어요.</Note> : null}
      </ScrollView>
    );
  }
  return <Detail apiBase={apiBase} show={show} eventId={eventId} today={today ?? koreaToday()} onNavigate={onNavigate} onBack={onBack} />;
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

function Detail({ apiBase, show, eventId, today, onNavigate, onBack }: Omit<Props, 'onAbroad' | 'eventId'> & { show: Show; eventId: number; today: string }) {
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
            <Pressable accessibilityRole="button" accessibilityLabel="뒤로" className="min-h-11 min-w-11 justify-center" onPress={onBack}><Text className="text-2xl font-bold" style={{ color: on }}>‹</Text></Pressable>
            <SaveButton apiBase={apiBase} kind="events" id={eventId} onLogin={() => onNavigate(`/LOGIN_PAGE?returnTo=${encodeURIComponent(`/KPOP_EVENT_DETAIL?eventId=${eventId}`)}`)} />
          </View>
          <View className="mt-4 gap-2">
            <DdayChip artist={show.artist} label={dday(round.date, today)} />
            <PosterName show={show} artist={show.artist} header max={92} />
            <Text className="text-sm font-bold leading-5" style={{ color: on }}>{[actLine(show), show.title].filter(Boolean).join(' · ')}</Text>
          </View>
        </CoverBox>
        <View className="mt-3.5 flex-row flex-wrap gap-2">
          {show.rounds.map((item) => {
            const picked = item.id === round.id;
            return (
              <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`${shortDay(item.date)} ${weekday(item.date)}요일 ${item.time ?? '시간 확인 중'}`} accessibilityState={{ selected: picked }} className={`min-h-14 min-w-[47%] flex-row items-center gap-3 rounded-2xl bg-white px-3.5 py-2 ${picked ? 'border-2 border-gray-900' : 'border border-gray-300'}`} onPress={() => { if (!picked) onNavigate(`/KPOP_EVENT_DETAIL?eventId=${item.id}`, true); }}>
                <PosterNumber size={34}>{String(Number(item.date.slice(8)))}</PosterNumber>
                <View>
                  <Text className="text-[15px] font-bold text-gray-900">{item.time ?? '시간 확인 중'}</Text>
                  <Text className="text-[13px] text-gray-600">{`${monthLabel(item.date)} ${weekday(item.date)}`}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
        <View className="mt-2">
          <Fact name="장소"><Text className="text-[14.5px] leading-6 text-gray-700"><Text className="font-bold text-gray-900">{show.venue || '확인 중'}</Text>{` ${venue ? venue.address.split(' ').slice(0, 2).join(' ') : show.region}`}</Text></Fact>
          <Fact name="가격"><Text className="text-[14.5px] leading-6 text-gray-700"><Text className="font-bold text-gray-900">{priceRange(show)}</Text>{show.age ? ` ${show.age}` : ''}</Text></Fact>
          <Fact name="예매">
            <Text className="text-[14.5px] font-bold leading-6 text-gray-900">{show.seller ?? '확인 중'}</Text>
            <View className="flex-row flex-wrap">
              {show.ticketUrl ? <LinkText label="예매처 열기 ↗" url={show.ticketUrl} /> : null}
              {show.globalUrl ? <LinkText label="해외 팬용 ↗" url={show.globalUrl} /> : null}
            </View>
          </Fact>
          {show.opens.map((open) => <Fact key={open.label + open.date} name="예매 열림"><Text className="text-[14.5px] leading-6 text-gray-700"><Text className="font-bold text-gray-900">{open.label}</Text>{` ${shortDay(open.date)} ${weekday(open.date)}요일 ${open.time}`}</Text></Fact>)}
        </View>
        <View className="mt-1 min-h-11 flex-row items-center justify-between gap-2">
          <Text className={`flex-1 text-[13.5px] font-semibold ${!show.source || show.source === 'reference' ? 'text-[#8a4b00]' : 'text-[#166534]'}`}>{show.source ? `${show.source === 'reference' ? '' : '✓ '}${SOURCE_LABEL.ko[show.source]}에서 확인${show.checkedOn ? `, ${show.checkedOn.slice(0, 4)}년 ${shortDay(show.checkedOn)}` : ''}` : '확인한 곳을 아직 적지 못했어요.'}</Text>
          {show.sourceUrl ? <LinkText label="출처" url={show.sourceUrl} /> : null}
        </View>
        <View accessibilityRole="tablist" className="mt-1 flex-row gap-5 border-b border-gray-300">
          {TABS.map(([key, label]) => (
            <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected: tab === key }} className={`min-h-12 justify-center ${tab === key ? '-mb-px border-b-2 border-gray-900' : ''}`} onPress={() => setTab(key)}>
              <Text className={`text-[15px] ${tab === key ? 'font-bold text-gray-900' : 'font-semibold text-gray-500'}`}>{label}</Text>
            </Pressable>
          ))}
        </View>
        {tab === 'about' ? (
          !venue ? <Note>공연장 위치를 아직 확인하지 못해서 가까운 장소를 보여 드리지 못해요.</Note> : (
            <>
              <Text accessibilityRole="header" className="mb-1 mt-4 text-base font-extrabold text-gray-900">{`${NEAR_KM}km 안 K-POP 장소`}{status === 'ready' ? <Text className="text-kride">{` ${near.length}곳`}</Text> : null}</Text>
              {status === 'loading' ? <ActivityIndicator className="my-4" color="#e50914" accessibilityLabel="가까운 장소를 찾는 중" /> : null}
              {status === 'error' ? <Note action={<BigButton label="장소 다시 불러오기" onPress={retry} />}>장소를 불러오지 못했어요.</Note> : null}
              {status === 'ready' && near.length === 0 ? <Note>{`${NEAR_KM}km 안에는 모아 둔 장소가 아직 없어요.`}</Note> : null}
              {near.slice(0, 5).map((spot) => <PlaceRow key={spot.id} title={spot.title} note={[spot.artist, spot.km < 0.1 ? '바로 근처' : `약 ${spot.km.toFixed(1)}km`].filter(Boolean).join(' · ')} status={spot.status} />)}
            </>
          )
        ) : null}
        {tab === 'go' ? <WayThere venue={venue} show={show} /> : null}
        {tab === 'back' ? <WayBack venue={venue} /> : null}
        {tab === 'pack' ? <PackList eventId={show.id} /> : null}
      </ScrollView>
      <View className="flex-row items-center gap-3.5 border-t border-gray-200 bg-white px-5 py-3">
        <View className="max-w-[42%]">
          <Text className="text-base font-bold text-gray-900" numberOfLines={1}>{priceFrom(show)}</Text>
          <Text className="text-xs text-gray-600" numberOfLines={1}>{show.seller ? `${show.seller}에서 예매` : '예매처 확인 중'}</Text>
        </View>
        <View className="flex-1">{round.date < today ? <BigButton line disabled label="끝난 공연이에요" onPress={() => undefined} /> : <BigButton label="이 공연으로 코스 만들기" onPress={() => onNavigate(showCoursePath(round.id))} />}</View>
      </View>
    </View>
  );
}

const Para = ({ head, children }: { head: string; children: string }) => (
  <View><Text className="text-[15px] font-bold leading-6 text-gray-900">{head}</Text><Text className="text-[14.5px] leading-6 text-gray-700">{children}</Text></View>
);

function WayThere({ venue, show }: { venue?: Venue; show: Show }) {
  if (!venue) return <Note>공연장 위치를 아직 확인하지 못했어요. 예매처 안내를 봐 주세요.</Note>;
  return (
    <View className="mt-4 gap-3.5">
      <Para head={show.venue}>{venue.address}</Para>
      <Para head={venue.station ? `가까운 역: ${venue.station}` : '가까운 역이 없어요'}>{venue.station ? venue.walk ?? '어느 출구인지는 지도에서 확인해 주세요.' : '공항버스나 셔틀버스를 먼저 알아보세요.'}</Para>
      <BigButton line label="카카오맵으로 길찾기" onPress={() => void Linking.openURL(directionsUrl({ title: venue.name, lat: venue.lat, lng: venue.lng }))} />
    </View>
  );
}

export const LastTrain = () => (
  <View className="rounded-2xl bg-gray-100 p-3.5">
    <Para head="막차 정보 없음">막차 시간은 아직 모아 둔 자료가 없어요. 나가기 전에 지도 앱이나 역 안내에서 꼭 확인해 주세요.</Para>
  </View>
);
const WayBack = ({ venue }: { venue?: Venue }) => (
  <View className="mt-4 gap-3.5">
    <Para head={venue?.station ? `${venue.station}에서 타요` : '돌아가는 길'}>공연이 끝나는 시간은 공지에 없어서 적지 않았어요. 사람이 몰려 역까지 평소보다 오래 걸려요.</Para>
    <LastTrain />
  </View>
);
