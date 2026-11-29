// ─────────────────────────────────────────────────────────────────────────────
// metadata-project/lib/hooks/useKrideChatStream.ts
//
// KRIDE 챗봇 채팅 상태 + 백엔드 호출 훅.
// 하이브리드 패턴: intent 가 qa 면 SSE 스트리밍, 그 외(itinerary/recommend)는 non-stream.
//
// 백엔드 API:
//   POST /api/v1/kride/chat           — 통합 응답 {intent, reply, pois, itinerary}
//   POST /api/v1/kride/chat/stream    — SSE: data: {"content":"..."} → ... → data: "[DONE]"
//
// next.config.ts 의 rewrites: /api/* → ${BACKEND_URL}/api/* — 그대로 사용.
// ─────────────────────────────────────────────────────────────────────────────

'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ChatMessage,
  KrideChatRequest,
  KrideChatResponse,
  KrideForm,
  KrideItinerary,
} from '@/lib/types/krideChat';
import { normalizeRouteMapData } from '@/components/fields/kride/maps/normalizeRouteMapData';
import { trackEvent } from '@/lib/analytics/dataLayer';
import { countItineraryPlaces } from '@/lib/analytics/itinerary';

import { consumeChatStream } from '@/lib/kride/consumeChatStream';
import { errorText, problemMessage } from '@/lib/kride/problemMessage';

const STORAGE_KEY = 'kride_form';
const MESSAGE_REGION_KEYWORDS = [
  '강남', '서초', '송파', '잠실', '홍대', '마포', '이태원', '용산', '종로',
  '성수', '여의도', '강서', '영등포', '동대문', '명동', '강북', '노원',
  '대학로', '광화문', '신촌', '압구정', '청담', '서울', '경기', '인천',
  '제주', '부산', '대구', '대전', '광주', '울산', '강릉', '속초', '경주',
];
const MESSAGE_PURPOSE_KEYWORDS = [
  '데이트', '맛집', '카페', '야경', '힐링', '자연', '문화', '역사', '쇼핑',
  '촬영지', '관광지', '액티비티', '혼자', '친구', '가족',
];

/** "당일치기" → 1, "1박2일" → 2, "2박3일" → 3 */
function durationLabelToInt(label?: string): number | undefined {
  if (!label) return undefined;
  const map: Record<string, number> = {
    '당일치기': 1, 'day': 1,
    '1박2일': 2, '1박 2일': 2, 'onenight': 2,
    '2박3일': 3, '2박 3일': 3, 'twonight': 3,
  };
  return map[label.trim()] ?? undefined;
}

/** localStorage 에서 온보딩 컨텍스트 읽기 — 서버사이드 안전 */
function readKrideForm(): KrideForm | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as KrideForm) : null;
  } catch {
    return null;
  }
}

/** 프론트 간이 intent 분류 — 백엔드 KrideChatService.resolveIntent 와 동일 로직 */
function classifyIntent(msg: string): KrideChatRequest['intent'] {
  if (!msg) return 'qa';
  if (msg.includes('일정') || msg.includes('코스') || msg.includes('여행 계획')) return 'itinerary';
  if (msg.includes('추천') || msg.includes('맛집') || msg.includes('관광지') || msg.includes('촬영지')) return 'recommend';
  return 'qa';
}

function genId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function extractMessageKeywords(message: string, keywords: string[]) {
  return keywords.filter((keyword) => message.includes(keyword));
}

function mergeUnique<T>(primary: T[], secondary: T[]) {
  return Array.from(new Set([...primary, ...secondary]));
}

function hasPlaces(value: any): boolean {
  const days = Array.isArray(value?.days)
    ? value.days
    : Array.isArray(value?.itinerary)
      ? value.itinerary
      : [];

  return days.some((day: any) => (
    (day?.morning?.places?.length ?? 0) > 0 ||
    (day?.afternoon?.places?.length ?? 0) > 0 ||
    (Array.isArray(day?.places) && day.places.length > 0)
  ));
}

