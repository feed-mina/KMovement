/**
 * 공연 목록과 상세에 적는 말 (2027-01-01 가이드 5단계). 웹과 앱이 같은 파일을 쓴다(tests/lib/concertsSync.test.ts).
 * 아티스트·공연장·역 이름은 확인한 외국어 이름이 있을 때만 옮기고, 없으면 지어내지 않고 영어나 한국어 그대로 둔다.
 * 일본어와 중국어 번체 문장은 Claude 가 옮겼고 아직 원어민이 읽어 보지 않았다(2027-01-02).
 */
import { artistText, dayTime, SOURCE_LABEL, yearDay, type Lang, type SaleOpen, type Show } from './concerts';
import type { SpotStatus } from './showCourse';
import { inLang, type Names } from './showLang';
import { STATIONS, venueOf, type Venue } from './venues';

const KO = {
  language: '언어 바꾸기',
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
  koreaTime: '',
  calendar: '예매 시작을 내 달력에 담기',
  source: '출처',
  checked: (label: string, day: string) => `${label}에서 확인${day && `, ${day}`}`,
  noSource: '확인한 곳을 아직 적지 못했어요.',
  reference: '위키·기사·팬 정리예요. 날짜가 바뀌었을 수 있어요.',
  newWindow: ' (새 창)',
  about: '개요',
  go: '가는 길',
  way: '돌아오는 길',
  pack: '준비',
  id: '예매한 이름과 같은 신분증을 챙기세요.',
  idNote: '입장할 때 예매한 이름과 신분증을 맞춰 보는 공연이 많아요.',
  near: (km: number) => `${km}km 안 K-POP 장소`,
  count: (n: number) => `${n}곳`,
  here: '바로 근처',
  away: (km: string) => `약 ${km}km`,
  nearLoading: '가까운 장소를 찾고 있어요…',
  nearFailed: '장소를 불러오지 못했어요.',
  nearNone: (km: number) => `${km}km 안에는 모아 둔 장소가 아직 없어요.`,
  nearUnknown: '공연장 위치를 아직 확인하지 못해서 가까운 장소를 보여 드리지 못해요.',
  placeNames: '',
  venueUnknown: '공연장 위치를 아직 확인하지 못했어요. 예매처 안내를 봐 주세요.',
  station: '가까운 역',
  noStation: '가까운 역이 없어요',
  stationUnknown: '가까운 역은 아직 확인하지 못했어요',
  walk: (exit: number, minutes: number) => `${exit}번 출구에서 걸어서 ${minutes}분`,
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
  openTickets: '예매 화면 열기',
  openKorean: '예매처 열기',
  openKride: 'KRIDE에서 열기',
  ended: '끝난 공연이에요',
  missing: '공연을 찾을 수 없어요.',
  unit: (team: string) => `${team} 유닛`,
  member: (team: string) => `${team} 멤버`,
  more: (name: string) => `${name} 공연과 장소 더 보기`,
  artistShows: (name: string) => `${name} 한국 공연`,
  artistNone: '확인된 한국 공연이 아직 없어요.',
  artistPlaces: '장소와 상품까지 보기',
  kopis: '',
  seoTitle: '한국 K-POP 공연 일정과 예매처',
  seoAbout: '확인된 한국 K-POP 공연의 날짜, 시작 시간, 가격, 예매처와 확인한 곳을 모았어요.',
  seoArtist: (name: string) => `확인된 ${name} 한국 공연의 날짜, 공연장, 가격, 예매처예요.`,
};
type Text = { [K in keyof typeof KO]: (typeof KO)[K] extends (...args: infer A) => string ? (...args: A) => string : string };
const EN: Text = {
  language: 'Change language',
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
  koreaTime: ' (Korea time)',
  calendar: 'Add on-sale reminders to my calendar',
  source: 'Source',
  checked: (label, day) => `Checked: ${label}${day && `, ${day}`}`,
  noSource: 'We have not noted a source yet.',
  reference: 'Wiki, news or fan page. Dates may have changed.',
  newWindow: ' (opens a new window)',
  about: 'Overview',
  go: 'Getting there',
  way: 'Getting back',
  pack: 'What to bring',
  id: 'Bring the passport you booked with.',
  idNote: 'Many venues match the name on your booking with your ID before they let you in.',
  near: (km) => `K-pop places within ${km} km`,
  count: (n) => String(n),
  here: 'right here',
  away: (km) => `about ${km} km`,
  nearLoading: 'Looking for places nearby…',
  nearFailed: 'We could not load the places.',
  nearNone: (km) => `We have no places within ${km} km yet.`,
  nearUnknown: 'We have not confirmed where this venue is, so we cannot show places nearby.',
  placeNames: 'Place names are in Korean, so you can show them to a driver or paste them into a map.',
  venueUnknown: 'We have not confirmed where this venue is. Please check the ticket page.',
  station: 'Nearest station',
  noStation: 'No station within walking distance',
  stationUnknown: 'Nearest station not confirmed yet',
  walk: (exit, minutes) => `${minutes} min walk from Exit ${exit}`,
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
  openTickets: 'Open the ticket page',
  openKorean: 'Open the Korean ticket page',
  openKride: 'Open in KRIDE (Korean)',
  ended: 'This show has ended',
  missing: 'We could not find this concert.',
  unit: (team) => `${team} unit`,
  member: (team) => `${team} member`,
  more: (name) => `More from ${name}`,
  artistShows: (name) => `${name} concerts in Korea`,
  artistNone: 'No confirmed concerts in Korea yet.',
  artistPlaces: 'Places and goods (in Korean)',
  kopis: 'Includes public data from KOPIS, the Korean performing arts database.',
  seoTitle: 'K-pop concerts in Korea: dates, prices, tickets',
  seoAbout: 'Confirmed K-pop concerts in Korea with start times, prices in KRW, ticket pages for overseas fans and where each date was checked.',
  seoArtist: (name) => `Confirmed ${name} concerts in Korea with dates, venues, prices and ticket pages.`,
};
const JA: Text = {
  language: '言語を変更',
  listTitle: '韓国のK-POPコンサート',
  listIntro: '日程や時間は変わることがあります。予約する前に公演を開いて、確認元のページをご覧ください。',
  loading: '公演を読み込んでいます…',
  failed: '公演を読み込めませんでした。公演がないのではなく、一時的に接続できない状態です。',
  none: '現在、確認できた韓国公演はありません。',
  noneHere: 'この条件に合う韓国公演はまだありません。',
  retry: 'もう一度試す',
  showAll: 'すべての韓国公演を見る',
  back: '公演一覧へ',
  days: '日付を選ぶ',
  timeUnknown: '時間は確認中',
  unknown: '確認中',
  venue: '会場',
  price: '料金',
  tickets: 'チケット',
  openSeller: '韓国語の予約ページ ↗',
  openGlobal: '海外ファン向けページ ↗',
  saleOpens: '販売開始',
  koreaTime: '（韓国時間）',
  calendar: '販売開始をカレンダーに追加',
  source: '出典',
  checked: (label, day) => `${label}で確認${day && `、${day}`}`,
  noSource: '確認元をまだ記録できていません。',
  reference: 'ウィキ、記事、ファンのまとめページです。日程が変わっている場合があります。',
  newWindow: '（新しいウィンドウ）',
  about: '概要',
  go: '行き方',
  way: '帰り方',
  pack: '持ち物',
  id: '予約したときのパスポートをお持ちください。',
  idNote: '入場のとき、予約者名と身分証を照らし合わせる公演が多くあります。',
  near: (km) => `${km}km以内のK-POPスポット`,
  count: (n) => `${n}か所`,
  here: 'すぐ近く',
  away: (km) => `約${km}km`,
  nearLoading: '近くのスポットを探しています…',
  nearFailed: 'スポットを読み込めませんでした。',
  nearNone: (km) => `${km}km以内に登録されたスポットはまだありません。`,
  nearUnknown: '会場の場所をまだ確認できていないため、近くのスポットを表示できません。',
  placeNames: 'スポット名は韓国語のままです。運転手に見せたり、地図に貼り付けたりできます。',
  venueUnknown: '会場の場所をまだ確認できていません。予約ページの案内をご覧ください。',
  station: '最寄り駅',
  noStation: '歩いて行ける駅はありません',
  stationUnknown: '最寄り駅はまだ確認できていません',
  walk: (exit, minutes) => `${exit}番出口から徒歩${minutes}分`,
  exit: '出口は地図でご確認ください。',
  bus: '空港バスやシャトルバスを先に調べてください。',
  askMap: '先に地図で最寄り駅を探してください。',
  map: 'KakaoMapで行き方を見る',
  wayHome: '帰り方',
  takeFrom: (station) => `${station}から乗ります`,
  endUnknown: '終演時間は告知にないため、載せていません。混み合うため、駅までいつもより時間がかかります。',
  lastTrain: '終電の情報はありません',
  lastTrainNote: '終電の時刻はまだ資料がありません。出発する前に、地図アプリか駅の案内で必ずご確認ください。',
  plan: 'この公演で1日の予定を作る',
  openTickets: 'チケットを見る',
  openKorean: '韓国語の予約ページへ',
  openKride: 'KRIDEで開く（韓国語）',
  ended: '終了した公演です',
  missing: '公演が見つかりません。',
  unit: (team) => `${team}のユニット`,
  member: (team) => `${team}のメンバー`,
  more: (name) => `${name}の公演をもっと見る`,
  artistShows: (name) => `${name} 韓国公演`,
  artistNone: '確認できた韓国公演はまだありません。',
  artistPlaces: 'スポットとグッズを見る（韓国語）',
  kopis: '韓国の公演データベースKOPISの公共データを含みます。',
  seoTitle: '韓国K-POPコンサートの日程・料金・チケット',
  seoAbout: '韓国で開かれるK-POPコンサートの日程、開演時間、ウォンの料金、海外ファン向けのチケットページ、日程を確認した出典をまとめました。',
  seoArtist: (name) => `確認できた${name}の韓国公演の日程、会場、料金、チケットページです。`,
};
const ZH: Text = {
  language: '切換語言',
  listTitle: '韓國K-POP演唱會',
  listIntro: '日期和時間可能會變動。購票前請點開演出，查看確認來源。',
  loading: '正在載入演唱會…',
  failed: '無法載入演唱會。這是暫時的連線問題，不是沒有演唱會。',
  none: '目前沒有已確認的韓國演唱會。',
  noneHere: '目前沒有符合這個條件的韓國演唱會。',
  retry: '再試一次',
  showAll: '查看所有韓國演唱會',
  back: '演唱會列表',
  days: '選擇日期',
  timeUnknown: '時間確認中',
  unknown: '確認中',
  venue: '場館',
  price: '票價',
  tickets: '購票',
  openSeller: '韓文售票頁面 ↗',
  openGlobal: '海外粉絲專用頁面 ↗',
  saleOpens: '開賣時間',
  koreaTime: '（韓國時間）',
  calendar: '把開賣時間加入行事曆',
  source: '來源',
  checked: (label, day) => `已在${label}確認${day && `，${day}`}`,
  noSource: '尚未記錄確認來源。',
  reference: '維基、新聞或粉絲整理的頁面，日期可能已經變動。',
  newWindow: '（另開新視窗）',
  about: '概要',
  go: '前往方式',
  way: '回程',
  pack: '攜帶物品',
  id: '請攜帶購票時使用的護照。',
  idNote: '許多演出在入場時會核對購票姓名與證件。',
  near: (km) => `${km}公里內的K-POP景點`,
  count: (n) => `${n}處`,
  here: '就在旁邊',
  away: (km) => `約${km}公里`,
  nearLoading: '正在尋找附近的景點…',
  nearFailed: '無法載入景點。',
  nearNone: (km) => `${km}公里內還沒有收錄的景點。`,
  nearUnknown: '尚未確認場館位置，因此無法顯示附近的景點。',
  placeNames: '景點名稱保留韓文，方便給司機看，或貼到地圖上搜尋。',
  venueUnknown: '尚未確認場館位置，請查看售票頁面的說明。',
  station: '最近的車站',
  noStation: '步行範圍內沒有車站',
  stationUnknown: '尚未確認最近的車站',
  walk: (exit, minutes) => `從${exit}號出口步行${minutes}分鐘`,
  exit: '請在地圖上確認出口。',
  bus: '請先查詢機場巴士或接駁車。',
  askMap: '請先在地圖上尋找最近的車站。',
  map: '用KakaoMap查看路線',
  wayHome: '回程',
  takeFrom: (station) => `從${station}搭車`,
  endUnknown: '公告沒有寫結束時間，所以沒有列出。散場時人潮多，走到車站會比平常久。',
  lastTrain: '沒有末班車資訊',
  lastTrainNote: '目前還沒有末班車時間的資料。離開前請務必用地圖App或在車站確認。',
  plan: '以這場演出安排一天行程',
  openTickets: '前往購票',
  openKorean: '前往韓文售票頁面',
  openKride: '在KRIDE開啟（韓文）',
  ended: '演出已結束',
  missing: '找不到這場演出。',
  unit: (team) => `${team}小分隊`,
  member: (team) => `${team}成員`,
  more: (name) => `查看更多${name}的演出`,
  artistShows: (name) => `${name} 韓國演唱會`,
  artistNone: '目前還沒有已確認的韓國演唱會。',
  artistPlaces: '查看景點與商品（韓文）',
  kopis: '包含韓國表演藝術資料庫KOPIS的公共資料。',
  seoTitle: '韓國K-POP演唱會日期、票價與購票',
  seoAbout: '整理已確認的韓國K-POP演唱會：日期、開演時間、韓元票價、海外粉絲購票頁面，以及每個日期的確認來源。',
  seoArtist: (name) => `已確認的${name}韓國演唱會日期、場館、票價與購票頁面。`,
};
export const TEXT: Record<Lang, Text> = { ko: KO, en: EN, ja: JA, 'zh-Hant': ZH };

