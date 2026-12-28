import { createContext, useContext } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { PrimitiveRegistry } from '@kride/core';
import { lightenClassName, useLightSurface } from './tone';

const CLASS_MAP: Record<string, string> = {
  'engine-container': 'w-full',
  'content-area': 'w-full gap-4',
  'flex-row-layout': 'flex-row flex-wrap',
  'flex-col-layout': 'flex-col',
  // No default text color: metadata carries its own (`text-white` on the dark
  // INTRO screens), and a baked-in gray-900 can win the class conflict and
  // vanish against black backgrounds. RN's default text color is black anyway.
  'text-field': 'text-base',
  'btn-field': 'min-h-12 items-center justify-center rounded-xl px-4 py-3',
  'content-btn': 'min-h-12 items-center justify-center rounded-xl px-4 py-3',

  MAIN_SECTION: 'min-h-full w-full items-center justify-center gap-3',
  LOGIN_SECTION: 'w-full gap-4',
  SNS_SECTION: 'mt-4 w-full gap-3',
  EMAIL_SUB_GROUP: 'w-full gap-2',
  PW_SUB_GROUP: 'w-full gap-2',
  'group-LOGIN_SECTION': 'w-full gap-4',
  'group-SNS_SECTION': 'mt-4 w-full gap-3',
  'group-EMAIL_SUB_GROUP': 'w-full gap-2',
  'group-PW_SUB_GROUP': 'w-full gap-2',

  label_email: 'text-sm font-semibold text-gray-700',
  label_pw: 'text-sm font-semibold text-gray-700',
  login_form: 'w-full gap-3',
  'login_form-input': 'w-full',
  login_form_button: 'mt-2 bg-kride',
  'signup-nav': 'mt-3 border border-kride bg-transparent',
  'kakao-button': 'mt-3 bg-[#FEE500]',

  // REGISTER_PAGE / VERIFY_CODE_PAGE. Base BUTTON leaves have no background of
  // their own, so anything unmapped renders white-on-white (invisible).
  REG_ID_ROW: 'w-full items-stretch gap-2',
  INFO_SECTION: 'w-full gap-3',
  'mt-30': 'mt-6 w-full gap-3',
  'mt-40': 'mt-8 w-full gap-3',
  reg_id_check: 'shrink-0 bg-kride',
  reg_addr_btn: 'bg-kride',
  reg_submit: 'mt-2 bg-kride',
  'verify-submit-btn': 'mt-2 bg-kride',
  'resend-link': 'mt-1 border border-kride bg-white',

  'main-bento': 'w-full flex-row flex-wrap gap-3 bg-[#fff7f2] p-4',
  'bento-card': 'min-h-36 rounded-2xl p-5',
  'bento-card-appointment': 'border border-gray-200 bg-white',
  'bento-card-no-goal': 'items-center justify-center gap-3 border border-[#f5d9d2] bg-[#fff7f2]',
  'bento-card-content': 'justify-between bg-kride',
  'bento-card-login': 'justify-between bg-[#8B0610]',
  'bento-card-dark': 'justify-between bg-gray-950',
  'bento-card-title': 'text-lg font-bold text-white',
  'bento-card-desc': 'text-sm text-white/80',
  'bento-card-icon': 'text-2xl text-white',
  'bento-card-arrow': 'mt-3 self-start rounded-full bg-white/20 px-3 py-2',
  'bento-card-tag': 'self-start rounded-full bg-white/15 px-3 py-1',
  'col-span-2': 'w-full',
  'col-span-3': 'w-full',

  // MAIN_PAGE KRIDE hero card (V51). The web renders these via custom CSS in
  // metadata-project/app/styles/pages.css, which NativeWind can't read — so the
  // card fell back to unstyled black-on-white text. Translate to utilities here.
  // The web background is a red-glow gradient on near-black; a multi-stop
  // gradient isn't expressible as a className, so approximate with a solid dark
  // fill. (`bento-card` already supplies rounded corners, min height, padding.)
  'bento-card-kride': 'justify-center bg-[#1a0a0c]',
  'bento-card-kride__kicker': 'font-mono text-[11px] uppercase tracking-widest text-kride',
  'bento-card-kride__title': 'my-1 text-3xl font-extrabold leading-tight text-white',
  'bento-card-kride__desc': 'text-[13px] leading-relaxed text-white/70',
  'bento-card-kride__cta': 'mt-4 self-start rounded-full bg-kride px-[18px] py-[10px]',

  // MAIN_PAGE V124: K-POP card became a light "feature tile" and the login card a
  // one-line banner. Their classes were never mapped, so the tile's title and
  // CTA rendered in the Btn default white on the white page (invisible).
  'bento-card-tile': 'gap-1 border border-gray-200 bg-white',
  'bento-card-tile-kpop': '',
  'bento-card-tile__kicker': 'text-[11px] font-bold uppercase tracking-widest text-kride',
  'bento-card-tile__title': 'text-lg font-bold text-gray-900',
  'bento-card-tile__desc': 'text-sm leading-5 text-gray-600',
  'bento-card-tile__cta': 'mt-3 min-h-11 self-start rounded-full border border-kride bg-white px-4 py-2',
  // Web pages.css: one pink strip (14px 20px padding, 12px corners), the title
  // and the link side by side, and the round arrow hidden. See OVERRIDES below.
  'bento-card-login-banner': 'border border-[#f5c2c5] bg-[#fdecee]',
  'bento-card-login-banner__body': 'w-full flex-row flex-wrap items-center justify-between gap-x-3 gap-y-2',
  'bento-card-login-banner__title': 'shrink text-[15px] font-bold text-gray-900',
  'bento-card-login-banner__link': 'text-[15px] font-extrabold text-[#8B0610]',

  // LOGIN_PAGE's old metadata password toggle. PasswordLeaf already draws its
  // own 보기/숨기기 control; this stray BUTTON rendered as white text on white.
  pw_toggle_btn: 'hidden',

  'diary-nav1': 'my-2 w-full max-w-[300px] bg-kride',
  'diary-nav2': 'my-2 w-full max-w-[300px] border border-kride bg-white',
  'diary-btn-primary': 'mb-3 w-[250px] bg-kride',
  'diary-btn-secondary': 'mb-3 w-[250px] border border-kride bg-white',

  // ADMIN_DASHBOARD (V71) — grids gain spacing; cards style themselves.
  'admin-dashboard-page': 'w-full gap-4',
  'admin-dashboard-header': 'w-full gap-1',
  'admin-dashboard-title': 'text-2xl font-extrabold text-gray-950',
  'admin-dashboard-subtitle': 'text-sm text-gray-500',
  'admin-dashboard-metrics': 'w-full gap-3',
  'admin-dashboard-charts': 'w-full gap-3',

  // INTRO2/INTRO3 grids (web KRIDE.css): artists 3 per row, regions 4 per row.
  // The engine puts the grid class on one wrapper and `grid-item-<id>` on each cell.
  'kride-artist-grid': 'w-full flex-row flex-wrap',
  'kride-region-grid': 'w-full flex-row flex-wrap',
  'grid-item': '',
  // INTRO1 (web KRIDE.css): a gap under the subtitle, 0.625rem between choices.
  'kride-intro1-sub': 'mb-6 mt-2 text-base leading-6',
  'kride-intro1-buttons': 'w-full gap-2.5',
  'grid-item-intro2_artist_grid': 'w-1/3 px-0.5 pb-5',
  'grid-item-intro3_region_grid': 'w-1/4 p-1.5',

  // Light like the web's K-POP pages; this used to be a black box (#141414).
  'kpop-screen': 'w-full gap-5',
  'kpop-title': 'text-3xl font-extrabold leading-10 text-gray-900',
  'kpop-subtitle': 'text-sm leading-5 text-gray-600',
  'kpop-grid': 'w-full gap-3',
  'kpop-list': 'w-full gap-3',
  'kpop-primary-btn': 'mt-2 bg-kride',
  'kpop-back-btn': 'border border-gray-300 bg-white',
};

