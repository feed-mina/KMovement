/**
 * 공연 한 건을 읽고 묶는 규칙. 웹(metadata-project/lib/kpop)과 앱(kride/apps/mobile/src/concerts)이
 * 글자 하나까지 같은 파일을 쓴다. 한쪽을 고치면 다른 쪽도 같이 고친다(tests/lib/concertsSync.test.ts 가 지킨다).
 * 화면도 저장도 모르는 순수한 함수만 둔다.
 */
import { FORMAT, inLang, type Lang, type Names } from './showLang';

export type { Lang };

/** 공연 목록(/api/v1/kpop/event-feed)과 상세(/api/v1/kpop/events/{id})가 주는 한 줄 = 공연 한 회. */
export type ShowRow = {
  id: number;
  artistId?: number;
  artistNameKo?: string | null;
  titleKo?: string | null;
  titleEn?: string | null;
  date?: string | null;
  region?: string | null;
  venue?: string | null;
  officialUrl?: string | null;
  description?: string | null;
  geography?: string | null;
  followed?: boolean;
  // 2027-01-02 부터 표에 있는 칸(V141). 값이 있을 때만 오고, 예전 서버는 보내지 않는다.
  startTime?: string | null;
  venueAddress?: string | null;
  venueLat?: number | null;
  venueLng?: number | null;
  priceMin?: number | null;
  priceMax?: number | null;
  priceText?: string | null;
  ageLimit?: string | null;
  ticketSeller?: string | null;
  ticketUrl?: string | null;
  ticketUrlGlobal?: string | null;
  saleOpens?: SaleOpen[] | null;
  actKo?: string | null;
  actEn?: string | null;
  actNote?: string | null;
  sourceKind?: string | null;
  checkedOn?: string | null;
  /** KOPIS 공연 번호. 이 값이 있는 공연을 보여 주는 화면은 맨 아래에 KOPIS 출처를 적는다. */
  kopisId?: string | null;
};

// ── 확인한 곳의 종류 ─────────────────────────────────────────
export type SourceKind = 'official' | 'seller' | 'public' | 'reference';

const HOSTS: Array<[SourceKind, string[]]> = [
  ['seller', ['nol.yanolja.com', 'world.nol.com', 'nol.interpark.com', 'tickets.interpark.com', 'ticket.yes24.com', 'ticket.melon.com', 'tkglobal.melon.com', 'ticketlink.co.kr', 'ticket.29cm.co.kr']],
  ['public', ['kopis.or.kr', 'visitkorea.or.kr']],
  ['official', ['weverse.io', 'jype.com', 'kqent.com', 'bstage.in', 'berriz.in', 'ksponco.or.kr', 'ibighit.com', 'ygfamily.com', 'smtown.com', 'smentertainment.com', 'pledis.co.kr', 'starship-ent.com', 'cubeent.co.kr']],
];
const KIND_WORDS: Record<string, SourceKind> = { '공식 공지': 'official', 예매처: 'seller', '공공 자료': 'public', '참고 글': 'reference' };
const KIND_CODES: Record<string, SourceKind> = { OFFICIAL: 'official', SELLER: 'seller', PUBLIC: 'public', REFERENCE: 'reference' };

