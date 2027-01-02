import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { fullDate, koreaToday, type Round, type Show } from '../concerts/concerts';
import { coverColors } from '../concerts/covers';
import { minutesOf, planShowDay, showStopId, timeOf, type Leg, type PlanStop, type Spot } from '../concerts/showCourse';
import { openHoursOn, readHours, useShow, useSpots } from '../concerts/showData';
import { actLine, BigButton, CoverBox, KopisSource, Note, PosterName, PosterNumber, StatusChip } from '../concerts/ShowParts';
import { TEXT } from '../concerts/showText';
import type { Venue } from '../concerts/venues';
import type { VisitHours } from '../course/savedCourse';
import { startTrip } from '../travel/tripStore';
import { LastTrain } from './ShowDetailNativeScreen';

const legText = (leg: Leg) => (leg.by === 'walk' ? `걸어서 약 ${leg.minutes}분` : `지하철·버스로 약 ${leg.minutes}분`);
const stopNote = (stop: PlanStop) => [stop.lunch && '점심', stop.spot.artist, stop.openUntil !== undefined && `${timeOf(stop.openUntil)}까지`].filter(Boolean).join(' · ');
type Props = { apiBase: string; eventId?: number; onNavigate: (path: string) => void; onBack: () => void };

/** 공연에서 거꾸로 짠 하루 (웹 components/concerts/ShowCourseScreen.tsx 와 같다). */
export default function ShowCourseNativeScreen({ apiBase, eventId, onNavigate, onBack }: Props) {
  const { status, show, today, retry } = useShow(apiBase, eventId);
  const spots = useSpots(apiBase, show);
  const round = show?.rounds.find((item) => item.id === eventId);
  const showAt = minutesOf(round?.time);
  const wait = (label: string) => <ActivityIndicator className="mt-8" color="#e50914" accessibilityLabel={label} />;
  const body = () => {
    if (status === 'loading') return wait('공연을 불러오는 중');
    if (status === 'error') return <Note action={<BigButton label="다시 시도" onPress={retry} />}>공연을 불러오지 못했어요.</Note>;
    if (!show || !round) return <Note action={<BigButton label="한국 공연 보기" onPress={() => onNavigate('/KPOP_EVENTS')} />}>이 공연으로는 코스를 만들 수 없어요. 한국 공연 목록에서 골라 주세요.</Note>;
    if (round.date < (today ?? koreaToday())) return <Note>이미 끝난 공연이에요.</Note>;
    if (showAt === undefined) return <Note>시작 시간이 아직 확인되지 않았어요. 확인되면 공연에서 거꾸로 하루를 짤 수 있어요.</Note>;
    if (!spots.venue) return <Note>공연장 위치를 아직 확인하지 못해서 코스를 만들 수 없어요.</Note>;
    if (spots.status === 'loading') return wait('공연장 둘레의 장소를 찾는 중');
    if (spots.status === 'error') return <Note action={<BigButton label="장소 다시 불러오기" onPress={spots.retry} />}>장소를 불러오지 못했어요.</Note>;
    return <Planner apiBase={apiBase} show={show} round={round} showAt={showAt} venue={spots.venue} spots={spots.spots} onNavigate={onNavigate} />;
  };
  return (
    <ScrollView className="flex-1 bg-white" contentContainerClassName="px-5 pb-10 pt-14">
      <Pressable accessibilityRole="button" accessibilityLabel="뒤로" className="min-h-12 flex-row items-center gap-2" onPress={onBack}>
        <Text className="text-2xl font-bold text-gray-900">‹</Text>
        <Text className="text-sm font-semibold text-gray-900">{round ? `${fullDate(round.date).slice(6)}, ${show?.region}` : '공연으로 돌아가기'}</Text>
      </Pressable>
      {body()}
    </ScrollView>
  );
}

const Stop = ({ time, title, note, children }: { time: string; title: string; note?: string; children?: ReactNode }) => (
  <View className="min-h-[70px] flex-row items-center gap-5">
    <View className="w-[62px] items-end"><PosterNumber size={27}>{time}</PosterNumber></View>
    <View className="flex-1 border-l border-dashed border-gray-300 py-2 pl-4">
      <Text className="text-base font-bold text-gray-900">{title}</Text>
      {note ? <Text className="text-[13px] leading-5 text-gray-600">{note}</Text> : null}
      {children ? <View className="mt-1.5 flex-row flex-wrap items-center gap-2">{children}</View> : null}
    </View>
  </View>
);

