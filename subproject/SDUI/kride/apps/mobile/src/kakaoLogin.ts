// String-based on purpose. This started as a workaround for Hermes' incomplete
// URL/URLSearchParams on RN 0.74; RN 0.88 ships a complete URL, but the string
// handling is kept so one code path serves every binary still in the field.
const KAKAO_AUTHORIZE_PREFIX = 'https://kauth.kakao.com/oauth/authorize';

/**
 * The LOGIN_PAGE metadata carries one shared Kakao authorize URL for web and
 * mobile. The server's callback keys on `state`: no state → web cookie redirect,
 * `state=app` → 302 to the kride:// deep link that returns the user to this app.
 * Tag the URL right before opening it so the DB row stays platform-neutral.
 */
export const withKakaoAppState = (url: string): string => {
  if (!url.startsWith(KAKAO_AUTHORIZE_PREFIX)) return url;
  if (/[?&]state=/.test(url)) return url;
  return `${url}${url.includes('?') ? '&' : '?'}state=app`;
};

/**
 * Kakao sign-in address for the app: the server's own authorize endpoint.
 *
 * The LOGIN_PAGE metadata row still carries the old seeded URL (V22/V56: an
 * old app key and the retired yerin.duckdns.org callback). Kakao answers that
 * key with KOE101, so the 0.3.4 app could not sign in (2026-12-18). The server
 * endpoint builds the URL from the key and callback it is actually configured
 * with, so the app no longer depends on what the DB row says.
 */
export const appKakaoLoginUrl = (apiBase: string): string => `${apiBase}/api/kakao/authorize?state=app`;

/** External links from metadata: a Kakao authorize URL goes through the server instead. */
export const toAppExternalUrl = (url: string, apiBase: string): string =>
  url.startsWith(KAKAO_AUTHORIZE_PREFIX) && apiBase ? appKakaoLoginUrl(apiBase) : withKakaoAppState(url);
