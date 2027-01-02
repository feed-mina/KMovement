# KOPIS 공연 매일 받기와 '공연 확인' 화면

작성: 2027-01-02 · 근거 가이드: ME 저장소(GitHub `feed-mina/ME`) `docs/2027-01-01/kmovement-reference-benchmark/` ②단계
· 설계 승인: 2027-01-02 12:10 (한국)

## 한 줄

하루 한 번 KOPIS(공연예술통합전산망)에서 대중음악 공연을 받아 우리 아티스트의 공연을 찾고, 관리자가 승인한 것만 공개한다.

## 결정된 것

- 이미 있는 공연 줄은 지우지 않는다. 한 회가 한 줄인 모양과 설명 글 모양도 그대로 둔다(공개된 앱 0.3.18 이 설명 글을 읽는다).
- KOPIS 값은 확인 대기함에만 쌓는다. 공개된 값은 관리자가 누른 때만 바뀐다. 모르는 값은 비워 두고 "확인 중"이라고 적는다.
- KOPIS 에 없는 회차는 지우지 않는다. 나중에 더해진 회차가 KOPIS 에 빠지는 때가 있다.
- 포스터는 저장하지 않는다. KOPIS 에서 온 공연이 보이는 화면에는 출처 문구를 적는다.
- 열쇠는 GitHub 시크릿 `KOPIS_SERVICE_KEY` 에만 둔다. 값은 코드, 기록, 채팅에 적지 않는다.

## 만든 위치

서버 (`subproject/SDUI/SDUI-server/`, 묶음 `com.domain.kride.domain.kpop.show`)
- `V141__kopis_show_intake.sql` — `event` 에 칸 더하기(한국 공연 34줄은 값도 옮김), 새 표 `show_intake`(확인 대기함), `show_intake_run`(받은 기록), `artist_alias`(별명표)
- `V142__seed_artist_alias.sql` — 별명 580개. 멤버 본명은 한 명씩 위키백과와 견주었다
- `client/KopisClient` — KOPIS 호출. 열쇠가 주소에 들어가므로 이 밖에서는 부르지 않고, 오류 글에도 주소를 넣지 않는다
- `service/ShowIntakeService` · `ShowIntakeScheduler` — 매일 06:10(한국) 받기. 목록은 오늘부터 184일, 자세한 값은 한 번에 400건까지
- `service/ShowArtistMatcher` — 공연 이름과 출연자로 아티스트 찾기(확실, 애매, 이름만 같음, 못 찾음)
- `service/KopisRules` — KOPIS 글을 회차, 가격, 나이, 예매처로 읽기
- `service/ShowFormRules` — 공개할 값 검사, 설명 글 쓰기, 두 값 견주기
- `service/ShowReviewService` · `controller/AdminShowController` — 관리자 API `/api/admin/shows`

웹 (`subproject/SDUI/metadata-project/`)
- `app/admin/shows/page.tsx`, `components/admin/shows/`, `lib/admin/showReview.ts`, `services/adminShowService.ts`, `app/styles/admin-shows.css`
- 공개 화면은 `lib/kpop/concerts.ts` 의 `rowFacts` 가 새 칸을 먼저 읽고, 없으면 전처럼 설명 글을 읽는다. 앱의 같은 파일과 글자까지 같아야 한다(`tests/lib/concertsSync.test.ts`)

배포
- `.github/workflows/hostinger-kopis-key.yml` — "KOPIS 열쇠 넣기". 진짜로 한 번 불러 보고 통과한 열쇠만 서버 비밀 파일로 쓴다
- `.github/workflows/kopis-live-check.yml` — PR 에서 진짜 KOPIS 값과 읽는 규칙을 견준다(열쇠가 시크릿에 있을 때만)
- `deploy/hostinger/` 의 `g1-kopis.override.yml`, `apply_kopis_override.sh`, `check_kopis_answer.py`, 운영 안내서의 KOPIS 항목

## 켜는 순서

1. PR 을 합친다. 웹은 저절로 바뀐다.
2. Spring 이미지를 발행해 바꾼다. 이때 V141, V142 가 돈다. 바꾸기 전에는 '공연 확인' 화면이 열리지 않는다.
3. GitHub 에서 "KOPIS 열쇠 넣기"를 누른다.
4. `/admin/shows` 에서 '지금 받아 오기'를 누르고, '바뀐 공연'에서 이미 공개한 공연을 KOPIS 와 잇는다. 그다음 '새 공연'을 본다.

## 남은 것

- KOPIS 에 없는 공연(무료 공연, 공개 방송)은 전처럼 손으로 넣는다.
- 키는 받은 지 12개월이 지나거나 3개월 동안 쓰지 않으면 막힌다.
