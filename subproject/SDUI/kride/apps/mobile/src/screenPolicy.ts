/**
 * Which screens behave differently in the app, kept in one place so the
 * screen router, the bottom tab bar and the tests agree.
 *
 * Mirrors the web (2026-12-14 app/web screen diff guide):
 * - LOGIN_REQUIRED: the web's AUTH_SCREENS (metadata-project
 *   components/screens/bootstrap.ts) that the app also opens. KPOP_AI_FIND is
 *   deliberately left out for now (owner asked to leave the AI find page as is).
 * - WEB_ONLY: screens the web draws with its own controllers
 *   (components/plugins/travel/register.ts, components/screens/bootstrap.ts).
 *   The app has no native version yet, so it shows a "준비 중 · 웹에서 열기"
 *   notice instead of a blank page.
 * - LIGHT_SURFACE: the onboarding steps. Their metadata still carries the old
 *   black design (`bg-black`, `text-white`); the web repaints them light in
 *   kride-unified.css, and the app does the same through SurfaceTone.
 */
export const LOGIN_REQUIRED_SCREENS: Record<string, string> = {
  KRIDE_MY_LIST: '내 여행 목록',
  MY_PAGE: '내 정보',
  KPOP_SAVED_ITEMS: '저장한 후보',
};

export const WEB_ONLY_SCREENS: Record<string, string> = {
  ROUTE_PLANNER: '코스 만들기',
  TRIP_LIVE: '여행 중 모드',
  TRIP_LOG: '내 여행 기록',
  BENEFITS: '혜택함',
  BLOCK_BOOK: '내 성지 도감',
  BLOCK_PHOTO: '사진으로 블록 만들기',
  AI_ENGLISH_CHAT_PAGE: 'AI 영어 채팅',
  AI_JAPANESE_CHAT_PAGE: 'AI 일본어 채팅',
  AI_KOREAN_CHAT_PAGE: 'AI 한국어 채팅',
};

/** Web-only screens that also ask for a login on the web, so the notice says so before the browser opens. */
const WEB_LOGIN_SCREENS = ['BLOCK_PHOTO', 'AI_ENGLISH_CHAT_PAGE', 'AI_JAPANESE_CHAT_PAGE', 'AI_KOREAN_CHAT_PAGE'];

export const needsWebLogin = (sid: string) => WEB_LOGIN_SCREENS.includes(sid);

/**
 * The travel bot. The web gives it a page of its own (KRIDE_CHAT); in the app
 * the bot lives in the course screen (KRIDE_FOCUS), so both ids open that one.
 */
export const isTravelBotScreen = (sid: string) => sid === 'KRIDE_FOCUS' || sid === 'KRIDE_CHAT';

type ScreenNode = Record<string, any>;

/**
 * True when at least one row of the screen's metadata is something the app can
 * draw. The engine skips unknown component types without a word, so a screen
 * with no rows, or only unknown ones, came out blank under the KRIDE title.
 */
export const hasDrawableNode = (nodes: ScreenNode[] | null | undefined, componentMap: Record<string, unknown>): boolean =>
  (nodes ?? []).some((node) => {
    if ([node.isVisible, node.is_visible].some((v) => v === false || v === 'false')) return false;
    if (node.children?.length) return hasDrawableNode(node.children, componentMap);
    const type = String(node.componentType || node.component_type || '').toUpperCase();
    return type === 'TEXT' || type === 'BUTTON' || type in componentMap;
  });

/** 앱이 자기 코드로 그리는 블록 기념품 미리보기 (웹의 /view/BLOCK_PREVIEW 와 같은 이름). */
export const BLOCK_PREVIEW_SCREEN = 'BLOCK_PREVIEW';

export const INTRO_STEPS = ['KRIDE_INTRO1', 'KRIDE_INTRO2', 'KRIDE_INTRO3', 'KRIDE_INTRO4', 'KRIDE_INTRO5'];

export const isLightSurfaceScreen = (sid: string) => INTRO_STEPS.includes(sid);

/** Metadata-drawn K-POP pages that get the web's 아티스트 · 이벤트 · 상품 tabs on top. */
const KPOP_TAB_SCREENS: Record<string, 'artists' | 'events' | 'products'> = {
  KPOP_ARTIST_DETAIL: 'artists',
  KPOP_EVENT_DETAIL: 'events',
  KPOP_AI_FIND: 'products',
  KPOP_AI_RESULT: 'products',
};
export const kpopTabOf = (sid: string) => KPOP_TAB_SCREENS[sid];

/** 1-based onboarding step, or 0 when the screen is not an onboarding step. */
export const introStep = (sid: string) => INTRO_STEPS.indexOf(sid) + 1;

export type TabDef = { key: string; label: string; icon: string; screen: string; matches: (sid: string) => boolean };

/**
 * Same five tabs as the web nav (KrideNav.tsx KRIDE_TABS). "코스 만들기" opens
 * the onboarding wizard, the course builder that works in the app; the web's
 * ROUTE_PLANNER is still web-only.
 */
export const TABS: TabDef[] = [
  { key: 'home', label: '홈', icon: '⌂', screen: 'MAIN_PAGE', matches: (s) => s === 'MAIN_PAGE' },
  { key: 'explore', label: '탐색', icon: '⌕', screen: 'TOUR_EXPLORE', matches: (s) => s === 'TOUR_EXPLORE' },
  {
    key: 'course',
    label: '코스 만들기',
    icon: '◫',
    screen: 'KRIDE_INTRO1',
    matches: (s) => s === 'ROUTE_PLANNER' || isTravelBotScreen(s) || INTRO_STEPS.includes(s),
  },
  {
    key: 'kpop',
    label: 'K-POP',
    icon: '♪',
    screen: 'KPOP_EXPLORE',
    matches: (s) => s.startsWith('KPOP_') && s !== 'KPOP_SAVED_ITEMS',
  },
  {
    key: 'my',
    label: '마이',
    icon: '◯',
    screen: 'MY_PAGE',
    matches: (s) => s === 'MY_PAGE' || s === 'LOGIN_PAGE' || s === 'KPOP_SAVED_ITEMS' || s === 'KRIDE_MY_LIST',
  },
];

/** The onboarding steps keep their own "다음" button at the bottom, so the tab bar steps aside there. */
export const showsTabBar = (sid: string) => !INTRO_STEPS.includes(sid) && sid !== 'kakao-callback';

/** Web address of the same screen. The web and the API share one host. */
export const webScreenUrl = (sid: string, apiBase: string) => {
  const fromEnv = process.env.EXPO_PUBLIC_WEB_BASE;
  let origin = fromEnv || '';
  if (!origin) {
    try {
      origin = new URL(apiBase).origin;
    } catch {
      origin = '';
    }
  }
  return origin ? `${origin.replace(/\/$/, '')}/view/${sid}` : '';
};

/** Reads the screen id out of an expo-router pathname such as "/MAIN_PAGE". */
export const screenFromPath = (pathname: string | null | undefined) => {
  const first = String(pathname || '/').split('?')[0].split('/').filter(Boolean)[0];
  return first || 'MAIN_PAGE';
};
