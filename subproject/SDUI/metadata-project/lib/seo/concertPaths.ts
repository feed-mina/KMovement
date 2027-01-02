import type { Lang } from '@/lib/kpop/showLang';

/** 검색으로 들어오는 공연 화면의 주소. 브라우저에서 도는 화면도 쓰므로, 서버에서만 되는 코드를 여기 넣지 않는다. */
const PREFIX: Record<Lang, string> = { ko: '', en: '/en', ja: '/ja', 'zh-Hant': '/zh-hant' };
/** 언어를 주면 그 언어의 주소를 돌려준다. */
export type PathOf = (lang: Lang) => string;

export const concertsPath = (lang: Lang = 'ko') => `${PREFIX[lang]}/concerts`;
export const concertPath = (id: number, lang: Lang = 'ko') => `${PREFIX[lang]}/concerts/${id}`;
export const artistPath = (id: number, lang: Lang = 'ko') => `${PREFIX[lang]}/artists/${id}`;
/** 같은 화면의 언어별 주소. 검색 사이트가 언어에 맞는 쪽을 보여 주고, 맞는 언어가 없으면 영어를 보여 주게 한다. */
export const languagePaths = (path: PathOf): Record<Lang | 'x-default', string> =>
    ({ ko: path('ko'), en: path('en'), ja: path('ja'), 'zh-Hant': path('zh-Hant'), 'x-default': path('en') });
