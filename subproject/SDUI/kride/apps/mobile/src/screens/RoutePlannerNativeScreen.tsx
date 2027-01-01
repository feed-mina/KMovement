import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSessionStore } from '@kride/core';
import CourseResult from '../course/CourseResult';
import SavedCourseSection from '../course/SavedCourseSection';
import {
  AiCourseError,
  DURATIONS,
  LOCALES,
  MAX_BUDGET,
  PURPOSES,
  needsConsent,
  requestAiCourse,
  type AiConditions,
  type AiProblem,
} from '../course/aiCourse';
import { fetchHolyArtists, fetchTourCourse, type HolyArtist, type HolyNotice } from '../course/courseApi';
import { aiStops, courseDays, tourStops, type CourseStop } from '../course/courseStops';
import { upcomingDates } from '../course/dates';
import { Button, Choice, ChoiceRow, Panel } from '../course/ui';
import { TRAVEL_AREAS } from '../travelAreas';

type Mode = 'tour' | 'saved' | 'ai';
const HOLY_PURPOSE = PURPOSES[0];
const MODES: Array<{ id: Mode; label: string; note: string }> = [
  { id: 'tour', label: '기본 코스', note: '고른 지역의 맛집을 가까운 순서로 이어요. 성지순례를 고르면 성지를 이어요. 기간은 AI 코스에만 써요.' },
  { id: 'saved', label: '저장한 장소', note: '탐색에서 ♥ 저장한 장소를 가까운 순서로 잇고 운영시간을 확인해요.' },
  { id: 'ai', label: 'AI 코스', note: '날짜와 예산까지 고르면 AI가 시간대별로 골라 줘요. 로그인이 필요해요.' },
];
export const resolveMode = (value?: string | null): Mode => (value === 'saved' || value === 'ai' ? value : 'tour');

type Tour = { status: 'loading' } | { status: 'error' } | { status: 'ready'; stops: CourseStop[]; fallback: boolean; notice?: HolyNotice };
type Ai =
  | { status: 'idle' | 'loading' }
  | { status: 'error'; problem: AiProblem }
  | { status: 'ready'; stops: CourseStop[]; summary: string; notice: string };

/** Conditions kept while the person is away signing in; the screen is a new one when they come back. */
let keptConditions: AiConditions | null = null;

const AI_TIMEOUT_MS = 120_000; // the course server may take close to two minutes
const digits = (value: string) => Math.min(MAX_BUDGET, Number(value.replace(/\D/g, '')) || 0);
const won = (value: number) => `${value.toLocaleString('ko-KR')}원`;

type Props = { apiBase: string; initialMode?: string; onNavigate: (path: string) => void };

/**
 * ROUTE_PLANNER (코스 만들기 tab), the app's version of the web's RouteScreen:
 * one page of conditions and three ways to a course. Directions open Kakao Map;
 * the web's own road planner stays on the web.
 */