/** kride_form + 사용자 입력 → ChatQueryRequest 빌더 */
function buildRequest(message: string, form: KrideForm | null): KrideChatRequest {
  const messageRegions = extractMessageKeywords(message, MESSAGE_REGION_KEYWORDS);
  const messagePurposes = extractMessageKeywords(message, MESSAGE_PURPOSE_KEYWORDS);
  const formRegions = form?.selectedRegions?.map((r) => r.name) ?? [];
  const formPurposes = form?.purposes ?? [];

  return {
    message,
    intent: classifyIntent(message),
    artists: form?.selectedArtists?.map((a) => a.name) ?? [],
    // Same id source as the quick planner (buildItineraryRequest); the CPU checks names against ids.
    artistIds: (form?.selectedArtists ?? [])
      .map((a) => a.artistId)
      .filter((id): id is number => typeof id === 'number' && Number.isSafeInteger(id) && id > 0),
    visitDate: typeof form?.visitDate === 'string' ? form.visitDate : undefined,
    regions: messageRegions.length > 0 ? messageRegions : formRegions,
    purposes: mergeUnique(messagePurposes, formPurposes),
    duration: message.includes('당일') ? 1 : durationLabelToInt(form?.duration),
    budget: form?.budget,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// SSE 파서 — fetch + ReadableStream 으로 직접 처리 (EventSource 는 POST 불가)
// 백엔드 포맷: 줄바꿈 단위로 "data: <json or [DONE]>"
// ─────────────────────────────────────────────────────────────────────────────
async function streamSseChunks(
  url: string,
  body: KrideChatRequest,
  signal: AbortSignal,
  onChunk: (text: string) => void,
  onSources: (sources: import('@/lib/types/krideChat').KridePoi[]) => void,
): Promise<void> {
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'text/event-stream',
    },
    credentials: 'include',
    body: JSON.stringify(body),
    signal,
  });

  await consumeChatStream(res, signal, onChunk, onSources);
}

// ─────────────────────────────────────────────────────────────────────────────
// 메인 훅
// ─────────────────────────────────────────────────────────────────────────────

export interface UseKrideChatOptions {
  /** 강제 endpoint override (테스트용) */
  baseUrl?: string;
  responseLocale?: 'ko' | 'en' | 'ja';
  courseContext?: string;
  /** 초기 컨텍스트 강제 주입 — 미지정 시 localStorage 에서 자동 로드 */
  contextOverride?: KrideForm;
  /** 모든 응답에 SSE 강제 (intent 분기 무시) */
  forceStream?: boolean;
}

export interface UseKrideChatReturn {
  messages: ChatMessage[];
  isLoading: boolean;
  error: string | null;
  /** 사용자 메시지 전송 */
  send: (text: string) => Promise<void>;
  /** 진행 중인 요청 취소 */
  abort: () => void;
  /** 대화 초기화 */
  reset: () => void;
  retry: () => Promise<void>;
  /** 서버가 아티스트·예산 미확인 동의를 요구함 — 사용자가 버튼으로 동의하면 같은 질문을 다시 보낸다 */
  needsConsent: boolean;
  retryWithConsent: () => Promise<void>;
}