/** 장소를 얼마나 확인했는지. */
export const STATUS_TEXT: Record<Lang, Record<SpotStatus, string>> = {
  ko: { verified: '확인된 장소', unofficial: '비공식', pending: '확인 필요' },
  en: { verified: 'Verified', unofficial: 'Fan info', pending: 'Not checked' },
  ja: { verified: '確認済み', unofficial: 'ファン情報', pending: '未確認' },
  'zh-Hant': { verified: '已確認', unofficial: '粉絲資訊', pending: '尚未確認' },
};

const REGIONS: Record<string, Names> = {
  서울: { en: 'Seoul', ja: 'ソウル', 'zh-Hant': '首爾' }, 부산: { en: 'Busan', ja: '釜山', 'zh-Hant': '釜山' }, 대구: { en: 'Daegu', ja: '大邱', 'zh-Hant': '大邱' },
  인천: { en: 'Incheon', ja: '仁川', 'zh-Hant': '仁川' }, 광주: { en: 'Gwangju', ja: '光州', 'zh-Hant': '光州' }, 대전: { en: 'Daejeon', ja: '大田', 'zh-Hant': '大田' },
  울산: { en: 'Ulsan', ja: '蔚山', 'zh-Hant': '蔚山' }, 세종: { en: 'Sejong', ja: '世宗', 'zh-Hant': '世宗' }, 경기: { en: 'Gyeonggi', ja: '京畿道', 'zh-Hant': '京畿道' },
  강원: { en: 'Gangwon', ja: '江原道', 'zh-Hant': '江原道' }, 충북: { en: 'North Chungcheong', ja: '忠清北道', 'zh-Hant': '忠清北道' }, 충남: { en: 'South Chungcheong', ja: '忠清南道', 'zh-Hant': '忠清南道' },
  전북: { en: 'North Jeolla', ja: '全羅北道', 'zh-Hant': '全羅北道' }, 전남: { en: 'South Jeolla', ja: '全羅南道', 'zh-Hant': '全羅南道' }, 경북: { en: 'North Gyeongsang', ja: '慶尚北道', 'zh-Hant': '慶尚北道' },
  경남: { en: 'South Gyeongsang', ja: '慶尚南道', 'zh-Hant': '慶尚南道' }, 제주: { en: 'Jeju', ja: '済州', 'zh-Hant': '濟州' },
};
export const regionText = (region: string, lang: Lang = 'ko'): string =>
  inLang(region, REGIONS[Object.keys(REGIONS).find((name) => region.startsWith(name)) ?? ''], lang);
