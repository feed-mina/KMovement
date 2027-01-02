# 공연 화면의 일본어·중국어 번체와 제휴 예약 줄

작성: 2027-01-02 · 근거 가이드: ME 저장소(GitHub `feed-mina/ME`) `docs/2027-01-01/kmovement-reference-benchmark/` ⑤단계와 ⑥단계

## 한 줄

공연 목록, 공연 상세, 아티스트 화면을 네 언어로 읽게 하고, 공연 상세에 숙소와 체험의 제휴 링크가 들어갈 자리를 만든다.

## 결정된 것

- 언어마다 주소가 다르다: `/concerts`, `/en/concerts`, `/ja/concerts`, `/zh-hant/concerts`. 검색 사이트에는 서로가 같은 화면의 다른 언어라고 알리고, 맞는 언어가 없으면 영어를 보여 주게 한다.
- 이름은 지어내지 않는다. 아티스트, 공연장, 역은 소속사, 현지 예매처, 공공 안내에서 확인한 표기만 옮긴다. 없으면 영어, 영어도 없으면 한국어다. 장소 이름은 한국어 그대로 두고 그 까닭을 화면에 적는다.
- 제휴 링크는 줄마다 '광고'라고 적고, 수수료를 받는다는 말을 칸 위에 적는다. 링크가 하나도 없으면 칸을 그리지 않는다.
- 후기와 예약한 사람 수는 적지 않는다. 실제 기록이 없다.
- 제휴 가입과 약관 동의는 사용자가 직접 한다.

## 만든 위치

웹과 앱이 글자까지 같은 파일을 쓴다: `subproject/SDUI/metadata-project/lib/kpop/` ↔ `subproject/SDUI/kride/apps/mobile/src/concerts/` (`tests/lib/concertsSync.test.ts` 가 지킨다)
- `showLang.ts` — 언어 목록, 날짜와 가격을 적는 법
- `showText.ts` — 화면의 말. 앱에만 있는 말은 그 앱 화면의 `SAY` 에 있다
- `concerts.ts` 의 `NAMES`, `venues.ts` 의 `names`·`STATIONS` — 확인한 이름
- `partners.ts` — 제휴 링크와 '광고' 문구

웹: `lib/seo/concertPaths.ts`(언어별 주소), `app/{en,ja,zh-hant}/`(화면), `components/concerts/{LangMenu,PartnerRows}.tsx`, `lib/travel/booking.ts`(장소 상세와 저장한 코스의 예약 칸도 같은 제휴 목록을 먼저 본다)
앱: `src/concerts/{LangMenu,PartnerRows}.tsx`

## 제휴 링크 넣는 법

- **크리에이트립(체험):** `partners.ts` 의 `CREATRIP_CODE` 에 `AFF-` 로 시작하는 코드를 적는다. 영어, 일본어, 중국어 번체 화면에 줄이 나타난다. 숙소는 크리에이트립이 수수료를 주지 않는다.
- **그 밖의 제휴처:** `PARTNERS` 에 한 줄을 더한다. `links` 에 적은 언어에서만 보이고, `areas` 를 적으면 그 지역 공연에서만 보인다. 한국어 화면의 숙소 줄은 아직 없다(마이리얼트립 마케팅 파트너를 추천함).
- 고친 파일을 앱 폴더에 그대로 복사한다. 웹은 합치면 바뀌고, 앱은 새 버전을 공개해야 보인다.
- 누른 기록은 `booking_click` 표에 남는다. 공연 상세(`source` 가 `concert_detail`, `app_concert_detail`)에서는 `place_key` 가 `partners.ts` 의 `id` 이고, 장소 상세와 저장한 코스에서는 전처럼 장소 번호다.

## 언어를 더하는 법

`showLang.ts` 의 `Lang` 에 더하면 아직 옮기지 않은 곳을 타입 검사가 알려 준다. `concertPaths.ts` 의 주소, `siteConfig.ts` 의 `isPublicMarketingPath`, `app/<언어>/` 의 화면 세 개도 더한다.

## 확인하지 못한 것

- 일본어와 중국어 번체 문장은 Claude 가 옮겼고 아직 원어민이 읽어 보지 않았다.
- 백예린, 장원영, 차은우의 일본어와 중국어 표기는 찾아보지 않아서 영어로 나온다.
- 실제 화면을 브라우저나 휴대폰에서 열어 보지 않았다.