/**
 * Classes that must replace, not join, what the metadata brings along. Two
 * utilities for the same property (min-h-36 + min-h-0, px-6 + p-8) don't
 * reliably resolve in order under NativeWind, so these groups get one fixed set.
 */
const OVERRIDES: Array<[RegExp, string]> = [
  // Onboarding steps 1~5. Web kride-unified.css draws each step as one card with
  // roomy inner padding; the old dark metadata adds min-h-screen/bg-black/px-6.
  [/^group-intro[1-5]_root$/, 'w-full flex-col px-7 pb-8 pt-9'],
  // Home login strip: bento-card's min-h-36/p-5 made it a tall box.
  [/^bento-card-login-banner$/, 'w-full flex-row items-center rounded-xl border border-[#f5c2c5] bg-[#fdecee] px-5 py-3.5'],
  // Its body is a COLUMN group in the metadata; the web lays it out as one row.
  [/^bento-card-login-banner__body$/, 'flex-1 flex-row flex-wrap items-center justify-between gap-x-3 gap-y-1'],
  // Home AI chat cards (V65). Web pages.css draws them as light cream/pink tiles
  // with a 1.5px beige border; unmapped, the shared bento-card-title stayed
  // white on the cream page, so both cards read as empty.
  [/^bento-card-ai-en$/, 'min-h-[130px] w-full justify-center rounded-2xl border-[1.5px] border-[#EAE5D9] bg-[#FDFBF7] p-5'],
  [/^bento-card-ai-ja$/, 'min-h-[130px] w-full justify-center rounded-2xl border-[1.5px] border-[#EAE5D9] bg-[#FFF5F6] p-5'],
  // Their ROW grid becomes one column below 1000px on the web.
  [/^main-ai-chat-grid$/, 'w-full flex-col gap-3'],
];

/**
 * Text colour inside a light AI chat card. On the web the title and the line
 * under it inherit the card's colour (near-black, or KRIDE dark red); React
 * Native text doesn't inherit, so the card hands its tone down.
 */
