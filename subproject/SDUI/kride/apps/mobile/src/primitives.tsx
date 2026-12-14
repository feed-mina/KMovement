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
  'bento-card-login-banner': 'min-h-0 flex-row items-center gap-3 border border-[#f5d9d2] bg-[#fff0f1] py-4',
  'bento-card-login-banner__body': 'flex-1 gap-1',
  'bento-card-login-banner__title': 'text-sm font-semibold text-gray-900',
  'bento-card-login-banner__link': 'text-sm font-bold text-kride',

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

  'kpop-screen': 'w-full gap-5 bg-[#141414]',
  'kpop-title': 'text-3xl font-extrabold text-white',
  'kpop-subtitle': 'text-sm leading-5 text-neutral-300',
  'kpop-grid': 'w-full gap-3',
  'kpop-list': 'w-full gap-3',
  'kpop-primary-btn': 'mt-2 bg-kride',
};

const translateClassName = (className?: string) => {
  if (!className) return undefined;
  const translated = className
    .split(/\s+/)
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
    names.has('resend-link')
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
  return onPress ? (
    <Pressable className={resolved} onPress={onPress} testID={testID}>
      {children}
    </Pressable>
  ) : (
    <View className={resolved} testID={testID}>
      {children}
    </View>
  );
};

const Txt: PrimitiveRegistry['Txt'] = ({ className, children, testID }) => (
  <Text className={useScreenClassName(className)} testID={testID}>
    {children}
  </Text>
);

const Btn: PrimitiveRegistry['Btn'] = ({ className, children, onPress, testID }) => {
  const light = useLightSurface();
  const textClass = buttonTextClassName(className);
  return (
    <Pressable className={useScreenClassName(className)} onPress={onPress} testID={testID}>
      <Text className={light ? lightenClassName(textClass) : textClass}>{children}</Text>
    </Pressable>
  );
};

export const rnPrimitives: PrimitiveRegistry = { Box, Txt, Btn };