function Planner({ apiBase, show, round, showAt, venue, spots, onNavigate }: { apiBase: string; show: Show; round: Round; showAt: number; venue: Venue; spots: Spot[]; onNavigate: (path: string) => void }) {
  const [hours, setHours] = useState<Record<string, VisitHours> | null>(null);
  const [skip, setSkip] = useState<ReadonlySet<string>>(new Set());
  const [changing, setChanging] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    let active = true;
    const giveUp = setTimeout(() => { if (active) setHours((known) => known ?? {}); }, 8000);
    readHours(apiBase, spots).then((found) => { if (active) setHours(found); });
    return () => { active = false; clearTimeout(giveUp); };
  }, [apiBase, spots]);
  const plan = useMemo(() => planShowDay({ venue, showAt, spots, skip, hours: openHoursOn(hours ?? {}, round.date) }), [venue, showAt, spots, skip, hours, round.date]);
  if (hours === null) return <ActivityIndicator className="mt-8" color="#e50914" accessibilityLabel="여는 시간을 확인하는 중" />;
  const unsure = plan.stops.some((stop) => stop.spot.status !== 'verified' || stop.openUntil === undefined);
  const { on } = coverColors(show.artist);

  const save = async () => {
    const trip = await startTrip({
      title: `${show.name} 공연 날`, travelDate: round.date, source: 'route',
      places: [
        ...plan.stops.map(({ spot, start }) => ({ id: spot.id, title: spot.title, addr: spot.addr, lat: spot.lat, lng: spot.lng, areaCode: spot.areaCode, plannedTime: timeOf(start) })),
        { id: showStopId(round.id), title: `${show.name} 공연 · ${venue.name}`, addr: venue.address, lat: venue.lat, lng: venue.lng, areaCode: venue.areaCode, plannedTime: timeOf(showAt) },
      ],
    });
    if (trip) onNavigate('/TRIP_LIVE');
    else setMessage('저장하지 못했어요. 잠시 뒤에 다시 눌러 주세요.');
  };
  return (
    <>
      <Text accessibilityRole="header" className="mt-1 text-[26px] font-extrabold leading-9 text-gray-900">{`${timeOf(showAt)} 공연에서\n거꾸로 짠 하루`}</Text>
      {plan.stops.length === 0 ? <Note>{skip.size > 0 ? '바꿀 장소가 더 없어요. 처음부터 다시 골라 보세요.' : '이 시간 안에 들를 만한 장소를 둘레에서 찾지 못했어요. 공연만 저장해 두어도 돼요.'}</Note> : null}
      <View className="mt-4">
        {plan.stops.map((stop) => (
          <View key={stop.spot.id}>
            <Stop time={timeOf(stop.start)} title={stop.spot.title} note={stopNote(stop)}>
              <StatusChip status={stop.spot.status} />
              {changing ? <Pressable accessibilityRole="button" accessibilityLabel={`${stop.spot.title} 대신 다른 곳`} className="min-h-11 justify-center rounded-full border border-gray-400 px-4" onPress={() => setSkip(new Set([...skip, stop.spot.id]))}><Text className="text-sm font-semibold text-gray-900">다른 곳</Text></Pressable> : null}
            </Stop>
            <Text className="py-1 pl-[98px] text-[13px] text-gray-600">{legText(stop.leg)}</Text>
          </View>
        ))}
        <Stop time={timeOf(plan.arriveAt)} title={`${venue.name} 도착`} note="본인 확인과 입장 줄을 생각해 1시간 30분 먼저 가요" />
        <CoverBox artist={show.artist} className="my-2 min-h-[92px] flex-row items-center gap-5 rounded-2xl py-3 pr-3.5">
          <View className="w-[62px] items-end"><PosterNumber size={27} color={on}>{timeOf(showAt)}</PosterNumber></View>
          <View className="flex-1 gap-1.5"><PosterName show={show} artist={show.artist} inset={150} max={31} /><Text className="text-[13px] font-semibold" style={{ color: on }}>{[actLine(show), show.venue].filter(Boolean).join(' · ')}</Text></View>
        </CoverBox>
        <Stop time="→" title="돌아가는 길" note={venue.station ? `${venue.station}${venue.walk ? `, ${TEXT.ko.walk(venue.walk.exit, venue.walk.minutes)}` : ''}` : venue.stationUnknown ? '가까운 역을 지도에서 먼저 찾아봐 주세요' : '공항버스나 셔틀버스를 미리 확인하세요'} />
      </View>
      <View className="mt-2"><LastTrain /></View>
      <Text className="mt-4 text-[13px] leading-5 text-gray-600">{`이동 시간은 곧은 거리로 어림한 값이에요.${unsure ? ' 표시가 없거나 "확인 필요"인 곳은 가기 전에 여는지 확인해 주세요.' : ''}`}</Text>
      {message ? <Text accessibilityLiveRegion="polite" className="mt-2 text-sm font-semibold text-[#8b0610]">{message}</Text> : null}
      <View className="mt-4 flex-row gap-2.5">
        <View className="flex-1"><BigButton line label={changing ? '다 바꿨어요' : '장소 바꾸기'} disabled={!changing && plan.stops.length === 0 && skip.size === 0} onPress={() => { if (!changing && plan.stops.length === 0) setSkip(new Set()); setChanging(!changing); }} /></View>
        <View className="flex-[1.5]"><BigButton label="이대로 저장" onPress={() => void save()} /></View>
      </View>
      <KopisSource shows={[show]} />
    </>
  );
}
