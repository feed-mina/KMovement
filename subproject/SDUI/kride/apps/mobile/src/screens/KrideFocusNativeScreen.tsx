import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { authFetch, useOnboardingStore } from '@kride/core';
import KrideMap from '../components/KrideMap';
import NativeItineraryLoadingPanel from '../components/NativeItineraryLoadingPanel';
import { refusalCode } from '../course/aiCourse';
import BotCourse, { placeMapUrl, shortReason, type CoursePlace } from '../course/BotCourse';
import { hasPoint } from '../course/courseStops';
import { startTrip } from '../travel/tripStore';
import { placesOfCourse, todayInSeoul, type TripPlace } from '../travel/trips';

type MarkerData = { id?: string; lat: number; lng: number; name?: string };
type ChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  error?: boolean;
  /** Course stops (or recommended places) drawn as a numbered list under the answer, like the web's ItineraryCard. */
  places?: CoursePlace[];
  /** The server's caution line, shown small under the list. */
  notice?: string;
  /** The server needs the user's OK to fall back to general places; resend this message with consent. */
  consentFor?: string;
  /** Words on that consent button. */
  consentLabel?: string;
  /** The course of the 5 steps needs that OK; the button makes the course again with it. */
  courseConsent?: boolean;
  /** Where the person can fix what stopped the course. */
  link?: { label: string; path: string };
};
type ChatPayload = {
  intent?: string;
  reply?: string;
  recommendationText?: string;
  pois?: Array<Record<string, unknown>>;
  itinerary?: Record<string, any>;
  status?: string;
};

/** The course on the screen: its places, and what the bot says about it. */
type ShownCourse = { places: CoursePlace[]; summary?: string; notice?: string; days: number; trip: TripPlace[] };

type Props = {
  apiBase: string;
  onBack?: () => void;
  /** Opens another screen; without it the course has no "여행 시작하기" button. */
  onNavigate?: (path: string) => void;
  autoGenerate?: boolean;
};

const SUGGESTIONS = [
  '서울 하루 코스 추천',
  '강남 데이트 코스 짜줘',
  '사진 명소 중심으로 추천해줘',
];

// The web's /api/kride/chat accepts only these two; a free question is answered as a recommendation.
const classifyIntent = (message: string) => (/일정|코스|여행 계획/.test(message) ? 'itinerary' : 'recommend');

const DURATION_LABEL: Record<string, string> = { day: '당일치기', onenight: '1박2일', twonight: '2박3일' };

