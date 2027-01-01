import { useMemo, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Alert, Linking, ScrollView, Text, View } from 'react-native';
import { DynamicEngine, PATH_TO_SCREEN, resolveRuntimeConfig, useKpopPageData, usePageHook, useSessionStore, useSqlPageData, useUiScreen } from '@kride/core';
import type { PostcodeResult } from '@kride/core';
import { rnPrimitives } from '../src/primitives';
import { mobileComponentMap } from '../src/componentMap';
import AddressSearchModal from '../src/components/AddressSearchModal';
import KrideFocusNativeScreen from '../src/screens/KrideFocusNativeScreen';
import LanguageChatNativeScreen from '../src/screens/LanguageChatNativeScreen';
import CommunityNativeScreen from '../src/screens/CommunityNativeScreen';
import { toAppExternalUrl } from '../src/kakaoLogin';
import { publicApiOrigin, summarizeMobileFailure } from '../src/mobileDiagnostics';
import LoginNativeScreen from '../src/screens/LoginNativeScreen';
import BenefitsNativeScreen from '../src/screens/BenefitsNativeScreen';
import ArtistNativeScreen from '../src/screens/ArtistNativeScreen';
import ConcertListNativeScreen from '../src/screens/ConcertListNativeScreen';
import ShowCourseNativeScreen from '../src/screens/ShowCourseNativeScreen';
import ShowDetailNativeScreen from '../src/screens/ShowDetailNativeScreen';
import HomeNativeScreen from '../src/screens/HomeNativeScreen';
import KpopEventsNativeScreen from '../src/screens/KpopEventsNativeScreen';
import TourExploreNativeScreen from '../src/screens/TourExploreNativeScreen';
import TripLiveNativeScreen from '../src/screens/TripLiveNativeScreen';
import TripLogNativeScreen from '../src/screens/TripLogNativeScreen';
import KpopTabs from '../src/components/KpopTabs';
import KpopExploreNativeScreen from '../src/screens/KpopExploreNativeScreen';
import KpopProductsNativeScreen from '../src/screens/KpopProductsNativeScreen';
import BlockBookNativeScreen from '../src/screens/BlockBookNativeScreen';
import BlockPreviewNativeScreen from '../src/screens/BlockPreviewNativeScreen';
import ProfileNativeScreen from '../src/screens/ProfileNativeScreen';
import RoutePlannerNativeScreen from '../src/screens/RoutePlannerNativeScreen';
import { EmptyScreenNotice, LoginRequiredScreen, WebOnlyScreen } from '../src/screens/NoticeScreens';
import { CHAT_SCREENS } from '../src/languageChat';
import { LightSurfaceContext } from '../src/tone';
import {
  BLOCK_BOOK_SCREEN,
  BLOCK_PREVIEW_SCREEN,
  INTRO_STEPS,
  LOGIN_REQUIRED_SCREENS,
  WEB_ONLY_SCREENS,
  hasDrawableNode,
  introStep,
  kpopTabOf,
  isLightSurfaceScreen,
  isTravelBotScreen,
  isTripListScreen,
  needsWebLogin,
  webScreenUrl,
} from '../src/screenPolicy';

// Stable references. `useBaseActions` in @kride/core resets form state during
// render when `metadata`/`routeParams`/`initialData` change. Its guards now
// compare by content (fresh-but-equal references are ignored — the old
// reference compare looped web /kpop with React #301), but stable refs here
// still skip that guard work and avoid needless engine re-renders.
const EMPTY_METADATA: any[] = [];
const EMPTY_OBJ = {};

const MOBILE_ROUTE_ALIASES: Record<string, string> = {
  '/': '/MAIN_PAGE',
  '/main': '/MAIN_PAGE',
  '/login': '/LOGIN_PAGE',
  '/register': '/REGISTER_PAGE',
  '/set-time': '/SET_TIME_PAGE',
  '/tutorial': '/TUTORIAL_PAGE',
  '/community': '/COMMUNITY_LIST',
  '/CHAT': '/KRIDE_CHAT',
  '/KRIDE_MY_LIST': '/TRIP_LOG',
};