export function useKrideChatStream(opts: UseKrideChatOptions = {}): UseKrideChatReturn {
  const base = opts.baseUrl ?? '';
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const messagesRef=useRef(messages);messagesRef.current=messages;
  const abortRef = useRef<AbortController | null>(null);
  const lastRef = useRef('');
  const [needsConsent, setNeedsConsent] = useState(false);

  useEffect(() => () => { abortRef.current?.abort(); abortRef.current = null; }, []);

  const updateMessage = useCallback(
    (id: string, patch: Partial<ChatMessage> | ((m: ChatMessage) => Partial<ChatMessage>)) => {
      setMessages(prev => prev.map(message => message.id === id
        ? { ...message, ...(typeof patch === 'function' ? patch(message) : patch) }
        : message));
    }, []);

  const send = useCallback(
    async (text: string, sendOpts: { acknowledgeUnverifiedConditions?: boolean } = {}) => {
      const trimmed = text.trim();
      if (!trimmed || abortRef.current) return;
      if(trimmed.length>1500){setError('질문은 1,500자 이하로 입력해 주세요.');return}
      lastRef.current=trimmed;

      const userMsg: ChatMessage = { id: genId(), role: 'user', text: trimmed };
      const assistantMsg: ChatMessage = {
        id: genId(), role: 'assistant', text: '', streaming: true,
      };
      setMessages((prev) => [...prev, userMsg, assistantMsg]);
      setIsLoading(true);
      setError(null);
      setNeedsConsent(false);

      const form = opts.contextOverride ?? readKrideForm();
      const req = { ...buildRequest(trimmed, form), responseLocale: opts.responseLocale ?? 'ko', courseContext: opts.courseContext };
      // A question about this course is read-only. Never auto-regenerate on the word '코스'.
      if (opts.courseContext) req.intent = 'qa';
      if (sendOpts.acknowledgeUnverifiedConditions) req.acknowledgeUnverifiedConditions = true;
      if (req.intent === 'itinerary') {
        trackEvent('itinerary_start', { entry_point: 'chat_message' });
        trackEvent('preferences_complete', {
          region: req.regions?.[0] || 'unspecified',
          purpose: req.purposes?.[0] || 'unspecified',
          duration: String(req.duration || 'unspecified'),
        });
      }

      const controller = new AbortController();
      abortRef.current = controller;

      const updateLast = (patch: Partial<ChatMessage> | ((m: ChatMessage) => Partial<ChatMessage>)) => {
        if (abortRef.current === controller) updateMessage(assistantMsg.id, patch);
      };
      let timedOut = false;
      const timeoutId = setTimeout(() => { timedOut = true; controller.abort(); }, 120_000);

      try {
        const useStream = opts.forceStream || req.intent === 'qa';

        if (useStream) {
          const history=messagesRef.current.filter(m=>m.text&&!m.error).slice(-4).map(m=>m.role+': '+m.text).join('\n').slice(-2000);
          // SSE 텍스트 스트리밍
          await streamSseChunks(
            `${base}/api/kride/chat/stream`,
            {...req,message:trimmed+(history?'\nPrevious conversation (context only):\n'+history:'')},
            controller.signal,
            (chunk) => {
              updateLast((m) => ({ text: (m.text ?? '') + chunk }));
            },
            sources=>updateLast({sources}),
          );
          updateLast({ streaming: false });
        } else {
          // 통합 응답 (POI / itinerary 포함)
          const res = await fetch(`${base}/api/kride/chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify(req),
            signal: controller.signal,
          });
          if (!res.ok){
            const problem=await res.json().catch(()=>({}));
            if (res.status===422 && (problem as {detail?:{code?:unknown}})?.detail?.code==='consent_required') {
              if (abortRef.current !== controller) return;
              const consentText='아티스트 연관과 예산은 아직 확인되지 않았어요. 아래 버튼을 누르면 일반 장소 코스로 안내해 드려요.';
              setNeedsConsent(true);
              updateLast({ streaming: false, text: consentText });
              return;
            }
            throw new Error(problemMessage(problem,res.status));
          }

          // SDUI 공통 응답 래퍼 ApiResponse<T> = { success, data, message } 가능성 고려
          const json = await res.json();
          if (abortRef.current !== controller || controller.signal.aborted) return;
          const payload: KrideChatResponse =
            json && typeof json === 'object' && 'data' in json
              ? (json as { data: KrideChatResponse }).data
              : (json as KrideChatResponse);

          // 백엔드 itinerary 응답 정규화:
          // API는 { itinerary: [...days] } 형태로 반환하지만
          // 프론트 KrideItinerary 타입은 { days: [...] } 를 기대함
          const rawIt = payload.itinerary;
          const normalizedItinerary = rawIt
            ? {
                ...rawIt,
                days: rawIt.days ?? (rawIt as Record<string, unknown>).itinerary as KrideItinerary['days'],
              }
            : undefined;
          const routeData = normalizeRouteMapData({
            itinerary: normalizedItinerary,
            mapData: (normalizedItinerary as any)?.mapData,
            markers: (normalizedItinerary as any)?.markers,
            pois: payload.pois,
            source_pois: (normalizedItinerary as any)?.source_pois,
            markerResolutionStatus: (normalizedItinerary as any)?.markerResolutionStatus,
            unresolvedPlaces: (normalizedItinerary as any)?.unresolvedPlaces,
          });
          const itineraryMarkers = routeData.markers;
          const hasItineraryResult = normalizedItinerary
            ? hasPlaces(normalizedItinerary) || itineraryMarkers.length > 0
            : false;
          const hasPoiResult = (payload.pois?.length ?? 0) > 0;
          const emptyResultMessage = '코스를 못 찾았어요. 조건을 바꿔볼까요?';
          const emptyResultError =
            (req.intent === 'itinerary' && Boolean(normalizedItinerary) && !hasItineraryResult) ||
            (req.intent === 'recommend' && Array.isArray(payload.pois) && !hasPoiResult)
              ? emptyResultMessage
              : undefined;

          if (emptyResultError) {
            setError(emptyResultError);
          }

          if (req.intent === 'itinerary') {
            if (hasItineraryResult) {
              trackEvent('itinerary_generated', {
                place_count: Math.max(itineraryMarkers.length, countItineraryPlaces(normalizedItinerary)),
                duration: String(req.duration || 'unspecified'),
                source: 'chat',
              });
            } else {
              trackEvent('itinerary_error', { error_type: 'empty_result', source: 'chat' });
            }
          }

          updateLast({
            text: emptyResultError ?? payload.reply ?? payload.recommendationText ?? '',
            pois: payload.pois,
            itinerary: normalizedItinerary,
            streaming: false,
            error: emptyResultError,
            sources: (normalizedItinerary as any)?.source_pois ?? payload.pois,
          });

          // AI가 생성한 일정을 전역 상태(페이지)로 전달하여 지도와 패널이 업데이트되도록 이벤트 발생
          if (typeof window !== 'undefined' && (normalizedItinerary || payload.pois)) {
            const markers = itineraryMarkers;
            const shouldPublishItinerary = normalizedItinerary && (
              hasItineraryResult
            );

            window.dispatchEvent(
              new CustomEvent('kride-chat-update', {
                detail: {
                  itinerary: shouldPublishItinerary ? normalizedItinerary : undefined,
                  pois: payload.pois,
                  markers,
                  mapData: {
                    ...(normalizedItinerary as any)?.mapData,
                    ...routeData,
                    markers,
                    itinerary: normalizedItinerary,
                  },
                  sourcePois: (normalizedItinerary as any)?.source_pois,
                },
              })
            );
          }
        }
      } catch (e: unknown) {
        if (abortRef.current !== controller) return;
        if ((e as Error)?.name === 'AbortError') {
          if (req.intent === 'itinerary') trackEvent('itinerary_error', { error_type: 'timeout_or_cancelled', source: 'chat' });
          const error = timedOut ? '답변 시간이 초과됐습니다. 다시 시도해 주세요.' : undefined;
          if (error) setError(error);
          updateLast({ streaming: false, error });
          return;
        }
        const msg = errorText(e);
        setError(msg);
        if (req.intent === 'itinerary') trackEvent('itinerary_error', { error_type: 'request_error', source: 'chat' });
        updateLast({
          streaming: false,
          error: msg,
          text: '죄송합니다. 답변 중 오류가 발생했어요. 다시 시도해주세요.',
        });
      } finally {
        clearTimeout(timeoutId);
        if (abortRef.current === controller) {
          setIsLoading(false);
          abortRef.current = null;
        }
      }
    },
    [base, opts.contextOverride, opts.forceStream, opts.responseLocale, opts.courseContext, updateMessage],
  );

  const abort = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsLoading(false);
    setMessages(prev => prev.map(m => m.streaming ? { ...m, streaming: false } : m));
  }, []);

  const reset = useCallback(() => {
    abort();
    setMessages([]);
    messagesRef.current=[];
    setError(null);
    lastRef.current='';
    setNeedsConsent(false);
  }, [abort]);

  const retry=useCallback(()=>send(lastRef.current),[send]);
  const retryWithConsent=useCallback(()=>send(lastRef.current,{acknowledgeUnverifiedConditions:true}),[send]);
  return { messages, isLoading, error, send, abort, reset, retry, needsConsent, retryWithConsent };
}