type CardTone = 'ai-en' | 'ai-ja';
const CardToneContext = createContext<CardTone | null>(null);
const TONE_TEXT: Record<CardTone, { title: string; desc: string }> = {
  'ai-en': { title: 'text-lg font-bold text-[#0A0A0A]', desc: 'text-[13px] leading-5 text-[#454340]' },
  'ai-ja': { title: 'text-lg font-bold text-[#8B0610]', desc: 'text-[13px] leading-5 text-[#A8444C]' },
};
const cardToneOf = (className?: string): CardTone | null =>
  hasClass(className, 'bento-card-ai-en') ? 'ai-en' : hasClass(className, 'bento-card-ai-ja') ? 'ai-ja' : null;

/** Web pages.css hides the round arrow inside the login strip; the link already says →. */
const HideCardArrowContext = createContext(false);
const hasClass = (className: string | undefined, name: string) =>
  (className || '').split(/\s+/).includes(name);

export const translateClassName = (className?: string) => {
  if (!className) return undefined;
  const names = className.split(/\s+/).filter(Boolean);
  const override = OVERRIDES.find(([pattern]) => names.some((name) => pattern.test(name)));
  if (override) return override[1];
  const translated = names
    .flatMap((name) => (CLASS_MAP[name] || name).split(/\s+/))
    .filter(Boolean);
  return Array.from(new Set(translated)).join(' ');
};

const buttonTextClassName = (className?: string) => {
  const names = new Set((className || '').split(/\s+/).filter(Boolean));
  if (
    names.has('kakao-button') ||
    names.has('signup-nav') ||
    names.has('diary-nav2') ||
    names.has('diary-btn-secondary') ||
    names.has('resend-link') ||
    names.has('kpop-back-btn')
  ) {
    return 'text-center font-bold text-gray-950';
  }
  if (names.has('bento-card-tile__cta') || names.has('bento-card-login-banner__link') || names.has('bento-card-arrow')) {
    return 'text-center font-bold text-kride';
  }
  return 'text-center font-bold text-white';
};

/**
 * React Native implementations of the platform-neutral primitive contract.
 * className is resolved by NativeWind, keeping the server's `css_class` contract
 * identical to the web renderer.
 */
const useScreenClassName = (className?: string) => {
  const light = useLightSurface();
  const translated = translateClassName(className);
  return light ? lightenClassName(translated) : translated;
};

const Box: PrimitiveRegistry['Box'] = ({ className, children, onPress, testID }) => {
  const resolved = useScreenClassName(className);
  const node = onPress ? (
    <Pressable className={resolved} onPress={onPress} testID={testID}>
      {children}
    </Pressable>
  ) : (
    <View className={resolved} testID={testID}>
      {children}
    </View>
  );
  const tone = cardToneOf(className);
  if (tone) return <CardToneContext.Provider value={tone}>{node}</CardToneContext.Provider>;
  return hasClass(className, 'bento-card-login-banner') ? (
    <HideCardArrowContext.Provider value>{node}</HideCardArrowContext.Provider>
  ) : (
    node
  );
};

/** Web pages.css `.premium-badge::after`: a small amber PREMIUM tag after the title. */
const PremiumBadge = () => (
  <View testID="premium-badge" className="rounded bg-[#E08A0B] px-1.5 py-0.5">
    <Text className="text-[9px] font-bold tracking-wider text-white">PREMIUM</Text>
  </View>
);

const Txt: PrimitiveRegistry['Txt'] = ({ className, children, testID }) => {
  const resolved = useScreenClassName(className);
  // V10 turned the card arrows into TEXT, so the strip's arrow arrives here.
  const hideArrow = useContext(HideCardArrowContext);
  const tone = useContext(CardToneContext);
  if (hideArrow && hasClass(className, 'bento-card-arrow')) return null;
  let textClass = resolved;
  if (tone && hasClass(className, 'bento-card-title')) textClass = TONE_TEXT[tone].title;
  else if (tone && hasClass(className, 'bento-card-desc')) textClass = TONE_TEXT[tone].desc;
  const text = (
    <Text className={textClass} testID={testID}>
      {children}
    </Text>
  );
  if (!hasClass(className, 'premium-badge')) return text;
  return (
    <View className="mb-1 flex-row flex-wrap items-center gap-1.5">
      {text}
      <PremiumBadge />
    </View>
  );
};

const Btn: PrimitiveRegistry['Btn'] = ({ className, children, onPress, testID }) => {
  const light = useLightSurface();
  const hideArrow = useContext(HideCardArrowContext);
  const resolved = useScreenClassName(className);
  const textClass = buttonTextClassName(className);
  if (hideArrow && hasClass(className, 'bento-card-arrow')) return null;
  return (
    <Pressable className={resolved} onPress={onPress} testID={testID}>
      <Text className={light ? lightenClassName(textClass) : textClass}>{children}</Text>
    </Pressable>
  );
};

export const rnPrimitives: PrimitiveRegistry = { Box, Txt, Btn };