/** The Kakao authorize URL the LOGIN_PAGE metadata carries on its kakao button, if any. */
const findKakaoUrl = (nodes: any[] | undefined): string | undefined => {
  for (const node of nodes ?? []) {
    const cid = node?.componentId || node?.component_id;
    const url = node?.actionUrl || node?.action_url;
    if (cid === 'kakao_login_btn' && typeof url === 'string' && url) return url;
    const nested = findKakaoUrl(node?.children);
    if (nested) return nested;
  }
  return undefined;
};

const normalizeMobileRoute = (rawPath: string) => {
  const parsed = rawPath.startsWith('http') ? new URL(rawPath) : null;
  const pathWithQuery = parsed ? `${parsed.pathname}${parsed.search}` : rawPath;
  const [pathname, query = ''] = pathWithQuery.split('?');
  const fromViewRoute = pathname.startsWith('/view/') ? pathname.replace(/^\/view\//, '/') : pathname;
  const fromCoreMap = PATH_TO_SCREEN[fromViewRoute] ? `/${PATH_TO_SCREEN[fromViewRoute]}` : fromViewRoute;
  const normalizedPath = MOBILE_ROUTE_ALIASES[fromCoreMap] || fromCoreMap;
  return query ? `${normalizedPath}?${query}` : normalizedPath;
};

export default function MobileScreen() {
  const { screenId, artistId, eventId, jobId, region, from, to, q, email, code, returnTo, area, category, near, scope } = useLocalSearchParams<{
    screenId: string;
    artistId?: string;
    eventId?: string;
    jobId?: string;
    region?: string;
    from?: string;
    to?: string;
    q?: string;
    email?: string;
    code?: string;
    returnTo?: string;
    area?: string;
    category?: string;
    near?: string;
    scope?: string;
  }>();
  const router = useRouter();
  // Holds the OPEN_POSTCODE callback while the address modal is up; non-null
  // doubles as the modal's visibility flag.
  const [postcodeApply, setPostcodeApply] = useState<((result: PostcodeResult) => void) | null>(null);
  // 한국 공연이 아니라서 원래 상세 화면으로 보여 줄 일정 번호.
  const [abroadEvent, setAbroadEvent] = useState('');
  const sid = screenId ?? 'MAIN_PAGE';
  const apiBase = resolveRuntimeConfig({ apiBase: process.env.EXPO_PUBLIC_API_BASE }).apiBase;
  const addressApiBase = process.env.EXPO_PUBLIC_ADDRESS_API_BASE ?? apiBase;
  const { data, isLoading, error } = useUiScreen(sid, apiBase);
  const { data: kpopPageData } = useKpopPageData(sid, apiBase, {
    artistId,
    eventId,
    region,
    from,
    to,
  });

  // react-query keeps `data` referentially stable until it actually changes;
  // fall back to a module-level constant so the reference is stable while loading.
  const metadata = data ?? EMPTY_METADATA;
  // Repeater lists the metadata binds by data_sql_key (e.g. KRIDE_INTRO2/3's
  // artist/region grids) — the web engine auto-fetches these, so mobile must too.
  const { data: sqlPageData } = useSqlPageData(sid, metadata, apiBase);
  const navigation = useMemo(
    () => ({
      push: (path: string) => {
        // The server emits web-style routes (`/view/<screenId>`); the mobile
        // router uses `/<screenId>` (app/[screenId].tsx). Normalize aliases so
        // pushes land on a real route instead of an empty or unmatched page.
        const normalized = normalizeMobileRoute(path);
        router.push(normalized as never);
      },
      openExternal: (url: string) => {
        // Kakao OAuth must round-trip back into the app: the server's authorize
        // endpoint (state=app) uses its current key and makes the callback 302 to
        // kride://kakao-callback instead of the web URL.
        void Linking.openURL(toAppExternalUrl(url, apiBase));
      },
      notify: (message: string) => Alert.alert(message),
      openPostcode: (onComplete: (result: PostcodeResult) => void) => {
        setPostcodeApply(() => onComplete);
      },
    }),
    [router, apiBase],
  );
  const routeParams = useMemo(() => ({ screenId, email, code }), [screenId, email, code]);
  const runtime = useMemo(() => ({ apiBase }), [apiBase]);
  const analysisPageData = useMemo(() => ({ jobId: jobId || '' }), [jobId]);
  const productPageData = useMemo(() => ({ q: q || '', artistId: artistId || '', eventId: eventId || '' }), [artistId, eventId, q]);
  const mergedPageData = useMemo(() => {
    if (!sqlPageData && !kpopPageData) return EMPTY_OBJ;
    return { ...(sqlPageData ?? {}), ...(kpopPageData ?? {}) };
  }, [sqlPageData, kpopPageData]);
  const dynamicPageData = sid === 'KPOP_AI_RESULT'
    ? analysisPageData
    : sid === 'KPOP_PRODUCTS'
      ? productPageData
      : mergedPageData;

  const page = usePageHook(sid, metadata, EMPTY_OBJ, navigation, routeParams, runtime);
  const isLoggedIn = useSessionStore((state) => state.isLoggedIn);
  const isHydrated = useSessionStore((state) => state.isHydrated);
  const userSqno = useSessionStore((state) => state.user?.userSqno);
  const goTo = useMemo(
    () => (path: string, replace?: boolean) => {
      const normalized = normalizeMobileRoute(path) as never;
      if (replace) router.replace(normalized);
      else router.push(normalized);
    },
    [router],
  );
  const goBack = () => { if (router.canGoBack()) router.back(); else goHome(); };
  const goHome = () => router.navigate('/MAIN_PAGE' as never);

  // Pages the web draws with its own code and the app has no version of yet:
  // say so and offer the web page instead of an empty screen.
  if (WEB_ONLY_SCREENS[sid]) {
    return (
      <WebOnlyScreen
        title={WEB_ONLY_SCREENS[sid]}
        webUrl={webScreenUrl(sid, apiBase)}
        webLogin={needsWebLogin(sid)}
        onHome={goHome}
      />
    );
  }

  // 블록 기념품 미리보기: 웹은 three.js 로, 앱은 기기의 그리기 기능으로 직접 그린다.
  if (sid === BLOCK_PREVIEW_SCREEN) {
    return <BlockPreviewNativeScreen onHome={goHome} />;
  }

  // 내 성지 도감: 로그인 없이도 쓴다. 도착 알림을 누르고 들어오면(near) 위치 확인까지 바로 한다.
  if (sid === BLOCK_BOOK_SCREEN) {
    return <BlockBookNativeScreen apiBase={apiBase} near={near} onNavigate={(path) => goTo(path)} />;
  }

  // Login-only pages, like the web's AUTH_SCREENS: explain and offer login,
  // coming back here afterwards, instead of a blank page.
  if (LOGIN_REQUIRED_SCREENS[sid] && !isLoggedIn) {
    if (!isHydrated) {
      return (
        <View className="flex-1 items-center justify-center px-6">
          <Text>로그인 상태를 확인하는 중…</Text>
        </View>
      );
    }
    return (
      <LoginRequiredScreen
        title={LOGIN_REQUIRED_SCREENS[sid]}
        apiBase={apiBase}
        onLogin={() => router.push(`/LOGIN_PAGE?returnTo=${encodeURIComponent(`/${sid}`)}` as never)}
        onHome={goHome}
      />
    );
  }

  // MY_PAGE, like the web's ProfileScreen. The old MY_PAGE metadata (V72) is
  // English and showed {display_name}-style blanks unfilled; the web stopped using it.
  if (sid === 'MY_PAGE') {
    return <ProfileNativeScreen apiBase={apiBase} onNavigate={goTo} />;
  }

  // 여행 중 모드 · 내 여행 기록: the web's own screens too. Neither needs a login; without one the trips stay on the phone.
  if (sid === 'TRIP_LIVE') {
    return <TripLiveNativeScreen apiBase={apiBase} onNavigate={(path) => goTo(path)} />;
  }
  if (isTripListScreen(sid)) {
    return <TripLogNativeScreen apiBase={apiBase} onNavigate={(path) => goTo(path)} />;
  }

  // 혜택함: the list is public; taking a coupon needs the login and the screen says so.
  if (sid === 'BENEFITS') {
    return <BenefitsNativeScreen apiBase={apiBase} onNavigate={(path) => goTo(path)} />;
  }

  if (sid === 'LOGIN_PAGE') {
    return (
      <LoginNativeScreen
        apiBase={apiBase}
        kakaoUrl={findKakaoUrl(data)}
        returnTo={returnTo}
        findAccountUrl={webScreenUrl('FIND_ACCOUNT_PAGE', apiBase)}
        onNavigate={goTo}
      />
    );
  }

  if (sid === 'KPOP_EXPLORE') {
    return <KpopExploreNativeScreen key={q || ''} apiBase={apiBase} initialQuery={q || ''} onNavigate={(path) => goTo(path)} />;
  }

  // The web's landing home, its event feed and its place finder are its own code
  // too; the metadata versions were a stack of cards, a black box and nothing.
  if (sid === 'MAIN_PAGE') {
    return <HomeNativeScreen apiBase={apiBase} onNavigate={(path) => goTo(path)} />;
  }
  // 한국 공연 목록. 해외·온라인까지 고르는 원래 목록은 ?scope=all 이나 아티스트를 고른 주소로 연다.
  if (sid === 'KPOP_EVENTS' && !scope && !artistId) {
    return <ConcertListNativeScreen apiBase={apiBase} onNavigate={(path) => goTo(path)} />;
  }
  if (sid === 'KPOP_ARTIST_DETAIL' && artistId) {
    return <ArtistNativeScreen key={artistId} apiBase={apiBase} artistRef={artistId} onNavigate={(path) => goTo(path)} />;
  }
  if (sid === 'KPOP_EVENT_DETAIL' && eventId && abroadEvent !== eventId) {
    return <ShowDetailNativeScreen key={eventId} apiBase={apiBase} eventId={Number(eventId) || undefined} onNavigate={goTo} onBack={goBack} onAbroad={() => setAbroadEvent(eventId)} />;
  }
  // 공연에서 거꾸로 짠 하루.
  if (sid === 'SHOW_COURSE') {
    return <ShowCourseNativeScreen key={eventId} apiBase={apiBase} eventId={Number(eventId) || undefined} onNavigate={(path) => goTo(path)} onBack={goBack} />;
  }
  if (sid === 'KPOP_EVENTS') {
    return <KpopEventsNativeScreen key={artistId || ''} apiBase={apiBase} initialArtistId={artistId || ''} onNavigate={(path) => goTo(path)} />;
  }
  if (sid === 'TOUR_EXPLORE') {
    return (
      <TourExploreNativeScreen
        key={`${area || ''}/${category || ''}`}
        apiBase={apiBase}
        initialArea={area}
        initialCategory={category}
        onNavigate={(path) => goTo(path)}
      />
    );
  }

  // 코스 만들기: ?from=saved opens on 저장한 장소, the web's own address for it.
  if (sid === 'ROUTE_PLANNER') {
    return <RoutePlannerNativeScreen key={from || ''} apiBase={apiBase} initialMode={from} onNavigate={(path) => goTo(path)} />;
  }

  // The web draws KPOP_PRODUCTS with its own code (PublicProductCatalogScreen);
  // the metadata version was a dark box that called a list the server refused.
  if (sid === 'KPOP_PRODUCTS') {
    return (
      <KpopProductsNativeScreen
        apiBase={apiBase}
        initial={{ q: q || '', artistId: artistId || '', eventId: eventId || '' }}
        onNavigate={(path) => goTo(path)}
      />
    );
  }

  // The focus screen owns a map, an independently scrollable chat thread and a
  // keyboard-bound composer. The generic page ScrollView made those regions
  // compete for height, so this screen uses its own bounded native layout.
  if (isTravelBotScreen(sid)) {
    return <KrideFocusNativeScreen apiBase={apiBase} onBack={() => router.back()} onNavigate={(path) => goTo(path)} />;
  }

  // The three language chats are one screen. The key starts over for another
  // account, so nobody sees the conversation of the person before them.
  if (CHAT_SCREENS[sid]) {
    return <LanguageChatNativeScreen key={`${sid}:${userSqno}`} apiBase={apiBase} initialLanguage={CHAT_SCREENS[sid]} />;
  }

  // COMMUNITY_LIST predates the newer SDUI screen migrations and is already
  // linked from MAIN_PAGE. Render its native workflow directly so mobile post,
  // comment, like/follow, and report actions remain usable even when a target
  // environment has not received optional community presentation metadata.
  if (sid === 'COMMUNITY_LIST') {
    return <CommunityNativeScreen apiBase={apiBase} onBack={() => router.back()} />;
  }

  // The loading/error screens double as a diagnostic surface: release APKs
  // give us no logs, so the target server and failure reason must be readable
  // on the device itself.
  if (isLoading) {
    return (
      <View className="flex-1 items-center justify-center px-6">
        <Text>불러오는 중…</Text>
        <Text className="mt-2 text-xs text-neutral-400">
          {sid} · {publicApiOrigin(apiBase)}
        </Text>
      </View>
    );
  }
  if (error) {
    const failure = summarizeMobileFailure(error);
    return (
      <View className="flex-1 items-center justify-center px-6">
        <Text className="text-red-600">화면을 불러오지 못했습니다.</Text>
        <Text className="mt-2 text-center text-xs text-neutral-500">
          {sid} · {publicApiOrigin(apiBase)}
        </Text>
        <Text className="mt-1 text-center text-xs text-neutral-400">
          {failure.message} 진단 코드: {failure.code}
        </Text>
      </View>
    );
  }

  // Nothing in this screen's metadata can be drawn: say so instead of leaving
  // the page blank. A saved login is read first, because the server sends
  // login-only rows once the session is back.
  if (data && isHydrated && !hasDrawableNode(data, mobileComponentMap)) {
    return <EmptyScreenNotice onHome={goHome} />;
  }

  const step = introStep(sid);
  const kpopTab = kpopTabOf(sid);
  const engine = (
    <DynamicEngine
      metadata={metadata}
      screenId={sid}
      pageData={dynamicPageData}
      formData={page.formData}
      setFormData={page.setFormData}
      onChange={page.handleChange}
      onAction={page.handleAction}
      apiBase={apiBase}
      primitives={rnPrimitives}
      componentMap={mobileComponentMap}
    />
  );

  return (
    <>
      <ScrollView className="flex-1 bg-[#fdfbf7]">
        <View className="px-5 pb-10 pt-16">
          <Text className="mb-6 text-2xl font-bold text-kride">KRIDE</Text>
          {step > 0 ? (
            <View testID="intro-progress" className="mb-4 gap-2">
              <View className="flex-row items-center justify-between">
                <Text className="text-sm font-semibold text-gray-600">여행 준비</Text>
                <Text className="text-sm font-bold text-gray-700">{`${step} / ${INTRO_STEPS.length}`}</Text>
              </View>
              <View className="h-1.5 w-full overflow-hidden rounded-full bg-gray-200">
                <View className="h-full rounded-full bg-kride" style={{ width: `${(step / INTRO_STEPS.length) * 100}%` }} />
              </View>
            </View>
          ) : null}
          {kpopTab ? <KpopTabs selected={kpopTab} selectedOpensList onNavigate={(path) => goTo(path)} /> : null}
          <LightSurfaceContext.Provider value={isLightSurfaceScreen(sid)}>
            {step > 0 ? (
              <View className="overflow-hidden rounded-2xl border border-gray-200 bg-white">{engine}</View>
            ) : (
              engine
            )}
          </LightSurfaceContext.Provider>
        </View>
      </ScrollView>
      <AddressSearchModal
        visible={postcodeApply != null}
        apiBase={addressApiBase}
        onComplete={(result) => {
          postcodeApply?.(result);
          setPostcodeApply(null);
        }}
        onClose={() => setPostcodeApply(null)}
      />
    </>
  );
}