const hostOf = (url?: string | null): string => /^https:\/\/([^/?#:]+)/i.exec(String(url ?? ''))?.[1].toLowerCase() ?? '';

/** 링크로 열어도 되는 주소인지. http 와 형식이 틀린 주소는 링크로 만들지 않는다. */
export const isHttps = (url?: string | null): url is string => hostOf(url) !== '';

/**
 * 공식 공지 · 예매처 · 공공 자료 · 참고 글. 주소가 없으면 undefined.
 * 사람이 확인하고 적은 말(설명의 "확인처")이 있으면 그것을 믿고, 없으면 주소로 나눈다.
 * 모르는 주소(위키·기사·팬 정리)는 참고 글이다. 공식이라고 짐작하지 않는다.
 */
export const sourceKind = (url?: string | null, description?: string | null): SourceKind | undefined => {
  const host = hostOf(url);
  if (!host) return undefined;
  const written = KIND_WORDS[fact(description, '확인처') ?? ''];
  if (written) return written;
  return HOSTS.find(([, hosts]) => hosts.some((item) => host === item || host.endsWith(`.${item}`)))?.[0] ?? 'reference';
};

export const SOURCE_LABEL: Record<Lang, Record<SourceKind, string>> = {
  ko: { official: '공식 공지', seller: '예매처', public: '공공 자료', reference: '참고 글' },
  en: { official: 'Official notice', seller: 'Ticket seller', public: 'Public data', reference: 'Reference' },
  ja: { official: '公式発表', seller: '予約サイト', public: '公共データ', reference: '参考ページ' },
  'zh-Hant': { official: '官方公告', seller: '售票網站', public: '公共資料', reference: '參考文章' },
};

// ── 설명에 적힌 값 ───────────────────────────────────────────
// 표에 칸이 생기기 전에는 시작 시간·가격·예매처를 설명에 "이름 값 / 이름 값" 으로 적었다(V140).
// 공개된 앱이 읽을 수 있게 서버는 지금도 설명을 같은 모양으로 함께 적는다. 화면은 칸을 먼저 쓴다(rowFacts).
const parts = (description?: string | null): string[] => String(description ?? '').split(' / ').map((item) => item.trim()).filter(Boolean);
const facts = (description: string | null | undefined, name: string): string[] =>
  parts(description).filter((item) => item.startsWith(`${name} `)).map((item) => item.slice(name.length + 1).trim()).filter(Boolean);
const fact = (description: string | null | undefined, name: string): string | undefined => facts(description, name)[0];

export type SaleOpen = { label: string; date: string; time: string };
export type ShowFacts = {
  /** HH:mm. 모르면 undefined 이고 화면은 "확인 중" 이라고 적는다. */
  time?: string;
  priceMin?: number;
  priceMax?: number;
  age?: string;
  /** 무대에 서는 멤버나 유닛: "EXO-KASE". */
  act?: string;
  /** 무대 이름을 로마자로: "KAI". 한글이 섞였으면 쓰지 않는다. */
  actEn?: string;
  /** "엑소 유닛, 카이·세훈" */
  actNote?: string;
  seller?: string;
  ticketUrl?: string;
  globalUrl?: string;
  checkedOn?: string;
  opens: SaleOpen[];
  /** 좌석마다 다른 가격: "R석 165,000원, S석 143,000원". */
  seats?: string;
  /** 공연장 주소와 좌표. 우리 공연장 표(venues.ts)에 없는 곳도 길을 안내할 수 있게 한다. */
  address?: string;
  lat?: number;
  lng?: number;
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
const HANGUL = /[가-힣]/;

export const parseShowFacts = (description?: string | null): ShowFacts => {
  const time = fact(description, '시작');
  const price = /^([\d,]+)(?:~([\d,]+))?원$/.exec(fact(description, '가격') ?? '');
  const act = /^(.+?)(?: \((.+)\))?$/.exec(fact(description, '무대') ?? '');
  const seller = /^(.*?)\s*(https:\/\/\S+)?$/.exec(fact(description, '예매처') ?? '');
  const globalUrl = fact(description, '해외 예매');
  const checkedOn = fact(description, '확인한 날');
  const won = (value?: string) => (value ? Number(value.replace(/,/g, '')) : undefined);
  const priceMin = won(price?.[1]);
  return {
    time: time && CLOCK.test(time) ? time : undefined,
    priceMin,
    priceMax: won(price?.[2]) ?? priceMin,
    age: fact(description, '나이'),
    act: act?.[1],
    actNote: act?.[2],
    seller: seller?.[1] || undefined,
    ticketUrl: isHttps(seller?.[2]) ? seller?.[2] : undefined,
    globalUrl: isHttps(globalUrl) ? globalUrl : undefined,
    checkedOn: checkedOn && DATE.test(checkedOn) ? checkedOn : undefined,
    opens: facts(description, '예매 열림').flatMap((item): SaleOpen[] => {
      const found = /^(.+) (\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})$/.exec(item);
      return found && CLOCK.test(found[3]) ? [{ label: found[1], date: found[2], time: found[3] }] : [];
    }),
  };
};

const written = (value?: string | null): string | undefined => String(value ?? '').trim() || undefined;
const amount = (value?: number | null): number | undefined => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined);

/** 공연 한 회의 값. 표의 칸을 먼저 쓰고, 칸이 비었으면 설명에서 읽는다. */
export const rowFacts = (row: ShowRow): ShowFacts => {
  const old = parseShowFacts(row.description);
  const time = written(row.startTime);
  const checkedOn = written(row.checkedOn);
  const priceMin = amount(row.priceMin);
  const act = written(row.actKo);
  const actEn = written(row.actEn);
  const lat = row.venueLat;
  const lng = row.venueLng;
  const opens = (Array.isArray(row.saleOpens) ? row.saleOpens : []).filter((open) => open?.label && DATE.test(open.date) && CLOCK.test(open.time));
  return {
    ...old,
    time: time && CLOCK.test(time) ? time : old.time,
    ...(priceMin === undefined ? {} : { priceMin, priceMax: amount(row.priceMax) ?? priceMin }),
    age: written(row.ageLimit) ?? old.age,
    ...(act ? { act, actNote: written(row.actNote), actEn: actEn && !HANGUL.test(actEn) ? actEn : undefined } : {}),
    seller: written(row.ticketSeller) ?? old.seller,
    ticketUrl: isHttps(row.ticketUrl) ? row.ticketUrl : old.ticketUrl,
    globalUrl: isHttps(row.ticketUrlGlobal) ? row.ticketUrlGlobal : old.globalUrl,
    checkedOn: checkedOn && DATE.test(checkedOn) ? checkedOn : old.checkedOn,
    opens: opens.length > 0 ? opens : old.opens,
    seats: written(row.priceText),
    address: written(row.venueAddress),
    ...(Number.isFinite(lat) && Number.isFinite(lng) ? { lat: Number(lat), lng: Number(lng) } : {}),
  };
};

// ── 회차를 공연 한 건으로 묶기 ───────────────────────────────
export type Round = { id: number; date: string; time?: string };
export type Show = ShowFacts & {
  /** 첫 회의 번호. 상세 화면의 주소로 쓴다. */
  id: number;
  artistId: number;
  /** 등록된 아티스트 이름(팀). */
  artist: string;
  /** 표지와 목록에 적을 이름: 멤버·유닛 공연이면 그 이름. */
  name: string;
  nameEn?: string;
  title: string;
  titleEn?: string;
  region: string;
  venue: string;
  sourceUrl?: string;
  source?: SourceKind;
  /** KOPIS(공연예술통합전산망) 자료가 든 공연. */
  kopis?: boolean;
  followed: boolean;
  rounds: Round[];
};

/** 같은 날 두 번 하는 공연은 이름 끝에 시작 시간이 붙어 있다: "… (16:00)". */
const baseTitle = (title?: string | null) => String(title ?? '').replace(/ \(\d{2}:\d{2}\)$/, '').trim();

/** "태연(Taeyeon)" → "태연". "(여자)아이들" 처럼 앞에 붙은 괄호는 이름이다. */
export const shortName = (name?: string | null): string => String(name ?? '').replace(/(\S)\([^()]*\)$/, '$1').trim();

/**
 * 한국어가 아닌 아티스트 이름. 영어 이름은 표지 글꼴(로마자만 있음)로도 쓴다.
 * 일본어와 중국어 번체는 소속사, 현지 예매처, 현지 기사에서 2027-01-02 에 확인한 표기만 있다. 없으면 영어 이름을 쓴다.
 */
const NAMES: Record<string, Names> = {
  성시경: { en: 'Sung Si Kyung', ja: 'ソン・シギョン', 'zh-Hant': '成始璄' },
  태연: { en: 'Taeyeon', ja: 'TAEYEON', 'zh-Hant': '泰妍' },
  악뮤: { en: 'AKMU' },
  카이: { en: 'KAI' },
  이무진: { en: 'Lee Mujin', ja: 'イ・ムジン', 'zh-Hant': '李茂珍' },
  볼빨간사춘기: { en: 'BOL4', ja: 'BOL4（赤頬思春期）', 'zh-Hant': '臉紅的思春期（BOL4）' },
  '정한 × 조슈아': { en: 'Jeonghan × Joshua', ja: 'JEONGHAN × JOSHUA', 'zh-Hant': '淨漢 × JOSHUA' },
  미연: { en: 'Miyeon', ja: 'MIYEON', 'zh-Hant': '薇娟' },
  쟈니: { en: 'Johnny', ja: 'JOHNNY' },
  이영지: { en: 'Lee Youngji', ja: 'イ・ヨンジ', 'zh-Hant': '李泳知' },
  태용: { en: 'Taeyong', ja: 'TAEYONG', 'zh-Hant': '泰容' },
  임영웅: { en: 'Lim Young Woong', ja: 'イム・ヨンウン', 'zh-Hant': '林英雄' },
  박효신: { en: 'Park Hyo Shin', ja: 'パク・ヒョシン', 'zh-Hant': '朴孝信' },
  백예린: { en: 'Yerin Baek' }, 장원영: { en: 'Jang Wonyoung' }, 차은우: { en: 'Cha Eun Woo' }, 아이유: { en: 'IU' }, 지코: { en: 'ZICO' },
  '(여자)아이들': { en: 'i-dle' }, 에스파: { en: 'aespa' }, 세븐틴: { en: 'SEVENTEEN' }, 엑소: { en: 'EXO' }, 아이브: { en: 'IVE' },
  에이티즈: { en: 'ATEEZ' }, '스트레이 키즈': { en: 'Stray Kids' },
  // 장소에는 그룹 이름이 한국어로 적혀 있다.
  방탄소년단: { en: 'BTS' }, 블랙핑크: { en: 'BLACKPINK' }, 트와이스: { en: 'TWICE' }, 레드벨벳: { en: 'Red Velvet' }, 샤이니: { en: 'SHINee' },
  소녀시대: { en: "Girls' Generation", ja: '少女時代', 'zh-Hant': '少女時代' }, 슈퍼주니어: { en: 'SUPER JUNIOR' }, 아스트로: { en: 'ASTRO' },
  하이라이트: { en: 'HIGHLIGHT' }, 지드래곤: { en: 'G-DRAGON' }, 몬스타엑스: { en: 'MONSTA X' }, 뉴진스: { en: 'NewJeans' }, 엔시티: { en: 'NCT' },
  르세라핌: { en: 'LE SSERAFIM' }, 라이즈: { en: 'RIIZE' }, 보이넥스트도어: { en: 'BOYNEXTDOOR' }, 투모로우바이투게더: { en: 'TOMORROW X TOGETHER' },
  엔하이픈: { en: 'ENHYPEN' }, 있지: { en: 'ITZY' }, 데이식스: { en: 'DAY6' },
};

/** 표지 글꼴(로마자만 있음)로 적을 이름. 모르면 undefined 이고 표지는 한글 이름을 보통 글꼴로 적는다. */
export const englishName = (name?: string | null): string | undefined => {
  const short = shortName(name);
  if (!short) return undefined;
  return NAMES[short]?.en ?? (HANGUL.test(short) ? undefined : short);
};
/** 화면에 적을 아티스트 이름. en 은 공연에 따로 저장된 로마자 이름이다. */
export const artistText = (name: string | null | undefined, lang: Lang, en = englishName(name)): string => {
  const short = shortName(name);
  return inLang(short, { ...NAMES[short], en }, lang);
};

const order = (a: Round, b: Round) => a.date.localeCompare(b.date) || String(a.time ?? '').localeCompare(String(b.time ?? '')) || a.id - b.id;

export const groupShows = (rows: ShowRow[]): Show[] => {
  const found = new Map<string, Show>();
  for (const row of rows) {
    const title = baseTitle(row.titleKo) || baseTitle(row.titleEn);
    if (!Number.isSafeInteger(row.id) || !title || !DATE.test(String(row.date ?? ''))) continue;
    const info = rowFacts(row);
    // 같은 제목으로 다른 달에 또 하는 공연은 KOPIS 번호가 달라서 따로 묶인다.
    const key = written(row.kopisId) ?? `${row.artistId ?? ''}|${title}|${row.venue ?? ''}`;
    const round: Round = { id: row.id, date: String(row.date), time: info.time };
    const known = found.get(key);
    if (known) {
      if (!known.rounds.some((item) => item.id === round.id)) known.rounds.push(round);
      known.followed = known.followed || row.followed === true;
      continue;
    }
    const artist = shortName(row.artistNameKo) || title;
    const name = info.act ?? artist;
    found.set(key, {
      ...info,
      id: row.id,
      artistId: Number(row.artistId ?? 0),
      artist,
      name,
      nameEn: info.actEn ?? englishName(name),
      title,
      titleEn: baseTitle(row.titleEn) || undefined,
      region: String(row.region ?? '').trim(),
      venue: String(row.venue ?? '').trim(),
      sourceUrl: isHttps(row.officialUrl) ? row.officialUrl : undefined,
      source: (isHttps(row.officialUrl) && KIND_CODES[row.sourceKind ?? '']) || sourceKind(row.officialUrl, row.description),
      kopis: Boolean(written(row.kopisId)),
      followed: row.followed === true,
      rounds: [round],
    });
  }
  const shows = [...found.values()];
  for (const show of shows) {
    show.rounds.sort(order);
    show.id = show.rounds[0].id;
  }
  return shows.sort((a, b) => order(a.rounds[0], b.rounds[0]));
};

// ── 날짜 ─────────────────────────────────────────────────────
const DAY_MS = 86_400_000;
const utc = (date: string) => Date.parse(`${date}T00:00:00Z`);

/** 서울 기준 오늘 (YYYY-MM-DD). */
export const koreaToday = (now = new Date()): string => new Date(now.getTime() + 9 * 3_600_000).toISOString().slice(0, 10);
/** 서울 기준 지금, 그날 0시부터 분. */
export const koreaMinutes = (now = new Date()): number => {
  const seoul = new Date(now.getTime() + 9 * 3_600_000);
  return seoul.getUTCHours() * 60 + seoul.getUTCMinutes();
};
export const daysUntil = (date: string, today: string): number => Math.round((utc(date) - utc(today)) / DAY_MS);

/** 아직 안 지난 첫 회. 모두 지났으면 마지막 회. */
export const nextRound = (show: Show, today: string): Round =>
  show.rounds.find((round) => round.date >= today) ?? show.rounds[show.rounds.length - 1];

export const dday = (date: string, today: string, lang: Lang = 'ko'): string => FORMAT[lang].left(daysUntil(date, today));
export const weekday = (date: string, lang: Lang = 'ko'): string => FORMAT[lang].week[new Date(utc(date)).getUTCDay()];
export const monthLabel = (date: string, lang: Lang = 'ko'): string => FORMAT[lang].month(Number(date.slice(5, 7)));
const dayOnly = (date: string, lang: Lang): string => FORMAT[lang].dayOnly(Number(date.slice(8, 10)));
/** "1월 5일" / "Jan 5" */
export const shortDay = (date: string, lang: Lang = 'ko'): string => FORMAT[lang].day(monthLabel(date, lang), dayOnly(date, lang));
/** "2027년 1월 5일" / "Jan 5, 2027" */
export const yearDay = (date: string, lang: Lang = 'ko'): string => FORMAT[lang].year(date.slice(0, 4), shortDay(date, lang));
/** "2027년 1월 5일 화요일" / "Tue, Jan 5, 2027" */
export const fullDate = (date: string, lang: Lang = 'ko'): string => FORMAT[lang].withWeek(yearDay(date, lang), weekday(date, lang));
/** 큰 날짜 숫자 옆에 적는 달과 요일: "1월 토" / "Sat, Jan" */
export const monthWeekday = (date: string, lang: Lang = 'ko'): string =>
  lang === 'ko' ? `${monthLabel(date)} ${weekday(date)}` : FORMAT[lang].withWeek(monthLabel(date, lang), weekday(date, lang));

const uniqueDates = (rounds: Round[]) => [...new Set(rounds.map((round) => round.date))];

/** 표지에 크게 적는 날짜: "15–17", 한 번이면 "12", 달이 바뀌면 "30–1", 이어지지 않으면 "5, 9". */
export const dayRange = (rounds: Round[]): string => {
  const dates = uniqueDates(rounds);
  const day = (date: string) => String(Number(date.slice(8, 10)));
  if (dates.length <= 1) return dates.map(day).join('');
  const joined = daysUntil(dates[dates.length - 1], dates[0]) === dates.length - 1;
  return joined ? `${day(dates[0])}–${day(dates[dates.length - 1])}` : dates.map(day).join(', ');
};
/** "2027년 1월 15–17일" / "Jan 15–17, 2027". 달이 바뀌면 "2027년 1월 30일–2월 1일". */
export const showDays = (rounds: Round[], lang: Lang = 'ko'): string => {
  const first = rounds[0].date;
  const last = rounds[rounds.length - 1].date;
  const days = first.slice(0, 7) === last.slice(0, 7) ? FORMAT[lang].day(monthLabel(first, lang), FORMAT[lang].dayOnly(dayRange(rounds))) : `${shortDay(first, lang)}–${shortDay(last, lang)}`;
  return FORMAT[lang].year(first.slice(0, 4), days);
};
/** "금–일", 이틀이면 "토·일". 중국어는 "週六、日" 처럼 週를 한 번만 적는다. */
export const weekdayRange = (rounds: Round[], lang: Lang = 'ko'): string => {
  const names = uniqueDates(rounds).map((date, index) => (index > 0 ? weekday(date, lang).replace('週', '') : weekday(date, lang)));
  return names.length <= 2 ? names.join(FORMAT[lang].and) : `${names[0]}–${names[names.length - 1]}`;
};

/** "19:00". 영어 화면은 "7:00 PM". */
export const clock = (time: string, lang: Lang = 'ko'): string => FORMAT[lang].clock(time);
/** "1월 6일 수요일 20:00" / "Wed, Jan 6, 8:00 PM". 시각을 모르면 지어내지 않고 "시간 확인 중" 이라고 적는다. */
export const dayTime = (date: string, time: string | undefined, lang: Lang = 'ko'): string =>
  FORMAT[lang].at(FORMAT[lang].withWeek(shortDay(date, lang), weekday(date, lang)), time ? clock(time, lang) : FORMAT[lang].timeUnknown);
/** "금 19:00, 토 17:00". */
export const roundTimes = (rounds: Round[]): string => rounds.map((round) => `${weekday(round.date)} ${round.time ?? FORMAT.ko.timeUnknown}`).join(', ');

/** 이번 주말 / 1월 4일부터 10일. 목록을 나누는 주(월요일 시작)의 첫날과 이름. */
export const weekOf = (date: string, today: string, lang: Lang = 'ko'): { key: string; label: string } => {
  const monday = (value: string) => utc(value) - ((new Date(utc(value)).getUTCDay() + 6) % 7) * DAY_MS;
  const start = monday(date);
  const key = new Date(start).toISOString().slice(0, 10);
  if (start <= monday(today)) return { key, label: FORMAT[lang].thisWeek };
  const end = new Date(start + 6 * DAY_MS).toISOString().slice(0, 10);
  return { key, label: FORMAT[lang].span(shortDay(key, lang), key.slice(0, 7) === end.slice(0, 7) ? dayOnly(end, lang) : shortDay(end, lang)) };
};

// ── 가격 ─────────────────────────────────────────────────────
const comma = (value: number) => String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
/** 목록: "121,000원부터", 한 가지 값이면 "77,000원", 돈을 받지 않으면 "무료". 모르면 "가격 확인 중". */
export const priceFrom = (show: Pick<ShowFacts, 'priceMin' | 'priceMax'>, lang: Lang = 'ko'): string => {
  const say = FORMAT[lang];
  if (show.priceMin === undefined) return say.priceUnknown;
  const one = show.priceMax === undefined || show.priceMax === show.priceMin;
  if (one && show.priceMin === 0) return say.free;
  return one ? say.price(comma(show.priceMin)) : say.priceFrom(comma(show.priceMin));
};
/** 상세: "121,000~165,000원". */
export const priceRange = (show: Pick<ShowFacts, 'priceMin' | 'priceMax'>, lang: Lang = 'ko'): string => {
  if (show.priceMin === undefined || show.priceMax === undefined || show.priceMax === show.priceMin) return priceFrom(show, lang);
  return FORMAT[lang].priceRange(comma(show.priceMin), comma(show.priceMax));
};

/** 목록 한 줄: "19:00 시작 · 121,000원부터 · 1월 1일 확인". 아는 값만 적고, 하나도 없으면 빈 글자. */
export const showLine = (description?: string | null, lang: Lang = 'ko'): string => {
  const info = parseShowFacts(description);
  return [
    info.time && FORMAT[lang].starts(clock(info.time, lang)),
    info.priceMin !== undefined && priceFrom(info, lang),
    info.checkedOn && FORMAT[lang].checked(shortDay(info.checkedOn, lang)),
  ].filter(Boolean).join(' · ');
};
/** 상세의 설명을 한 줄씩. 사람이 읽을 값만 남기고 주소와 확인처(따로 링크로 보임)는 뺀다. */
export const detailLines = (description?: string | null): string[] =>
  parts(description).filter((item) => !/^(확인처|해외 예매) /.test(item)).map((item) => item.replace(/\s*https:\/\/\S+/g, '').trim()).filter(Boolean);

// ── 표지 색 ──────────────────────────────────────────────────
// 공식 응원봉 색이 아니라 KRIDE 가 고르는 색이다. 아티스트마다 한 색을 정해 공연·장소·코스에서 같이 쓴다.
// 값은 웹 tokens.css 의 --cover-* 와 앱 concerts/covers.ts 에 있다.
export const COVERS = ['cobalt', 'violet', 'magenta', 'forest', 'tangerine', 'butter', 'mint', 'sky'] as const;
export type Cover = (typeof COVERS)[number];
const COVER_OF: Record<string, Cover> = {
  태연: 'violet', IVE: 'magenta', 아이브: 'magenta', SEVENTEEN: 'cobalt', 세븐틴: 'cobalt', 'Stray Kids': 'cobalt', 성시경: 'magenta',
  악뮤: 'butter', EXO: 'forest', NCT: 'mint', 이무진: 'tangerine', ATEEZ: 'tangerine', 볼빨간사춘기: 'magenta', '(여자)아이들': 'violet',
  이영지: 'butter', BTS: 'violet', BLACKPINK: 'magenta', aespa: 'sky', TWICE: 'tangerine', DAY6: 'forest', RIIZE: 'tangerine',
};
export const coverOf = (artist?: string | null): Cover => {
  const name = shortName(artist);
  if (COVER_OF[name]) return COVER_OF[name];
  let sum = 0;
  for (const letter of name) sum = (sum * 31 + (letter.codePointAt(0) ?? 0)) % 9973;
  return COVERS[sum % COVERS.length];
};

/** 표지 글자 폭: 로마자 한 글자를 1로 본다. 한글은 보통 글꼴로 적어서 더 넓다. */
const letterWidth = (text: string) => [...text].reduce((sum, letter) => sum + (HANGUL.test(letter) ? 1.75 : 1), 0);
/** 표지에 적을 이름을 한 줄이나 두 줄로 나눈다. 긴 이름은 두 줄의 길이가 가장 비슷한 빈칸에서 끊는다. */
export const posterLines = (show: Pick<Show, 'name' | 'nameEn'>): string[] => {
  const name = show.nameEn ?? show.name;
  const words = name.split(' ');
  if (letterWidth(name) <= 9 || words.length < 2) return [name];
  const halves = words.slice(1).map((_, index) => [words.slice(0, index + 1).join(' '), words.slice(index + 1).join(' ')]);
  return halves.reduce((best, item) => (posterWidth(item) < posterWidth(best) ? item : best));
};
/** 가장 긴 줄의 폭. 글자 크기 = 표지 폭 ÷ (이 값 × 0.53). 짧은 이름이 너무 커지지 않게 5보다 작게 보지 않는다. */
export const posterWidth = (lines: string[]): number => Math.max(5, ...lines.map(letterWidth));

// ── 목록 걸러 보기 ───────────────────────────────────────────
export type AreaFilter = '' | 'seoul' | 'capital' | 'busan' | 'other';
export const areaOf = (region: string): Exclude<AreaFilter, ''> =>
  region.startsWith('서울') ? 'seoul' : region.startsWith('인천') || region.startsWith('경기') ? 'capital' : region.startsWith('부산') ? 'busan' : 'other';

/** 달마다 몇 건인지. 회차가 두 달에 걸치면 아직 안 지난 첫 회의 달로 센다. */
export const monthsOf = (shows: Show[], today: string): Array<{ key: string; count: number }> => {
  const count = new Map<string, number>();
  for (const show of shows) {
    const key = nextRound(show, today).date.slice(0, 7);
    count.set(key, (count.get(key) ?? 0) + 1);
  }
  return [...count].sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => ({ key, count: value }));
};