/** 공연장 이름. 외국어 이름을 확인한 공연장만 옮긴다. */
export const venueText = (venue: string, lang: Lang = 'ko'): string => inLang(venue, venueOf(venue)?.names, lang) || TEXT[lang].unknown;
export const stationText = (venue: Venue, lang: Lang = 'ko'): string | undefined => venue.station && inLang(venue.station, STATIONS[venue.station], lang);
/** 가는 길의 첫 줄과 그 설명. 역을 아직 모르는 곳에서 "역이 없다"고 말하지 않는다. */
export const stationLine = (venue: Venue, lang: Lang = 'ko'): { head: string; note: string } => {
  const text = TEXT[lang];
  const station = stationText(venue, lang);
  if (station) return { head: `${text.station}: ${station}`, note: venue.walk ? text.walk(venue.walk.exit, venue.walk.minutes) : text.exit };
  return venue.stationUnknown ? { head: text.stationUnknown, note: text.askMap } : { head: text.noStation, note: text.bus };
};

const SELLERS: Record<string, Names> = { 'NOL 티켓': { en: 'NOL Ticket' }, 'YES24 티켓': { en: 'YES24 Ticket' }, 멜론티켓: { en: 'Melon Ticket' }, 티켓링크: { en: 'Ticketlink' } };
export const sellerText = (seller?: string, lang: Lang = 'ko'): string => (seller ? inLang(seller, SELLERS[seller], lang) : TEXT[lang].unknown);

