/**
 * Artist photos for the onboarding cards (KRIDE_INTRO2).
 *
 * The server gives web paths like `/artists/BTS.jpg`: files in the website's
 * public folder (metadata-project/public/artists). The app has no such folder,
 * so it asks the website for them. The website and the API share one host, so
 * the origin comes from the API address unless EXPO_PUBLIC_WEB_BASE says
 * otherwise (same rule as webScreenUrl).
 *
 * Some originals are very large (one is about 40 MB), so the first choice is
 * the website's image resizer (`/_next/image`, 256 px). If that fails the card
 * tries the original file, and after that shows initials like the web.
 */

// Same list as metadata-project/lib/kride/artistImages.ts: only files that exist.
const PACKAGED_FILES = [
  'ATEEZ.jpg', 'BLACKPINK.jpg', 'BTOB.jpg', 'BTS.jpg', 'EXO.jpg', 'GDragon.jpg', 'GOT7.jpg',
  "Girls' Generation.jpg", 'ITZY.jpg', 'IU.jpg', 'IVE.jpg', 'LE SSERAFIM.jpg', 'MAMAMOO.jpg',
  'NCT 127.jpg', 'NCT.jpg', 'NewJeans.jpg', 'OH MY GIRL.jpg', 'Red Velvet.jpg', 'SEVENTEEN.jpg',
  'SHINee.jpg', 'SUPER JUNIOR.jpg', 'Stray Kids.jpg', 'TVXQ.jpg', 'TWICE.jpg', 'aespa.jpg',
];
const AVAILABLE = new Set(PACKAGED_FILES.map((name) => `/artists/${name}`));

/** Mirrors the web's artistImageSource: never guesses a missing file. */
export const artistImagePath = (value: unknown, name: string, useArtistFallback = true): string => {
  const fallback = useArtistFallback && AVAILABLE.has(`/artists/${name}.jpg`) ? `/artists/${name}.jpg` : '';
  if (typeof value !== 'string' || !value) return fallback;
  if (!value.startsWith('/artists/')) return value;
  try {
    const decoded = decodeURI(value);
    return AVAILABLE.has(decoded) ? decoded : fallback;
  } catch {
    return fallback;
  }
};

export const webOrigin = (apiBase: string) => {
  const fromEnv = process.env.EXPO_PUBLIC_WEB_BASE;
  if (fromEnv) return fromEnv.replace(/\/$/, '');
  try {
    return new URL(apiBase).origin;
  } catch {
    return '';
  }
};

/** Addresses to try in order. Empty means "show initials". */
export const artistImageCandidates = (value: unknown, name: string, apiBase: string): string[] => {
  const path = artistImagePath(value, name);
  if (!path) return [];
  if (/^https?:\/\//.test(path)) return [path];
  if (!path.startsWith('/')) return [];
  const origin = webOrigin(apiBase);
  if (!origin) return [];
  const encoded = encodeURI(path);
  return [
    `${origin}/_next/image?url=${encodeURIComponent(encoded)}&w=256&q=75`,
    `${origin}${encoded}`,
  ];
};

/** Same initials as the web's artistInitials ("MONSTA X" → "MX", "TXT" → "TX"). */
export const artistInitials = (name: string): string => {
  // Letters, digits and Hangul only (kept simple so every JS engine runs it).
  const cleaned = (name || '').replace(/[^A-Za-z0-9\u3131-\u318E\uAC00-\uD7A3 ]/g, ' ').trim();
  if (!cleaned) return '?';
  const words = cleaned.split(/\s+/).filter(Boolean);
  const raw = words.length >= 2 ? words[0][0] + words[1][0] : cleaned.slice(0, 2);
  return raw.toUpperCase();
};