export default function RoutePlannerNativeScreen({ apiBase, initialMode, onNavigate }: Props) {
  const isLoggedIn = useSessionStore((state) => state.isLoggedIn);
  const dates = useMemo(() => upcomingDates(), []);
  const [kept] = useState(() => {
    const value = keptConditions;
    keptConditions = null;
    return value;
  });
  const [mode, setMode] = useState<Mode>(kept ? 'ai' : resolveMode(initialMode));
  const [conditions, setConditions] = useState<AiConditions>(
    () => kept ?? {
      region: '서울', purpose: PURPOSES[0], duration: DURATIONS[0], visitDate: dates[0].value,
      budgetMin: 0, budgetMax: 2_000_000, locale: 'ko', consent: false,
    },
  );
  const { region, purpose, duration, visitDate, budgetMin, budgetMax, locale, consent } = conditions;

  const [tour, setTour] = useState<Tour>({ status: 'loading' });
  const [tourTry, setTourTry] = useState(0);
  const tourFor = useRef('');
  const holyCourse = purpose === HOLY_PURPOSE;
  const [artists, setArtists] = useState<HolyArtist[]>([]);
  const [artist, setArtist] = useState<number | null>(null);
  const wantsArtists = mode === 'tour' && holyCourse;
  useEffect(() => {
    if (!wantsArtists) return undefined;
    let active = true;
    // The course works without the artist list, so a failure here shows nothing.
    fetchHolyArtists(apiBase).then((list) => active && setArtists(list)).catch(() => undefined);
    return () => {
      active = false;
    };
  }, [apiBase, wantsArtists]);
  useEffect(() => {
    // Coming back from another mode keeps the course that is already there.
    const asked = `${holyCourse ? `${region}|성지|${artist ?? ''}` : region}|${duration}`;
    if (mode !== 'tour' || tourFor.current === asked) return undefined;
    let active = true;
    setTour({ status: 'loading' });
    fetchTourCourse(apiBase, region, holyCourse ? { artist } : undefined)
      .then(({ rows, fallback, notice }) => {
        const stops = tourStops(rows, courseDays(duration));
        if (!active) return;
        tourFor.current = stops.length > 0 ? asked : '';
        setTour(stops.length > 0 ? { status: 'ready', stops, fallback, notice } : { status: 'error' });
      })
      .catch(() => {
        if (active) setTour({ status: 'error' });
      });
    return () => {
      active = false;
    };
  }, [apiBase, mode, region, tourTry, holyCourse, artist, duration]);

  const [ai, setAi] = useState<Ai>({ status: 'idle' });
  const aiRequest = useRef<AbortController | null>(null);
  useEffect(() => () => aiRequest.current?.abort(), []);
  const aiBusy = ai.status === 'loading';

  /** A course belongs to the conditions it was made with, so changing one takes the old course away. */
  const change = (part: Partial<AiConditions>) => {
    setConditions((current) => ({ ...current, ...part }));
    setAi({ status: 'idle' });
  };

  const login = (from: Mode) => {
    if (from === 'ai') keptConditions = conditions;
    onNavigate(`/LOGIN_PAGE?returnTo=${encodeURIComponent(`/ROUTE_PLANNER?from=${from}`)}`);
  };

  const makeAiCourse = async (request: AiConditions = conditions) => {
    if (aiRequest.current) return;
    if (!isLoggedIn) {
      login('ai');
      return;
    }
    const controller = new AbortController();
    aiRequest.current = controller;
    const timer = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);
    setAi({ status: 'loading' });
    try {
      const result = await requestAiCourse(apiBase, request, controller.signal);
      const stops = aiStops(result);
      if (stops.length === 0) {
        throw new AiCourseError({ title: '코스에 넣을 장소를 받지 못했어요', text: '한 번 더 받아 주세요.', next: 'retry' });
      }
      setAi({
        status: 'ready',
        stops,
        summary: typeof result.aiSummary === 'string' ? result.aiSummary : '',
        notice: typeof result.scopeNotice === 'string' ? result.scopeNotice : '',
      });
    } catch (error) {
      setAi({
        status: 'error',
        problem: error instanceof AiCourseError
          ? error.problem
          : { title: 'AI 코스를 불러오지 못했어요', text: '잠시 후 다시 시도해 주세요.', next: 'retry' },
      });
    } finally {
      clearTimeout(timer);
      aiRequest.current = null;
    }
  };

  const consentMissing = needsConsent(region) && !consent;
  const budgetWrong = budgetMin > budgetMax;
  const chosen = `${region} · ${purpose} · ${duration} · ${dates.find((item) => item.value === visitDate)?.label ?? visitDate}`;
  const aiForm = mode === 'ai' && ai.status !== 'ready';

  const problemButton = (problem: AiProblem) => {
    if (problem.next === 'login') return <Button label="로그인하기" onPress={() => login('ai')} />;
    if (problem.next === 'basic') return <Button label="기본 코스 보기" onPress={() => setMode('tour')} />;
    if (problem.next === 'retry') return <Button label="다시 시도" onPress={() => void makeAiCourse()} />;
    if (problem.next === 'consent') {
      return (
        <Button
          label="확인 필요 장소로 코스 받기"
          onPress={() => {
            const agreed = { ...conditions, consent: true };
            setConditions(agreed);
            void makeAiCourse(agreed);
          }}
        />
      );
    }
    return null; // The conditions are right above; there is nothing else to press.
  };

  return (
    <ScrollView className="flex-1 bg-[#fdfbf7]" contentContainerClassName="px-5 pb-16 pt-16" keyboardShouldPersistTaps="handled">
      <Text className="mb-4 text-2xl font-bold text-kride">KRIDE</Text>
      <Text className="text-sm font-bold text-[#8b0610]">코스 만들기</Text>
      <Text accessibilityRole="header" className="mt-1 text-3xl font-extrabold leading-10 text-gray-900">어떤 코스를 받을까요?</Text>

      <View className="mt-5 flex-row gap-2">
        {MODES.map((item) => {
          const on = mode === item.id;
          return (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              className={`min-h-14 flex-1 items-center justify-center rounded-xl border px-1 ${on ? 'border-kride bg-kride' : 'border-gray-300 bg-white'}`}
              onPress={() => setMode(item.id)}
            >
              <Text className={`text-center font-bold ${on ? 'text-white' : 'text-gray-800'}`}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text className="mt-3 text-sm leading-5 text-gray-700">{MODES.find((item) => item.id === mode)?.note}</Text>

      {mode === 'tour' || aiForm ? (
        <View>
          <ChoiceRow label="지역">
            {TRAVEL_AREAS.map((area) => (
              <Choice key={area.code} label={area.name} on={region === area.name} disabled={aiBusy} onPress={() => region !== area.name && change({ region: area.name })} />
            ))}
          </ChoiceRow>
          <ChoiceRow label="목적">
            {PURPOSES.map((item) => <Choice key={item} label={item} on={purpose === item} disabled={aiBusy} onPress={() => change({ purpose: item })} />)}
          </ChoiceRow>
          {mode === 'tour' && holyCourse && artists.length > 0 ? (
            <ChoiceRow label="아티스트">
              <Choice label="전체" on={artist === null} onPress={() => setArtist(null)} />
              {artists.map((item) => (
                <Choice key={item.artistId} label={`${item.name} ${item.poiCount}곳`} on={artist === item.artistId} onPress={() => setArtist(item.artistId)} />
              ))}
            </ChoiceRow>
          ) : null}
          <ChoiceRow label="기간">
            {DURATIONS.map((item) => <Choice key={item} label={item} on={duration === item} disabled={aiBusy} onPress={() => change({ duration: item })} />)}
          </ChoiceRow>
        </View>
      ) : null}

      {aiForm ? (
        <View>
          <ChoiceRow label="방문 날짜">
            {dates.map((item) => <Choice key={item.value} label={item.label} on={visitDate === item.value} disabled={aiBusy} onPress={() => change({ visitDate: item.value })} />)}
          </ChoiceRow>
          <ChoiceRow label="안내 언어">
            {LOCALES.map(([value, label]) => <Choice key={value} label={label} on={locale === value} disabled={aiBusy} onPress={() => change({ locale: value })} />)}
          </ChoiceRow>
          <Text className="mt-4 text-sm font-semibold text-gray-600">한 사람 방문비 (교통·숙박비 빼고)</Text>
          <View className="mt-2 flex-row items-center gap-2">
            {([['최소', budgetMin, 'budgetMin'], ['최대', budgetMax, 'budgetMax']] as const).map(([label, value, field]) => (
              <View key={field} className="flex-1 flex-row items-center rounded-xl border border-gray-300 bg-white px-3">
                <Text className="text-sm text-gray-600">{label}</Text>
                <TextInput
                  className="min-h-12 flex-1 text-right text-base text-gray-950"
                  value={value.toLocaleString('ko-KR')}
                  onChangeText={(text) => change({ [field]: digits(text) })}
                  editable={!aiBusy}
                  keyboardType="number-pad"
                  accessibilityLabel={`${label} 방문비`}
                />
                <Text className="pl-1 text-sm text-gray-600">원</Text>
              </View>
            ))}
          </View>
          {budgetWrong ? <Text accessibilityLiveRegion="polite" className="mt-2 text-sm font-semibold text-[#8b0610]">최소 방문비가 최대보다 커요.</Text> : null}

          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: consent, disabled: aiBusy }}
            accessibilityLabel="확인 필요 장소로 코스를 받는 데 동의"
            disabled={aiBusy}
            className="mt-5 flex-row gap-3 rounded-xl border border-gray-300 bg-white p-4"
            onPress={() => change({ consent: !consent })}
          >
            <View className={`h-6 w-6 items-center justify-center rounded border ${consent ? 'border-kride bg-kride' : 'border-gray-500 bg-white'}`}>
              {consent ? <Text className="text-sm font-bold text-white">✓</Text> : null}
            </View>
            <View className="flex-1 gap-1">
              <Text className="text-sm leading-5 text-gray-900">영업시간이나 방문비를 아직 확인하지 않은 장소로 코스를 받아도 괜찮아요.</Text>
              <Text className="text-xs leading-5 text-gray-600">
                {needsConsent(region) ? `${region}에는 확인을 마친 장소가 아직 없어서 꼭 필요해요.` : '확인된 장소만 원하면 비워 두세요. 장소가 부족하면 다시 여쭤볼게요.'}
              </Text>
            </View>
          </Pressable>

          {aiBusy ? (
            <View className="mt-6 items-center gap-3">
              <ActivityIndicator color="#e50914" />
              <Text accessibilityLiveRegion="polite" className="text-center text-sm leading-5 text-gray-700">
                {'AI가 코스를 짜고 있어요.\n길면 2분쯤 걸려요. 고른 조건은 그대로예요.'}
              </Text>
            </View>
          ) : (
            <View className="mt-5">
              <Button
                label={isLoggedIn ? '코스 만들기' : '로그인하고 코스 만들기'}
                accessibilityLabel={isLoggedIn ? 'AI 코스 만들기 시작' : undefined}
                disabled={isLoggedIn && (consentMissing || budgetWrong)}
                onPress={() => void makeAiCourse()}
              />
              {isLoggedIn && consentMissing ? <Text className="mt-2 text-sm text-gray-700">위 칸에 체크하면 만들 수 있어요.</Text> : null}
            </View>
          )}
          {ai.status === 'error' ? (
            <Panel title={ai.problem.title} text={ai.problem.text}>{problemButton(ai.problem)}</Panel>
          ) : null}
        </View>
      ) : null}

      {mode === 'ai' && ai.status === 'ready' ? (
        <View>
          <Panel title={chosen} text={`방문비 ${won(budgetMin)} ~ ${won(budgetMax)}`}>
            <Button quiet label="조건 바꾸기" onPress={() => setAi({ status: 'idle' })} />
          </Panel>
          <Panel
            title={ai.summary ? 'AI가 이렇게 골랐어요' : '이렇게 골랐어요'}
            text={ai.summary || '이번 코스는 AI 설명 없이, 조건에 맞고 그 시간에 문을 여는 곳으로 골랐어요.'}
          >
            {ai.notice ? <Text className="text-xs leading-5 text-gray-600">{ai.notice}</Text> : null}
          </Panel>
          <CourseResult stops={ai.stops} apiBase={apiBase} title={`${visitDate} ${region} AI 코스`} travelDate={visitDate} onNavigate={onNavigate} />
        </View>
      ) : null}

      {mode === 'tour' && tour.status === 'loading' ? (
        <View className="mt-8 items-center gap-3">
          <ActivityIndicator color="#e50914" />
          <Text accessibilityLiveRegion="polite" className="text-gray-700">{`${region} 장소를 불러오는 중…`}</Text>
        </View>
      ) : null}
      {mode === 'tour' && tour.status === 'error' ? (
        <Panel title="장소를 불러오지 못했어요" text="잠시 후 다시 시도하거나 다른 지역을 골라 주세요.">
          <Button label="다시 시도" onPress={() => setTourTry((n) => n + 1)} />
        </Panel>
      ) : null}
      {mode === 'tour' && tour.status === 'ready' ? (
        <View>
          {tour.fallback ? <Text className="mt-6 text-sm leading-5 text-gray-700">관광공사 맛집 자료를 받지 못해서, 이 지역의 성지 장소로 보여 드려요.</Text> : null}
          {tour.notice ? (
            <Text accessibilityLiveRegion="polite" className="mt-6 text-sm leading-5 text-gray-700">
              {tour.notice === 'no-artist-place'
                ? `${region}에는 ${artists.find((item) => item.artistId === artist)?.name ?? '고른 아티스트'} 장소가 아직 없어서, 이 지역의 다른 성지를 보여 드려요.`
                : `${region}에는 성지 장소가 아직 없어서, 이 지역 맛집으로 보여 드려요.`}
            </Text>
          ) : null}
          <CourseResult key={`${region}|${holyCourse}|${artist}`} stops={tour.stops} apiBase={apiBase} title={`${dates[0].value} ${region} 기본 코스`} travelDate={dates[0].value} onNavigate={onNavigate} />
        </View>
      ) : null}

      {mode === 'saved' ? <SavedCourseSection apiBase={apiBase} onNavigate={onNavigate} onLogin={() => login('saved')} /> : null}

      <Pressable
        accessibilityRole="button"
        className="mt-8 min-h-14 flex-row items-center justify-between gap-3 rounded-2xl border border-[#f5c2c5] bg-[#fff0f1] px-4 py-3"
        onPress={() => onNavigate('/KRIDE_INTRO1')}
      >
        <View className="flex-1">
          <Text className="font-bold text-[#8b0610]">취향부터 고르기</Text>
          <Text className="mt-1 text-xs leading-5 text-gray-700">좋아하는 아티스트까지 5단계로 골라 코스를 받아요</Text>
        </View>
        <Text className="text-lg text-[#8b0610]" accessibilityElementsHidden importantForAccessibility="no">→</Text>
      </Pressable>
    </ScrollView>
  );
}