/** 목록을 주마다 나눈다. 주는 아직 안 지난 첫 회로 정한다. */
export const groupByWeek = (shows: Show[], today: string, lang: Lang = 'ko') => {
  const weeks: Array<{ key: string; label: string; shows: Show[] }> = [];
  for (const show of [...shows].sort((a, b) => nextRound(a, today).date.localeCompare(nextRound(b, today).date))) {
    const week = weekOf(nextRound(show, today).date, today, lang);
    const last = weeks[weeks.length - 1];
    if (last?.key === week.key) last.shows.push(show);
    else weeks.push({ ...week, shows: [show] });
  }
  return weeks;
};

/** 한 번에 받을 줄 수(size). 예전 서버는 이 값을 몰라서 12줄씩 주므로, 쪽수는 첫 쪽에 온 줄 수로 센다. */
export const PAGE_ROWS = 60;
/** 목록을 끝까지 받는다. 줄이 아주 많아도 MAX_PAGES 에서 멈춘다. */
const MAX_PAGES = 40;
export const readAllRows = async (readPage: (page: number) => Promise<{ items: ShowRow[]; totalCount: number }>): Promise<ShowRow[]> => {
  const first = await readPage(1);
  const size = first.items.length;
  const pages = size > 0 ? Math.min(MAX_PAGES, Math.ceil(first.totalCount / size)) : 1;
  const rest = await Promise.all(Array.from({ length: pages - 1 }, (_, index) => readPage(index + 2)));
  return [first, ...rest].flatMap((page) => page.items);
};