const SALES: Record<string, Names> = {
  선예매: { en: 'Fan club presale', ja: 'ファンクラブ先行', 'zh-Hant': '會員預售' },
  '일반 예매': { en: 'General sale', ja: '一般販売', 'zh-Hant': '一般售票' },
  '추가 좌석': { en: 'Extra seats', ja: '追加席', 'zh-Hant': '加開座位' },
};
export const saleText = (open: SaleOpen, lang: Lang = 'ko'): { label: string; when: string } => ({
  label: inLang(open.label, SALES[open.label], lang),
  when: dayTime(open.date, open.time, lang) + TEXT[lang].koreaTime,
});

type Age = { school: string; all: string; months: (n: string) => string; years: (n: string) => string; born: (year: string) => string };
const AGES: Record<Exclude<Lang, 'ko'>, Age> = {
  en: { school: 'Elementary school age and up', all: 'All ages', months: (n) => `${n} months and up`, years: (n) => `Ages ${n}+`, born: (year) => ` (born in ${year} or earlier)` },
  ja: { school: '小学生以上', all: '全年齢', months: (n) => `生後${n}か月以上`, years: (n) => `${n}歳以上`, born: (year) => `(${year}年生まれまで)` },
  'zh-Hant': { school: '國小學生以上', all: '不限年齡', months: (n) => `${n}個月以上`, years: (n) => `${n}歲以上`, born: (year) => `（${year}年及以前出生）` },
};
/** "7세 이상(2020년생까지)" → "Ages 7+ (born in 2020 or earlier)". 모르는 모양이면 한국어 그대로. */
export const ageText = (age?: string, lang: Lang = 'ko'): string => {
  if (!age || lang === 'ko') return age ?? '';
  const say = AGES[lang];
  if (age === '초등학생 이상') return say.school;
  if (/^전체\s*관람\s*가(능)?$/.test(age)) return say.all;
  const months = /^(\d+)개월 이상$/.exec(age);
  if (months) return say.months(months[1]);
  const found = /^(?:만 )?(\d+)세 이상(?:\((\d{4})년생까지\))?$/.exec(age);
  return found ? say.years(found[1]) + (found[2] ? say.born(found[2]) : '') : age;
};

