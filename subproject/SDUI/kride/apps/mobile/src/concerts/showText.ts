/**
 * 공연 목록과 상세에 적는 말 (2027-01-01 가이드 5단계: 한국어와 영어). 웹과 앱이 같은 파일을 쓴다(tests/lib/concertsSync.test.ts).
 * 장소 이름은 확인된 영어 이름이 있을 때만 영어로 적고, 없으면 지어내지 않고 한국어 그대로 둔다.
 */
import { clock, englishName, monthLabel, SOURCE_LABEL, weekday, type Lang, type SaleOpen, type Show } from './concerts';
import { venueOf, type Venue } from './venues';

const KO = {
  other: 'English',
  listTitle: '한국 공연',
  listIntro: '날짜와 시간은 바뀔 수 있어요. 예매하기 전에 공연을 눌러 확인한 곳을 열어 보세요.',
  loading: '공연을 불러오고 있어요…',
  failed: '공연을 불러오지 못했어요. 공연이 없는 것이 아니라 잠깐 연결이 안 된 거예요.',
  none: '지금 확인된 한국 공연이 없어요.',
  noneHere: '이 조건에 맞는 한국 공연이 아직 없어요.',
  retry: '다시 시도',
  showAll: '모든 한국 공연 보기',
  back: '공연 목록으로',
  days: '날짜 고르기',
  timeUnknown: '시간 확인 중',
  unknown: '확인 중',
  venue: '장소',
  price: '가격',
  tickets: '예매',
  openSeller: '예매처 열기 ↗',
  openGlobal: '해외 팬용 ↗',
  saleOpens: '예매 열림',
  source: '출처',
  noSource: '확인한 곳을 아직 적지 못했어요.',
  about: '개요',
  go: '가는 길',
  way: '돌아오는 길',
  pack: '준비',
  id: '예매한 이름과 같은 신분증을 챙기세요.',
  idNote: '입장할 때 예매한 이름과 신분증을 맞춰 보는 공연이 많아요.',
  near: (km: number) => `${km}km 안 K-POP 장소`,
  count: (n: number) => `${n}곳`,
  nearLoading: '가까운 장소를 찾고 있어요…',
  nearFailed: '장소를 불러오지 못했어요.',
  nearNone: (km: number) => `${km}km 안에는 모아 둔 장소가 아직 없어요.`,
  nearUnknown: '공연장 위치를 아직 확인하지 못해서 가까운 장소를 보여 드리지 못해요.',
  placeNames: '',
  venueUnknown: '공연장 위치를 아직 확인하지 못했어요. 예매처 안내를 봐 주세요.',
  station: '가까운 역',
  noStation: '가까운 역이 없어요',
  stationUnknown: '가까운 역은 아직 확인하지 못했어요',
  exit: '어느 출구인지는 지도에서 확인해 주세요.',
  bus: '공항버스나 셔틀버스를 먼저 알아보세요.',
  askMap: '지도에서 가까운 역을 먼저 찾아봐 주세요.',
  map: '카카오맵으로 길찾기',
  wayHome: '돌아가는 길',
  takeFrom: (station: string) => `${station}에서 타요`,
  endUnknown: '공연이 끝나는 시간은 공지에 없어서 적지 않았어요. 사람이 몰려 역까지 평소보다 오래 걸려요.',
  lastTrain: '막차 정보 없음',
  lastTrainNote: '막차 시간은 아직 모아 둔 자료가 없어요. 나가기 전에 지도 앱이나 역 안내에서 꼭 확인해 주세요.',
  plan: '이 공연으로 코스 만들기',
  ended: '끝난 공연이에요',
  missing: '공연을 찾을 수 없어요.',
  kopis: '',
};
type Text = { [K in keyof typeof KO]: (typeof KO)[K] extends (...args: infer A) => string ? (...args: A) => string : string };
const EN: Text = {
  other: '한국어',
  listTitle: 'K-pop concerts in Korea',
  listIntro: 'Dates and times can change. Open a show and check its source before you book.',
  loading: 'Loading concerts…',
  failed: 'We could not load the concerts. This is a connection problem, not an empty calendar.',
  none: 'There are no confirmed concerts in Korea right now.',
  noneHere: 'No concerts in Korea match this yet.',
  retry: 'Try again',
  showAll: 'Show every concert',
  back: 'All concerts',
  days: 'Pick a date',
  timeUnknown: 'Time to be confirmed',
  unknown: 'To be confirmed',
  venue: 'Venue',
  price: 'Price',
  tickets: 'Tickets',
  openSeller: 'Korean ticket page ↗',
  openGlobal: 'Page for overseas fans ↗',
  saleOpens: 'On sale',
  source: 'Source',
  noSource: 'We have not noted a source yet.',
  about: 'Overview',
  go: 'Getting there',
  way: 'Getting back',
  pack: 'What to bring',
  id: 'Bring the passport you booked with.',
  idNote: 'Many venues match the name on your booking with your ID before they let you in.',
  near: (km) => `K-pop places within ${km} km`,
  count: (n) => String(n),
  nearLoading: 'Looking for places nearby…',
  nearFailed: 'We could not load the places.',
  nearNone: (km) => `We have no places within ${km} km yet.`,
  nearUnknown: 'We have not confirmed where this venue is, so we cannot show places nearby.',
  placeNames: 'Place names are in Korean, so you can show them to a driver or paste them into a map.',
  venueUnknown: 'We have not confirmed where this venue is. Please check the ticket page.',
  station: 'Nearest station',
  noStation: 'No station within walking distance',
  stationUnknown: 'Nearest station not confirmed yet',
  exit: 'Check the map for the right exit.',
  bus: 'Look up the airport bus or a shuttle first.',
  askMap: 'Please find the nearest station on the map first.',
  map: 'Directions in KakaoMap',
  wayHome: 'Getting back',
  takeFrom: (station) => `Leave from ${station}`,
  endUnknown: 'The notice does not say when the show ends, so we left it out. The crowd makes the walk to the station slower than usual.',
  lastTrain: 'Last train: no data yet',
  lastTrainNote: 'We do not have last train times yet. Check a map app or the station before you leave.',
  plan: 'Plan my day around it',
  ended: 'This show has ended',
  missing: 'We could not find this concert.',
  kopis: 'Includes public data from KOPIS, the Korean performing arts database.',
};
export const TEXT: Record<Lang, Text> = { ko: KO, en: EN };
export const otherLang = (lang: Lang): Lang => (lang === 'ko' ? 'en' : 'ko');

