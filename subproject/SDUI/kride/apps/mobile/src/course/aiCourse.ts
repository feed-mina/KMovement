import { authFetch } from '@kride/core';
import { HttpError } from './courseApi';

/** The AI course request and its refusals, from the web's lib/kride/itineraryRequest.ts. */

export const PURPOSES = ['성지순례', '맛집투어', '자연·힐링'];
export const DURATIONS = ['당일치기', '1박2일'];
export const LOCALES: Array<['ko' | 'en' | 'ja', string]> = [['ko', '한국어'], ['en', 'English'], ['ja', '日本語']];
export const MAX_BUDGET = 100_000_000;

export type AiConditions = {
  region: string;
  purpose: string;
  duration: string;
  visitDate: string;
  budgetMin: number;
  budgetMax: number;
  locale: 'ko' | 'en' | 'ja';
  /** The person agreed to places whose hours or prices nobody has checked yet. */
  consent: boolean;
};

/** Only 서울 has places a person has checked; elsewhere the course needs the consent (web VERIFIED_REGIONS). */
export const needsConsent = (region: string) => region !== '서울';

export const buildAiRequest = (c: AiConditions) => ({
  artistIds: [] as number[],
  visitDate: c.visitDate,
  duration: c.duration,
  artists: [] as string[],
  regions: [c.region],
  purposes: [c.purpose],
  budget: { min: c.budgetMin, max: c.budgetMax },
  responseLocale: c.locale,
  acknowledgeUnverifiedConditions: c.consent === true,
});

export type AiProblem = {
  title: string;
  text: string;
  /** What the button under the message does. */
  next: 'login' | 'consent' | 'conditions' | 'basic' | 'retry';
};

export class AiCourseError extends Error {
  constructor(public problem: AiProblem) {
    super(problem.title);
  }
}

const NO_COURSE = '이 조건으로는 코스를 만들지 못했어요';

const httpProblem = (status: number, code: string | undefined, consent: boolean): AiProblem => {
  if (status === 401) return { title: '로그인하면 AI 코스를 받을 수 있어요', text: '고른 조건은 그대로 둘게요.', next: 'login' };
  if (status === 403) return { title: 'AI 코스는 지금 시험 계정만 받을 수 있어요', text: '기본 코스와 저장한 장소 코스는 누구나 쓸 수 있어요.', next: 'basic' };
  if (status === 429) return { title: '지금은 AI 코스를 더 받을 수 없어요', text: '쓸 수 있는 횟수를 다 썼어요. 나중에 다시 시도해 주세요.', next: 'basic' };
  if (status === 422 && code === 'consent_required' && !consent) {
    return { title: '확인을 마친 장소가 부족해요', text: '영업시간과 방문비를 아직 확인하지 않은 장소까지 쓰면 코스를 받을 수 있어요. 가기 전에 영업 여부를 꼭 확인해 주세요.', next: 'consent' };
  }
  if (status === 422 || status === 400 || status === 413) return { title: '여행 조건을 확인해 주세요', text: '지역, 날짜, 예산을 다시 골라 주세요.', next: 'conditions' };
  if (status === 504) return { title: '답이 늦어서 멈췄어요', text: '잠시 후 다시 시도해 주세요. 고른 조건은 그대로예요.', next: 'retry' };
  return { title: 'AI 코스를 불러오지 못했어요', text: '추천 서버에 문제가 있어요. 잠시 후 다시 시도해 주세요.', next: 'retry' };
};

/** Older course servers refuse with a plain sentence; the one that asks for the consent names it. */
export const refusalCode = (detail: unknown): string | undefined =>
  typeof detail === 'string' ? (detail.includes('동의') ? 'consent_required' : undefined) : (detail as { code?: string } | null)?.code;

/** An answer that arrived but holds no course; undefined when it is fine. */
export const emptyProblem = (result: any, consent: boolean): AiProblem | undefined => {
  const reason = result?.reasonCode;
  // Consent widens the choice from the few checked places to thousands with public-data hours.
  if (!consent && (reason === 'no_verified_candidates' || reason === 'no_open_slot')) return httpProblem(422, 'consent_required', false);
  if (reason === 'budget_no_combination') return { title: NO_COURSE, text: '방문비 범위에 맞는 장소가 없었어요. 최소 방문비를 낮추거나 최대 방문비를 높여 주세요.', next: 'conditions' };
  if (reason === 'no_open_slot') return { title: NO_COURSE, text: '그날 오전·오후·저녁에 문을 여는 장소가 부족했어요. 날짜를 바꿔 주세요.', next: 'conditions' };
  if (reason === 'catalog_changed') return { title: NO_COURSE, text: '만드는 사이에 장소 정보가 바뀌었어요. 한 번 더 받아 주세요.', next: 'retry' };
  if (result?.status === 'empty_candidates' || result?.status === 'empty_result') return { title: NO_COURSE, text: '조건에 맞는 장소가 아직 부족해요. 지역이나 목적을 바꾸거나, 기본 코스를 받아 보세요.', next: 'basic' };
  return undefined;
};

/** One course from the server, or an AiCourseError that says what to do next. */
export const requestAiCourse = async (apiBase: string, conditions: AiConditions, signal: AbortSignal): Promise<any> => {
  let response: Response;
  try {
    response = await authFetch(`${apiBase}/api/kride/recommend/itinerary`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildAiRequest(conditions)),
      signal,
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw new HttpError(response.status, refusalCode(body?.detail));
    }
    const result = await response.json();
    const problem = emptyProblem(result, conditions.consent);
    if (problem) throw new AiCourseError(problem);
    return result;
  } catch (error) {
    if (error instanceof AiCourseError) throw error;
    if (error instanceof HttpError) throw new AiCourseError(httpProblem(error.status, error.code, conditions.consent));
    if ((error as Error)?.name === 'AbortError' || signal.aborted) throw new AiCourseError(httpProblem(504, undefined, conditions.consent));
    throw new AiCourseError({ title: '추천 서버에 연결하지 못했어요', text: '인터넷 연결을 확인한 뒤 다시 시도해 주세요.', next: 'retry' });
  }
};