/** 표지 이름 밑의 한 줄: "엑소 유닛, 카이·세훈" / "EXO unit". 팀과 무대 이름이 같으면 빈 글자. */
export const actText = (show: Pick<Show, 'name' | 'artist' | 'actNote'>, lang: Lang = 'ko'): string => {
  if (lang === 'ko') return show.actNote ?? (show.name !== show.artist ? show.artist : '');
  if (show.name === show.artist) return '';
  const team = artistText(show.artist, lang);
  return /유닛/.test(show.actNote ?? '') ? TEXT[lang].unit(team) : /멤버/.test(show.actNote ?? '') ? TEXT[lang].member(team) : team;
};
export const nameText = (show: Pick<Show, 'name' | 'nameEn'>, lang: Lang = 'ko'): string => (lang === 'ko' ? show.name : artistText(show.name, lang, show.nameEn));
/** 공연 제목. 한국어가 아니면 공연에 저장된 영어 제목을 쓴다. */
export const titleText = (show: Pick<Show, 'title' | 'titleEn'>, lang: Lang = 'ko'): string => inLang(show.title, { en: show.titleEn }, lang);

/** "예매처에서 확인, 2027년 1월 1일" / "Checked: Ticket seller, Jan 1, 2027" */
export const checkedText = (show: Pick<Show, 'source' | 'checkedOn'>, lang: Lang = 'ko'): string =>
  show.source ? TEXT[lang].checked(SOURCE_LABEL[lang][show.source], show.checkedOn ? yearDay(show.checkedOn, lang) : '') : TEXT[lang].noSource;
/** "약 1.2km" / "about 1.2 km" */
export const kmText = (km: number, lang: Lang = 'ko'): string => (km < 0.1 ? TEXT[lang].here : TEXT[lang].away(km.toFixed(1)));

/** 좌석마다 다른 가격. 한 가지 값이면 위에 적은 가격과 같은 말이라서 적지 않고, 좌석 이름이 한국어라서 한국어 화면에만 적는다. */
export const seatText = (show: Pick<Show, 'seats' | 'priceMin' | 'priceMax'>, lang: Lang = 'ko'): string =>
  (lang === 'ko' && show.priceMin !== undefined && show.priceMin !== show.priceMax && show.seats) || '';

/** KOPIS 에서 온 공연이 보이는 화면의 맨 아래에 꼭 적는 출처. KOPIS 가 정해 준 글자라서 다른 언어 화면에서도 그대로 적는다. */
export const KOPIS_SOURCE = '출처: (재)예술경영지원센터 공연예술통합전산망(www.kopis.or.kr)';
