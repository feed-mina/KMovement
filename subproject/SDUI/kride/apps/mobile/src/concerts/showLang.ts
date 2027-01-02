/**
 * 공연 화면의 언어와, 언어마다 다른 날짜·값 적는 법 (2027-01-01 가이드 5단계). 웹과 앱이 같은 파일을 쓴다(tests/lib/concertsSync.test.ts).
 * 언어를 더할 때는 Lang 에 넣는다. 아직 옮기지 않은 말이 있으면 타입 검사가 멈춰서 알려 준다.
 */
export type Lang = 'ko' | 'en' | 'ja' | 'zh-Hant';
/** 고르는 칸에 그 언어로 적는 이름. */
export const LANG_NAME: Record<Lang, string> = { ko: '한국어', en: 'English', ja: '日本語', 'zh-Hant': '繁體中文' };
export const LANGS = Object.keys(LANG_NAME) as Lang[];
export const isLang = (value: unknown): value is Lang => LANGS.includes(value as Lang);

/** 한국어가 아닌 이름. 그 나라의 공식 안내나 예매처가 쓰는 표기를 확인한 것만 적는다. */
export type Names = Partial<Record<Exclude<Lang, 'ko'>, string>>;
/** 확인한 이름 → 영어 이름 → 한국어 그대로. 소리 나는 대로 지어내지 않는다. */
export const inLang = (korean: string, names: Names | undefined, lang: Lang): string => (lang === 'ko' ? korean : names?.[lang] ?? names?.en ?? korean);

type Format = {
  /** 일요일부터. */
  week: string[];
  month: (month: number) => string;
  /** "5일", 여러 날이면 "15–17일" */
  dayOnly: (day: number | string) => string;
  /** "1월 5일" */
  day: (month: string, day: string) => string;
  /** "2027년 1월 5일" */
  year: (year: string, day: string) => string;
  /** 날짜와 요일: "1월 5일 화요일" */
  withWeek: (day: string, week: string) => string;
  /** 날짜와 시각. */
  at: (day: string, clock: string) => string;
  /** 일주일: "1월 4일부터 10일" */
  span: (from: string, to: string) => string;
  thisWeek: string;
  /** 이틀을 잇는 글자: "토·일" */
  and: string;
  /** 남은 날. 0 이면 오늘이고 음수면 끝났다. */
  left: (days: number) => string;
  /** HH:mm 을 읽는 모양으로. */
  clock: (time: string) => string;
  timeUnknown: string;
  starts: (clock: string) => string;
  checked: (day: string) => string;
  free: string;
  priceUnknown: string;
  price: (won: string) => string;
  priceFrom: (won: string) => string;
  priceRange: (from: string, to: string) => string;
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const same = (text: string) => text;

export const FORMAT: Record<Lang, Format> = {
  ko: {
    week: ['일', '월', '화', '수', '목', '금', '토'],
    month: (month) => `${month}월`,
    dayOnly: (day) => `${day}일`,
    day: (month, day) => `${month} ${day}`,
    year: (year, day) => `${year}년 ${day}`,
    withWeek: (day, week) => `${day} ${week}요일`,
    at: (day, clock) => `${day} ${clock}`,
    span: (from, to) => `${from}부터 ${to}`,
    thisWeek: '이번 주',
    and: '·',
    left: (days) => (days === 0 ? '오늘' : days > 0 ? `D-${days}` : '종료'),
    clock: same,
    timeUnknown: '시간 확인 중',
    starts: (clock) => `${clock} 시작`,
    checked: (day) => `${day} 확인`,
    free: '무료',
    priceUnknown: '가격 확인 중',
    price: (won) => `${won}원`,
    priceFrom: (won) => `${won}원부터`,
    priceRange: (from, to) => `${from}~${to}원`,
  },
  en: {
    week: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    month: (month) => MONTHS[month - 1],
    dayOnly: String,
    day: (month, day) => `${month} ${day}`,
    year: (year, day) => `${day}, ${year}`,
    withWeek: (day, week) => `${week}, ${day}`,
    at: (day, clock) => `${day}, ${clock}`,
    span: (from, to) => `${from} – ${to}`,
    thisWeek: 'This week',
    and: '·',
    left: (days) => (days === 0 ? 'Today' : days === 1 ? '1 day to go' : days > 1 ? `${days} days to go` : 'Ended'),
    clock: (time) => `${Number(time.slice(0, 2)) % 12 || 12}:${time.slice(3)} ${Number(time.slice(0, 2)) < 12 ? 'AM' : 'PM'}`,
    timeUnknown: 'time to be confirmed',
    starts: (clock) => `Starts ${clock}`,
    checked: (day) => `Checked ${day}`,
    free: 'Free',
    priceUnknown: 'Price to be confirmed',
    price: (won) => `KRW ${won}`,
    priceFrom: (won) => `from KRW ${won}`,
    priceRange: (from, to) => `KRW ${from}–${to}`,
  },
  ja: {
    week: ['日', '月', '火', '水', '木', '金', '土'],
    month: (month) => `${month}月`,
    dayOnly: (day) => `${day}日`,
    day: (month, day) => `${month}${day}`,
    year: (year, day) => `${year}年${day}`,
    withWeek: (day, week) => `${day}(${week})`,
    at: (day, clock) => `${day} ${clock}`,
    span: (from, to) => `${from}〜${to}`,
    thisWeek: '今週',
    and: '・',
    left: (days) => (days === 0 ? '本日' : days > 0 ? `あと${days}日` : '終了'),
    clock: same,
    timeUnknown: '時間は確認中',
    starts: (clock) => `${clock}開演`,
    checked: (day) => `${day}に確認`,
    free: '無料',
    priceUnknown: '料金は確認中',
    price: (won) => `${won}ウォン`,
    priceFrom: (won) => `${won}ウォンから`,
    priceRange: (from, to) => `${from}〜${to}ウォン`,
  },
  'zh-Hant': {
    week: ['週日', '週一', '週二', '週三', '週四', '週五', '週六'],
    month: (month) => `${month}月`,
    dayOnly: (day) => `${day}日`,
    day: (month, day) => `${month}${day}`,
    year: (year, day) => `${year}年${day}`,
    withWeek: (day, week) => `${day}（${week}）`,
    at: (day, clock) => `${day}${clock}`,
    span: (from, to) => `${from}至${to}`,
    thisWeek: '本週',
    and: '、',
    left: (days) => (days === 0 ? '今天' : days > 0 ? `還有${days}天` : '已結束'),
    clock: same,
    timeUnknown: '時間確認中',
    starts: (clock) => `${clock}開演`,
    checked: (day) => `${day}確認`,
    free: '免費',
    priceUnknown: '票價確認中',
    price: (won) => `${won}韓元`,
    priceFrom: (won) => `${won}韓元起`,
    priceRange: (from, to) => `${from}–${to}韓元`,
  },
};