/** Today in Seoul as YYYY-MM-DD; the course server needs a visit date. */
export const seoulToday = (now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

/** Same request the web's course screen sends (lib/kride/itineraryRequest.ts). */
export const buildNativeItineraryRequest = (input: {
  duration: string | null;
  artists: Array<{ id: number; name: string }>;
  regions: Array<{ name: string }>;
  purposes: string[];
  budget: { min: number; max: number };
  visitDate?: string;
  consent?: boolean;
}) => ({
  duration: DURATION_LABEL[input.duration ?? 'day'] ?? '당일치기',
  artists: input.artists.map((a) => a.name),
  artistIds: input.artists.map((a) => a.id).filter((id) => Number.isSafeInteger(id) && id > 0),
  regions: input.regions.map((r) => r.name),
  purposes: input.purposes,
  budget: { min: Math.round(input.budget.min), max: Math.round(input.budget.max) },
  visitDate: input.visitDate ?? seoulToday(),
  responseLocale: 'ko' as const,
  acknowledgeUnverifiedConditions: input.consent === true,
});

/** Plain Korean for the course server's refusals, close to the web's itineraryErrorMessage. */
export const itineraryFailureText = (status: number, code?: string) => {
  if (status === 401) return '로그인하면 AI 코스를 만들 수 있어요. 마이 탭에서 로그인해 주세요.';
  if (status === 403) return '지금은 허용된 시험 계정만 AI 코스를 쓸 수 있어요.';
  if (status === 429) return '오늘 쓸 수 있는 추천 횟수를 다 썼어요. 잠시 후 다시 시도해 주세요.';
  if (status === 422 && code === 'unsupported_conditions') return '지역은 한 곳만 골라 주세요. 기간은 당일치기·1박2일·2박3일 중에서 골라요.';
  if (status === 422 && code === 'consent_required') return '조건을 확인한 장소가 부족해요. 영업시간을 아직 확인하지 않은 장소까지 쓰면 코스를 받을 수 있어요. 가기 전에 영업 여부를 꼭 확인해 주세요.';
  if (status === 422) return '여행 조건을 다시 골라 주세요.';
  return '코스를 바로 만들지 못했어요. 여행봇에서 다시 요청할 수 있어요.';
};

/** Why the server refused. An answer that cannot be read leaves a line in the phone's log, as the screen can only say "try again". */
const readProblem = async (response: Response) => {
  try {
    return await response.json();
  } catch (error) {
    console.warn(`refusal ${response.status} could not be read: ${String(error)}`);
    return null;
  }
};

/** The button under a refused course, so the message never is the end of the road. */
const failureLink = (status: number): ChatMessage['link'] => {
  if (status === 401) return { label: '로그인하기', path: `/LOGIN_PAGE?returnTo=${encodeURIComponent('/KRIDE_FOCUS')}` };
  if (status === 422) return { label: '조건 다시 고르기', path: '/ROUTE_PLANNER?from=ai' };
  // Other conditions would not help; the 기본 코스 needs no AI.
  return { label: '기본 코스 보기', path: '/ROUTE_PLANNER' };
};

class HttpFailure extends Error {
  constructor(public status: number, public code?: string, public problem?: unknown) {
    super(`HTTP ${status}`);
  }
}

const normalizeMarker = (value: Record<string, any>, index: number): MarkerData | null => {
  const lat = Number(value.lat ?? value.latitude);
  const lng = Number(value.lng ?? value.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return {
    id: String(value.id ?? `marker-${index}`),
    lat,
    lng,
    name: String(value.name ?? value.title ?? ''),
  };
};

export const extractChatMarkers = (payload: ChatPayload): MarkerData[] => {
  const itinerary = payload.itinerary ?? {};
  const explicit = itinerary.mapData?.markers ?? itinerary.markers;
  const candidates: Array<Record<string, any>> = Array.isArray(explicit)
    ? explicit
    : Array.isArray(payload.pois)
      ? payload.pois
      : [];

  if (candidates.length > 0) {
    return candidates.map(normalizeMarker).filter((marker): marker is MarkerData => Boolean(marker));
  }

  const days = Array.isArray(itinerary.days)
    ? itinerary.days
    : Array.isArray(itinerary.itinerary)
      ? itinerary.itinerary
      : [];
  const places = days.flatMap((day: any) => [
    ...(day?.morning?.places ?? []),
    ...(day?.afternoon?.places ?? []),
    ...(day?.places ?? []),
  ]);
  return places.map(normalizeMarker).filter((marker: MarkerData | null): marker is MarkerData => Boolean(marker));
};

const SLOT_LABEL: Record<string, string> = { morning: '오전', afternoon: '오후', evening: '저녁' };
const MESSAGE_PURPOSES = ['데이트', '맛집', '카페', '야경', '힐링', '자연', '문화', '역사', '쇼핑', '촬영지', '관광지', '사진'];
const EMPTY_REASON: Record<string, string> = {
  budget_no_combination: '예산 안에서 맞는 장소 조합이 없었어요.',
  no_open_slot: '오늘 문을 여는 확인된 장소가 부족했어요.',
  no_verified_candidates: '조건에 맞는 확인된 장소가 아직 부족해요.',
  catalog_changed: '장소 정보가 바뀌어 코스를 다시 만들어야 해요.',
};

// Empty because only places with confirmed hours and prices count. The server also holds thousands
// of places with public-data hours (not yet confirmed); it uses them only after the user agrees,
// the same 확인 칸 the web's course page has. These reasons are the ones that agreement can fix.
const CONSENT_CAN_HELP = new Set(['no_verified_candidates', 'no_open_slot']);
export const UNVERIFIED_CONSENT_LABEL = '확인 필요 장소로 코스 받기';

const daysOf = (itinerary: Record<string, any> | undefined): any[] => {
  if (!itinerary) return [];
  if (Array.isArray(itinerary.days)) return itinerary.days;
  if (Array.isArray(itinerary.itinerary)) return itinerary.itinerary;
  return [];
};

const placeText = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : undefined);
const placeCoord = (value: unknown) => {
  const number = Number(value);
  return value !== null && value !== undefined && value !== '' && Number.isFinite(number) ? number : undefined;
};

/** Course stops in visiting order: day, then 오전·오후·저녁 (the CPU course shape). */
export const extractCoursePlaces = (itinerary: Record<string, any> | undefined): CoursePlace[] => {
  const days = daysOf(itinerary);
  return days.flatMap((day: any, dayIndex: number) => (['morning', 'afternoon', 'evening'] as const).flatMap((slot) => (
    (Array.isArray(day?.[slot]?.places) ? day[slot].places : []).map((place: any) => {
      const time = placeText(place?.visitTime);
      const prefix = days.length > 1 ? `${day?.day ?? dayIndex + 1}일차 ` : '';
      const aiReason = placeText(place?.aiReason);
      const selectionReason = placeText(place?.selectionReason);
      return {
        name: placeText(place?.name) ?? placeText(place?.title) ?? '코스 장소',
        label: `${prefix}${SLOT_LABEL[slot]}${time ? ` ${time}` : ''}`,
        description: aiReason ?? (selectionReason ? shortReason(selectionReason) : placeText(place?.address)),
        byAi: Boolean(aiReason),
        unverified: place?.visitStatus === 'unverified',
        reason: aiReason ?? selectionReason
          ?? (typeof place?.reason === 'string' ? placeText(place.reason) : undefined),
        lat: placeCoord(place?.lat ?? place?.latitude),
        lng: placeCoord(place?.lng ?? place?.lon ?? place?.longitude),
      };
    })
  ))).concat(days.flatMap((day: any) => (Array.isArray(day?.places) ? day.places : []).map((place: any) => ({
    name: placeText(place?.name) ?? '코스 장소',
    label: '',
    lat: placeCoord(place?.lat),
    lng: placeCoord(place?.lng ?? place?.lon),
  }))));
};

/** What the course view shows, or null when the answer holds no place the map can draw. */
export const courseToShow = (itinerary: Record<string, any> | undefined, consented: boolean): ShownCourse | null => {
  const places = extractCoursePlaces(itinerary).map((place) => ({ ...place, unverified: place.unverified || consented }));
  if (!places.some(hasPoint)) return null;
  return {
    places,
    summary: placeText(itinerary?.aiSummary),
    notice: placeText(itinerary?.scopeNotice),
    days: daysOf(itinerary).length,
    trip: placesOfCourse(daysOf(itinerary)),
  };
};

/**
 * What the travel bot says back. The CPU puts only its caution line in reply; the
 * course itself is in itinerary, so the app shows the stops (as the web's ItineraryCard does)
 * instead of the caution line alone.
 */
export const chatAnswer = (
  payload: ChatPayload,
  ask?: { text: string; consented: boolean },
): Omit<ChatMessage, 'id' | 'role'> => {
  const itinerary = payload.itinerary;
  const reply = placeText(payload.reply) ?? placeText(payload.recommendationText);
  const course = extractCoursePlaces(itinerary);
  if (course.length > 0) {
    return {
      text: placeText(itinerary?.aiSummary)
        ?? `코스를 만들었어요. ${course.length}곳을 지도에 번호로 표시하고 아래에 순서대로 적었어요.`,
      places: course,
      notice: placeText(itinerary?.scopeNotice) ?? reply,
    };
  }
  const pois = Array.isArray(payload.pois) ? payload.pois : [];
  if (pois.length > 0) {
    return {
      text: `추천 장소 ${pois.length}곳을 찾았어요. 지도에 번호로 표시했어요.`,
      places: pois.map((poi: any) => ({
        name: placeText(poi?.name) ?? placeText(poi?.title) ?? '추천 장소',
        label: placeText(poi?.address) ?? '',
        lat: placeCoord(poi?.lat ?? poi?.latitude),
        lng: placeCoord(poi?.lng ?? poi?.lon ?? poi?.longitude),
      })),
      notice: reply,
    };
  }
  if (itinerary || payload.intent === 'itinerary') {
    const reason = String(itinerary?.reasonCode ?? '');
    if (ask && !ask.consented && CONSENT_CAN_HELP.has(reason)) {
      return {
        text: '영업시간과 방문비를 확인한 장소가 아직 없어서 코스를 못 만들었어요. 공공데이터 영업시간을 기준으로 한 장소로는 코스를 받을 수 있어요. 받은 뒤 방문 전에 영업 여부를 꼭 확인해 주세요.',
        consentFor: ask.text,
        consentLabel: UNVERIFIED_CONSENT_LABEL,
      };
    }
    const why = EMPTY_REASON[reason];
    return { text: `코스를 못 찾았어요. ${why ? `${why} ` : ''}조건을 바꿔 다시 물어봐 주세요.`, error: true };
  }
  return { text: reply ?? '추천 결과를 지도에 반영했어요.' };
};

/**
 * The chat server answers only for 서울 당일치기 (anything else is refused with 422),
 * so the chat always asks within that scope, as the suggestion chips do.
 * Purposes named in the message are added, as the web's chat does.
 */
export const buildChatRequest = (
  text: string,
  context: {
    artists: string[];
    artistIds: number[];
    purposes: string[];
    budget: [number, number];
  },
  acknowledgeUnverifiedConditions = false,
) => {
  const artistIds = context.artistIds.filter((id) => Number.isSafeInteger(id) && id > 0);
  return {
    message: text,
    intent: classifyIntent(text),
    // The course server checks names against ids one by one, so send names only when every id is usable.
    artists: artistIds.length === context.artists.length ? context.artists : [],
    artistIds: artistIds.length === context.artists.length ? artistIds : [],
    regions: ['서울'],
    duration: 1,
    purposes: Array.from(new Set([...MESSAGE_PURPOSES.filter((word) => text.includes(word)), ...context.purposes])),
    budget: [Math.round(context.budget[0]), Math.round(context.budget[1])],
    visitDate: seoulToday(),
    acknowledgeUnverifiedConditions,
  };
};

/** Plain Korean for a refused chat question. */
export const chatFailureText = (status: number, problem?: any) => {
  if (status === 401) return '로그인하면 여행봇과 이야기할 수 있어요. 마이 탭에서 로그인해 주세요.';
  if (status === 403) return '지금은 허용된 시험 계정만 여행봇을 쓸 수 있어요.';
  if (status === 429) return '오늘 쓸 수 있는 추천 횟수를 다 썼어요. 잠시 후 다시 시도해 주세요.';
  if (status === 504) return '응답이 늦어 요청을 멈췄어요. 잠시 후 다시 시도해 주세요.';
  const detail = problem?.detail;
  const serverText = placeText(detail?.message) ?? placeText(detail) ?? placeText(problem?.error);
  if (status === 422 && serverText) return serverText;
  return '여행봇 연결이 원활하지 않아요. 잠시 후 다시 시도해 주세요.';
};

const messageId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export default function KrideFocusNativeScreen({ apiBase, onBack, onNavigate, autoGenerate = true }: Props) {
  const duration = useOnboardingStore((state) => state.duration);
  const selectedArtists = useOnboardingStore((state) => state.selectedArtists);
  const selectedRegions = useOnboardingStore((state) => state.selectedRegions);
  const purposes = useOnboardingStore((state) => state.purposes);
  const budget = useOnboardingStore((state) => state.budget);
  const hasPreferences = Boolean(
    duration || selectedArtists.length > 0 || selectedRegions.length > 0 || purposes.length > 0,
  );
  const [chatOpen, setChatOpen] = useState(true);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [markers, setMarkers] = useState<MarkerData[]>([]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isItineraryLoading, setIsItineraryLoading] = useState(autoGenerate && hasPreferences);
  const [itineraryError, setItineraryError] = useState<string | null>(null);
  // The person agreed to places with unconfirmed hours for the course of the 5 steps.
  const [courseConsent, setCourseConsent] = useState(false);
  // What the map badge says after a chat answer that drew nothing.
  const [mapNote, setMapNote] = useState<string | null>(null);
  // The course on the screen now; recommended places are not a course, so they clear it.
  const [course, setCourse] = useState<ShownCourse | null>(null);
  // A course takes the whole screen; the chat comes back when the person asks for a change.
  const [asking, setAsking] = useState(false);
  const [tripState, setTripState] = useState<'idle' | 'starting' | 'failed'>('idle');
  const chatAbortRef = useRef<AbortController | null>(null);
  const itineraryAbortRef = useRef<AbortController | null>(null);

  useEffect(() => () => {
    chatAbortRef.current?.abort();
    itineraryAbortRef.current?.abort();
  }, []);

  const requestContext = useMemo(() => ({
    artists: selectedArtists.map((artist) => artist.name),
    artistIds: selectedArtists.map((artist) => artist.id),
    purposes,
    budget: [budget.min, budget.max] as [number, number],
  }), [budget.max, budget.min, purposes, selectedArtists]);

  useEffect(() => {
    if (!autoGenerate || !hasPreferences) return;

    const controller = new AbortController();
    itineraryAbortRef.current = controller;
    let disposed = false;
    const timeout = setTimeout(() => controller.abort(), 120_000);

    /** The badge on the map says it in a few words; the bot says the rest, with a button to go on. */
    const explain = (badge: string, message: Omit<ChatMessage, 'id' | 'role'>) => {
      setItineraryError(badge);
      setMessages((current) => [...current, { id: messageId(), role: 'assistant', ...message }]);
    };
    const askConsent = () => explain('확인된 장소 부족', {
      text: itineraryFailureText(422, 'consent_required'),
      courseConsent: true,
      consentLabel: UNVERIFIED_CONSENT_LABEL,
    });

    const generate = async () => {
      setIsItineraryLoading(true);
      setItineraryError(null);
      try {
        // The web's course address. The old /kride-api/recommend/itinerary is not
        // served by the Hostinger CPU server (404), so the app never got a course.
        const response = await authFetch(`${apiBase}/api/kride/recommend/itinerary`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(buildNativeItineraryRequest({
            duration,
            artists: selectedArtists,
            regions: selectedRegions,
            purposes,
            budget,
            consent: courseConsent,
          })),
          signal: controller.signal,
        });
        if (!response.ok) {
          const problem = await readProblem(response);
          throw new HttpFailure(response.status, refusalCode(problem?.detail));
        }

        const json = await response.json();
        const payload = json?.data ?? json;
        const nextMarkers = extractChatMarkers({
          pois: payload?.pois ?? payload?.source_pois,
          itinerary: {
            days: payload?.itinerary,
            mapData: payload?.mapData,
            markers: payload?.markers,
          },
        });
        const itinerary = { ...payload, days: payload?.itinerary };
        const shown = courseToShow(itinerary, courseConsent);
        if (!disposed && (shown || nextMarkers.length > 0)) {
          setMarkers(shown ? shown.places.filter(hasPoint) : nextMarkers);
          setCourse(shown);
          setAsking(false);
          // The question that led here is answered; left in the chat it read as if no course came.
          setMessages((current) => [
            ...current.filter((message) => !message.courseConsent),
            ...(shown ? [{ id: messageId(), role: 'assistant' as const, ...chatAnswer({ itinerary }) }] : []),
          ]);
        }
        // An empty course used to leave the badge on "추천 동선 준비 중" for good.
        if (!disposed && !shown && nextMarkers.length === 0) {
          const reason = String(payload?.reasonCode ?? '');
          if (!courseConsent && CONSENT_CAN_HELP.has(reason)) askConsent();
          else explain('코스를 못 찾았어요', { text: `코스를 못 찾았어요. ${EMPTY_REASON[reason] ?? '고른 조건에 맞는 장소가 아직 부족해요.'}`, error: true, link: failureLink(422) });
        }
      } catch (error) {
        if (disposed) return;
        if (!courseConsent && error instanceof HttpFailure && error.status === 422 && error.code === 'consent_required') {
          askConsent();
          return;
        }
        explain('코스를 못 만들었어요', {
          text: error instanceof Error && error.name === 'AbortError'
            ? '코스 생성 시간이 길어졌어요. 여행봇에서 다시 요청해 주세요.'
            : error instanceof HttpFailure
              ? itineraryFailureText(error.status, error.code)
              : '코스를 바로 만들지 못했어요. 여행봇에서 다시 요청할 수 있어요.',
          error: true,
          link: failureLink(error instanceof HttpFailure ? error.status : 0),
        });
      } finally {
        if (!disposed) setIsItineraryLoading(false);
        clearTimeout(timeout);
        if (itineraryAbortRef.current === controller) itineraryAbortRef.current = null;
      }
    };

    void generate();
    return () => {
      disposed = true;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [apiBase, autoGenerate, budget, courseConsent, duration, hasPreferences, purposes, selectedArtists, selectedRegions]);

  const send = useCallback(async (rawText: string, consent = false) => {
    const text = rawText.trim();
    if (!text || isSending) return;

    const pendingId = messageId();
    // A consent resend repeats the earlier question, so it adds no second user bubble.
    if (!consent) setMessages((current) => [...current, { id: messageId(), role: 'user', text }]);
    setInput('');
    setIsSending(true);

    const controller = new AbortController();
    chatAbortRef.current = controller;
    // A course answer runs the same course builder as the web (up to ~105 s on the server); the web waits 120 s.
    const timeout = setTimeout(() => controller.abort(), 120_000);

    try {
      // The web's chat address (/api/kride/chat → CPU /api/public/chat). The old
      // /api/v1/kride/chat proxy forwards cookies only, so the app's login was dropped.
      const response = await authFetch(`${apiBase}/api/kride/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildChatRequest(text, requestContext, consent)),
        signal: controller.signal,
      });
      if (!response.ok) {
        const problem = await readProblem(response);
        if (!consent && response.status === 422 && refusalCode(problem?.detail) === 'consent_required') {
          // The server says why (no artist-linked place, or only places with unconfirmed hours).
          const serverText = placeText(problem?.detail?.message) ?? placeText(problem?.detail);
          const artistCase = serverText?.includes('아티스트') ?? false;
          setMessages((current) => [...current, {
            id: pendingId,
            role: 'assistant',
            text: serverText
              ? `${serverText} 아래 버튼을 누르면 코스를 만들어 드려요.`
              : '확인된 장소가 아직 부족해요. 아래 버튼을 누르면 확인 필요 장소까지 넣어 코스를 만들어 드려요.',
            consentFor: text,
            consentLabel: artistCase ? '일반 장소로 코스 받기' : UNVERIFIED_CONSENT_LABEL,
          }]);
          return;
        }
        throw new HttpFailure(response.status, undefined, problem);
      }

      const json = await response.json();
      const payload: ChatPayload = json?.data ?? json;
      const shown = courseToShow(payload.itinerary, consent);
      const nextMarkers = shown ? shown.places.filter(hasPoint) : extractChatMarkers(payload);
      if (nextMarkers.length > 0) {
        setMarkers(nextMarkers);
        setCourse(shown);
        setAsking(false);
        setTripState('idle');
      }
      const answer = chatAnswer(payload, { text, consented: consent });
      setMapNote(nextMarkers.length > 0 ? null : answer.consentFor ? '확인된 장소 부족' : answer.error ? '코스를 못 찾았어요' : null);
      setMessages((current) => [
        // Agreed and answered, so the question and its button go; both refer to the same words of the person.
        ...(shown && consent ? current.filter((message) => message.consentFor !== text) : current),
        { id: pendingId, role: 'assistant', ...answer },
      ]);
    } catch (error) {
      const aborted = error instanceof Error && error.name === 'AbortError';
      setMessages((current) => [...current, {
        id: pendingId,
        role: 'assistant',
        text: aborted
          ? '응답이 늦어 요청을 멈췄어요. 잠시 후 다시 시도해 주세요.'
          : error instanceof HttpFailure
            ? chatFailureText(error.status, error.problem)
            : '여행봇 연결이 원활하지 않아요. 잠시 후 다시 시도해 주세요.',
        error: true,
        link: error instanceof HttpFailure ? failureLink(error.status) : undefined,
      }]);
    } finally {
      clearTimeout(timeout);
      if (chatAbortRef.current === controller) chatAbortRef.current = null;
      setIsSending(false);
    }
  }, [apiBase, isSending, requestContext]);

  const beginTrip = async () => {
    if (tripState === 'starting' || !course) return;
    setTripState('starting');
    const today = todayInSeoul();
    const trip = await startTrip({ title: `${today} 여행봇 코스`, travelDate: today, source: 'route', places: course.trip });
    setTripState(trip ? 'idle' : 'failed');
    if (trip) onNavigate?.('/TRIP_LIVE');
  };

  const showCourse = course !== null && !asking;

  return (
    // The tab bar under this screen already leaves room for the phone's own buttons.
    <SafeAreaView testID="kride-focus-screen" edges={['top']} style={styles.safeArea}>
      <KeyboardAvoidingView
        testID="kride-focus-keyboard"
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.keyboardLayout}
      >
        <View style={styles.header}>
          {onBack ? (
            <Pressable accessibilityRole="button" accessibilityLabel="이전 화면" onPress={onBack} style={styles.headerButton}>
              <Text style={styles.headerButtonText}>이전</Text>
            </Pressable>
          ) : <View style={styles.headerSpacer} />}
          <View style={styles.headerCopy}>
            {showCourse ? null : <Text style={styles.eyebrow}>동선</Text>}
            <Text style={styles.title}>{!showCourse ? 'K-RIDE 여행봇' : course.days > 1 ? '추천 코스' : '오늘의 코스'}</Text>
          </View>
          {showCourse ? <View style={styles.headerSpacer} /> : course ? (
            <Pressable accessibilityRole="button" onPress={() => setAsking(false)} style={styles.headerButton}>
              <Text style={styles.headerButtonText}>코스 보기</Text>
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={chatOpen ? '여행봇 닫기' : '여행봇 열기'}
              onPress={() => setChatOpen((open) => !open)}
              style={styles.headerButton}
            >
              <Text style={styles.headerButtonText}>{chatOpen ? '닫기' : '열기'}</Text>
            </Pressable>
          )}
        </View>

        <View style={styles.body}>
          {isItineraryLoading ? (
            <NativeItineraryLoadingPanel />
          ) : showCourse ? (
            <BotCourse
              places={course.places}
              summary={course.summary}
              notice={course.notice}
              apiBase={apiBase}
              tripState={tripState}
              onStart={onNavigate && course.trip.length > 0 ? () => void beginTrip() : undefined}
              onAsk={() => {
                setAsking(true);
                setChatOpen(true);
              }}
            />
          ) : (
            <>
          <View testID="kride-focus-map-region" style={[styles.mapRegion, !chatOpen && styles.mapRegionExpanded]}>
            <KrideMap markers={markers} style={styles.map} />
            <View pointerEvents="none" style={styles.mapBadge}>
              <Text style={styles.mapBadgeText}>
                {markers.length > 0
                  ? `${markers.length}개 장소`
                  : mapNote ?? itineraryError ?? (hasPreferences && autoGenerate ? '추천 동선 준비 중' : '여행봇에게 코스를 물어보세요')}
              </Text>
            </View>
          </View>

          {chatOpen ? (
            <View testID="kride-focus-chat-region" style={styles.chatRegion}>
              <FlatList
                data={messages}
                extraData={isSending}
                keyExtractor={(item) => item.id}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.thread}
                renderItem={({ item }) => (
                  <View style={[styles.message, item.role === 'user' ? styles.userMessage : styles.assistantMessage, item.places && styles.courseMessage]}>
                    <Text style={[styles.messageText, item.role === 'user' && styles.userMessageText, item.error && styles.errorText]}>
                      {item.text}
                    </Text>
                    {item.places?.length ? (
                      <View testID="kride-chat-course" style={styles.course}>
                        {item.places.map((place, index) => (
                          <View key={`${place.name}-${index}`} style={styles.coursePlace}>
                            <View style={styles.courseNumber}><Text style={styles.courseNumberText}>{index + 1}</Text></View>
                            <View style={styles.courseCopy}>
                              {place.label ? <Text style={styles.courseLabel}>{place.label}</Text> : null}
                              <Text style={styles.courseName}>{place.name}</Text>
                              {place.reason ? <Text style={styles.courseReason}>{place.reason}</Text> : null}
                              <Pressable
                                accessibilityRole="link"
                                accessibilityLabel={`${place.name} 지도에서 보기`}
                                onPress={() => { void Linking.openURL(placeMapUrl(place)).catch(() => undefined); }}
                              >
                                <Text style={styles.courseLink}>지도에서 보기</Text>
                              </Pressable>
                            </View>
                          </View>
                        ))}
                      </View>
                    ) : null}
                    {item.notice ? <Text style={styles.courseNotice}>{item.notice}</Text> : null}
                    {item.link && onNavigate ? (
                      <Pressable accessibilityRole="button" onPress={() => onNavigate(item.link!.path)} style={styles.consentButton}>
                        <Text style={styles.consentButtonText}>{item.link.label}</Text>
                      </Pressable>
                    ) : null}
                    {item.consentFor || (item.courseConsent && !courseConsent) ? (
                      <Pressable
                        accessibilityRole="button"
                        disabled={isSending}
                        onPress={() => (item.consentFor ? void send(item.consentFor, true) : setCourseConsent(true))}
                        style={styles.consentButton}
                      >
                        <Text style={styles.consentButtonText}>{item.consentLabel ?? '일반 장소로 코스 받기'}</Text>
                      </Pressable>
                    ) : null}
                  </View>
                )}
                ListEmptyComponent={(
                  <View style={styles.emptyState}>
                    <Text style={styles.rai}>🧭</Text>
                    <View style={styles.emptyCopy}>
                      <Text style={styles.emptyTitle}>라이가 취향에 맞는 코스를 준비할게요</Text>
                      <Text style={styles.emptyDescription}>추천 질문을 누르거나 원하는 여행을 직접 알려주세요.</Text>
                    </View>
                  </View>
                )}
                ListFooterComponent={isSending ? (
                  <View accessibilityRole="progressbar" style={styles.sending}>
                    <ActivityIndicator color="#e50914" size="small" />
                    <Text style={styles.sendingText}>라이가 답을 찾고 있어요</Text>
                  </View>
                ) : undefined}
              />

              {!messages.some((message) => message.role === 'user') ? (
                <View accessibilityLabel="추천 질문" style={styles.suggestions}>
                  {SUGGESTIONS.map((suggestion) => (
                    <Pressable key={suggestion} onPress={() => void send(suggestion)} style={styles.suggestionChip}>
                      <Text style={styles.suggestionText}>{suggestion}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}

              <View style={styles.composer}>
                <TextInput
                  accessibilityLabel="여행봇 메시지"
                  editable={!isSending}
                  onChangeText={setInput}
                  onSubmitEditing={() => void send(input)}
                  placeholder="원하는 여행을 알려주세요"
                  placeholderTextColor="#9ca3af"
                  returnKeyType="send"
                  style={styles.input}
                  value={input}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="메시지 보내기"
                  disabled={!input.trim() || isSending}
                  onPress={() => void send(input)}
                  style={[styles.sendButton, (!input.trim() || isSending) && styles.sendButtonDisabled]}
                >
                  <Text style={styles.sendButtonText}>전송</Text>
                </Pressable>
              </View>
            </View>
          ) : null}
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { backgroundColor: '#09090b', flex: 1 },
  keyboardLayout: { flex: 1 },
  header: {
    alignItems: 'center',
    borderBottomColor: '#27272a',
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    minHeight: 58,
    paddingHorizontal: 12,
  },
  headerCopy: { alignItems: 'center', flex: 1 },
  eyebrow: { color: '#e50914', fontSize: 10, fontWeight: '700', letterSpacing: 1.4 },
  title: { color: '#ffffff', fontSize: 17, fontWeight: '800' },
  headerButton: { alignItems: 'center', minWidth: 52, paddingHorizontal: 8, paddingVertical: 10 },
  headerButtonText: { color: '#f4f4f5', fontSize: 13, fontWeight: '700' },
  headerSpacer: { width: 52 },
  body: { flex: 1 },
  mapRegion: {
    flex: 0.86,
    minHeight: 176,
    overflow: 'hidden',
    position: 'relative',
  },
  mapRegionExpanded: { flex: 1 },
  map: { flex: 1 },
  mapBadge: {
    backgroundColor: 'rgba(9, 9, 11, 0.82)',
    borderRadius: 999,
    left: 12,
    paddingHorizontal: 12,
    paddingVertical: 7,
    position: 'absolute',
    top: 12,
  },
  mapBadgeText: { color: '#ffffff', fontSize: 11, fontWeight: '700' },
  chatRegion: {
    backgroundColor: '#18181b',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    flex: 1.14,
    minHeight: 288,
    overflow: 'hidden',
  },
  thread: { flexGrow: 1, gap: 9, paddingHorizontal: 16, paddingTop: 14 },
  emptyState: { alignItems: 'center', flexDirection: 'row', gap: 12, paddingVertical: 6 },
  rai: { fontSize: 34 },
  emptyCopy: { flex: 1 },
  emptyTitle: { color: '#ffffff', fontSize: 15, fontWeight: '800', lineHeight: 21 },
  emptyDescription: { color: '#a1a1aa', fontSize: 12, lineHeight: 18, marginTop: 2 },
  message: { borderRadius: 16, maxWidth: '86%', paddingHorizontal: 13, paddingVertical: 9 },
  userMessage: { alignSelf: 'flex-end', backgroundColor: '#e50914' },
  assistantMessage: { alignSelf: 'flex-start', backgroundColor: '#27272a' },
  messageText: { color: '#f4f4f5', fontSize: 13, lineHeight: 19 },
  userMessageText: { color: '#ffffff' },
  errorText: { color: '#fecaca' },
  courseMessage: { maxWidth: '94%' },
  course: { gap: 10, marginTop: 10 },
  coursePlace: { flexDirection: 'row', gap: 9 },
  courseNumber: {
    alignItems: 'center',
    backgroundColor: '#e50914',
    borderRadius: 11,
    height: 22,
    justifyContent: 'center',
    marginTop: 1,
    width: 22,
  },
  courseNumberText: { color: '#ffffff', fontSize: 11, fontWeight: '800' },
  courseCopy: { flex: 1 },
  courseLabel: { color: '#a1a1aa', fontSize: 11 },
  courseName: { color: '#ffffff', fontSize: 14, fontWeight: '700', lineHeight: 19 },
  courseReason: { color: '#d4d4d8', fontSize: 12, lineHeight: 17, marginTop: 1 },
  courseLink: { color: '#fca5a5', fontSize: 12, fontWeight: '700', marginTop: 3 },
  courseNotice: { color: '#a1a1aa', fontSize: 11, lineHeight: 16, marginTop: 10 },
  consentButton: {
    alignSelf: 'flex-start',
    backgroundColor: '#e50914',
    borderRadius: 999,
    marginTop: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  consentButtonText: { color: '#ffffff', fontSize: 12, fontWeight: '800' },
  sending: { alignItems: 'center', flexDirection: 'row', gap: 8, paddingVertical: 8 },
  sendingText: { color: '#a1a1aa', fontSize: 12 },
  suggestions: { flexDirection: 'row', gap: 7, paddingHorizontal: 12, paddingVertical: 8 },
  suggestionChip: {
    backgroundColor: '#27272a',
    borderColor: '#3f3f46',
    borderRadius: 999,
    borderWidth: 1,
    flex: 1,
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  suggestionText: { color: '#e4e4e7', fontSize: 10, textAlign: 'center' },
  composer: {
    alignItems: 'center',
    borderTopColor: '#27272a',
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 8,
    padding: 10,
  },
  input: {
    backgroundColor: '#27272a',
    borderRadius: 14,
    color: '#ffffff',
    flex: 1,
    fontSize: 14,
    minHeight: 44,
    paddingHorizontal: 13,
    paddingVertical: 9,
  },
  sendButton: {
    alignItems: 'center',
    backgroundColor: '#e50914',
    borderRadius: 13,
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: 15,
  },
  sendButtonDisabled: { opacity: 0.42 },
  sendButtonText: { color: '#ffffff', fontSize: 13, fontWeight: '800' },
});