/** "1월 5일" / "Jan 5" */
export const shortDay = (date: string, lang: Lang = 'ko'): string =>
  lang === 'en' ? `${monthLabel(date, lang)} ${Number(date.slice(8))}` : `${monthLabel(date)} ${Number(date.slice(8))}일`;

const REGION: Record<string, string> = {
  서울: 'Seoul', 부산: 'Busan', 대구: 'Daegu', 인천: 'Incheon', 광주: 'Gwangju', 대전: 'Daejeon', 울산: 'Ulsan', 세종: 'Sejong', 경기: 'Gyeonggi',
  강원: 'Gangwon', 충북: 'North Chungcheong', 충남: 'South Chungcheong', 전북: 'North Jeolla', 전남: 'South Jeolla', 경북: 'North Gyeongsang', 경남: 'South Gyeongsang', 제주: 'Jeju',
};
export const regionText = (region: string, lang: Lang = 'ko'): string => {
  const known = lang === 'en' ? Object.keys(REGION).find((name) => region.startsWith(name)) : undefined;
  return known ? REGION[known] : region;
};
/** 공연장 이름. 영어 이름을 확인한 공연장만 영어로 적는다. */
export const venueText = (venue: string, lang: Lang = 'ko'): string => (lang === 'en' && venueOf(venue)?.nameEn) || venue || TEXT[lang].unknown;
export const stationText = (venue: Venue, lang: Lang = 'ko'): string | undefined => (lang === 'en' ? venue.stationEn ?? venue.station : venue.station);
const walkText = (venue: Venue, lang: Lang): string => (lang === 'en' ? venue.walkEn : venue.walk) ?? TEXT[lang].exit;
/** 가는 길의 첫 줄과 그 설명. 역을 아직 모르는 곳에서 "역이 없다"고 말하지 않는다. */
export const stationLine = (venue: Venue, lang: Lang = 'ko'): { head: string; note: string } => {
  const text = TEXT[lang];
  const station = stationText(venue, lang);
  if (station) return { head: `${text.station}: ${station}`, note: walkText(venue, lang) };
  return venue.stationUnknown ? { head: text.stationUnknown, note: text.askMap } : { head: text.noStation, note: text.bus };
};

const SELLERS: Record<string, string> = { 'NOL 티켓': 'NOL Ticket', 'YES24 티켓': 'YES24 Ticket', 멜론티켓: 'Melon Ticket', 티켓링크: 'Ticketlink', '29CM': '29CM' };
export const sellerText = (seller?: string, lang: Lang = 'ko'): string => (seller ? (lang === 'en' ? SELLERS[seller] ?? seller : seller) : TEXT[lang].unknown);

const SALES: Record<string, string> = { 선예매: 'Fan club presale', '일반 예매': 'General sale', '추가 좌석': 'Extra seats' };
export const saleText = (open: SaleOpen, lang: Lang = 'ko'): { label: string; when: string } => ({
  label: lang === 'en' ? SALES[open.label] ?? open.label : open.label,
  when: lang === 'en'
    ? `${weekday(open.date, lang)}, ${shortDay(open.date, lang)}, ${clock(open.time, lang)} (Korea time)`
    : `${shortDay(open.date)} ${weekday(open.date)}요일 ${open.time}`,
});

/** "7세 이상(2020년생까지)" → "Ages 7+ (born in 2020 or earlier)". 모르는 모양이면 한국어 그대로. */
export const ageText = (age?: string, lang: Lang = 'ko'): string => {
  if (!age || lang === 'ko') return age ?? '';
  if (age === '초등학생 이상') return 'Elementary school age and up';
  if (/^전체\s*관람\s*가(능)?$/.test(age)) return 'All ages';
  const months = /^(\d+)개월 이상$/.exec(age);
  if (months) return `${months[1]} months and up`;
  const found = /^(?:만 )?(\d+)세 이상(?:\((\d{4})년생까지\))?$/.exec(age);
  return found ? `Ages ${found[1]}+${found[2] ? ` (born in ${found[2]} or earlier)` : ''}` : age;
};

/** 표지 이름 밑의 한 줄: "엑소 유닛, 카이·세훈" / "EXO unit". 팀과 무대 이름이 같으면 빈 글자. */
export const actText = (show: Pick<Show, 'name' | 'artist' | 'actNote'>, lang: Lang = 'ko'): string => {
  if (lang === 'ko') return show.actNote ?? (show.name !== show.artist ? show.artist : '');
  if (show.name === show.artist) return '';
  const team = englishName(show.artist) ?? show.artist;
  return /유닛/.test(show.actNote ?? '') ? `${team} unit` : /멤버/.test(show.actNote ?? '') ? `${team} member` : team;
};
export const nameText = (show: Pick<Show, 'name' | 'nameEn'>, lang: Lang = 'ko'): string => (lang === 'en' && show.nameEn) || show.name;
export const titleText = (show: Pick<Show, 'title' | 'titleEn'>, lang: Lang = 'ko'): string => (lang === 'en' && show.titleEn) || show.title;

/** "예매처에서 확인, 2027년 1월 1일" / "Checked: Ticket seller, Jan 1, 2027" */
export const checkedText = (show: Pick<Show, 'source' | 'checkedOn'>, lang: Lang = 'ko'): string => {
  if (!show.source) return TEXT[lang].noSource;
  const label = SOURCE_LABEL[lang][show.source];
  const day = show.checkedOn;
  if (lang === 'en') return `Checked: ${label}${day ? `, ${shortDay(day, lang)}, ${day.slice(0, 4)}` : ''}`;
  return `${label}에서 확인${day ? `, ${day.slice(0, 4)}년 ${shortDay(day)}` : ''}`;
};
/** "약 1.2km" / "about 1.2 km" */
export const kmText = (km: number, lang: Lang = 'ko'): string =>
  km < 0.1 ? (lang === 'en' ? 'right here' : '바로 근처') : lang === 'en' ? `about ${km.toFixed(1)} km` : `약 ${km.toFixed(1)}km`;

/** 좌석마다 다른 가격. 한 가지 값이면 위에 적은 가격과 같은 말이라서 적지 않고, 좌석 이름이 한국어라서 영어 화면에는 적지 않는다. */
export const seatText = (show: Pick<Show, 'seats' | 'priceMin' | 'priceMax'>, lang: Lang = 'ko'): string =>
  (lang === 'ko' && show.priceMin !== undefined && show.priceMin !== show.priceMax && show.seats) || '';

/** KOPIS 에서 온 공연이 보이는 화면의 맨 아래에 꼭 적는 출처. KOPIS 가 정해 준 글자라서 영어 화면에서도 그대로 적는다. */
export const KOPIS_SOURCE = '출처: (재)예술경영지원센터 공연예술통합전산망(www.kopis.or.kr)';
