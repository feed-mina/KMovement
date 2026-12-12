# 블록 기념품 (CUBU 아이디어 적용) 단계 계획

작성: 2026-12-05 · 근거 가이드: ME 저장소(GitHub `feed-mina/ME`) `docs/2026-12-05/kmovement-cubu-block-souvenir/`
· 같은 날 문서: `docs/2026-12-05/kmovement-block-souvenir-next-steps/`, `docs/2026-12-05/kmovement-block-souvenir-handover/`

## 한 줄

성지에 가면 블록 기념품을 받고, 작품별 도감에 모은다. AI 없이 완성되는 1~3단계를 먼저 만든다.

## 단계와 PR

| 단계 | 내용 | 상태 |
|---|---|---|
| 1 | 블록 뷰어 한 개: 3D 그리기 도구(three) 도입, 손으로 만든 블록 1개를 돌려 본다 | 합쳐짐 (#364) |
| 2 | 도감 화면과 저장 구조: 작품별 칸, 채움률, 받은 날짜·장소. 서버 DB 표도 함께 추가 | 합쳐짐 (PR 366) |
| 3 | "그곳에 있다" 확인 후 지급: 성지 반경 150m 안일 때만 받기, 받는 순간 연출 | 합쳐짐 (PR 367) |
| 4 | 사진→블록(쉬운 길): 사진 한 장을 그림을 이해하는 AI가 16칸 블록으로 바꾼다 | 합쳐짐 (PR 368). 모델 이름을 설정하기 전에는 닫혀 있음 |
| 5 이후 | 사진→입체→블록, 지도 디오라마, 조립 영상, 제휴 블록 | 써 본 뒤 결정 |

## 결정된 것 (2026-12-05)

- 3단계 받을 수 있는 거리: 150m.
- 3D 그리기 도구 `three` 설치: 승인받음. 블록 화면이 뜰 때만 내려받게 한다.
- 2단계 저장: 브라우저 저장만이 아니라 서버 DB 표도 함께 추가한다.
- PR은 한 단계씩 올리고, 앞 단계가 합쳐진 뒤 다음 단계를 진행한다.

## 1단계에서 만든 위치 (`subproject/SDUI/metadata-project/`)

- `lib/blocks/blockModel.ts` — 블록 한 개의 모양(칸 목록)과 검사, 그리기용 숫자 묶음, 앞모습 그림
- `lib/blocks/sampleBlocks.ts` — 손으로 만든 첫 블록 "전통 대문" (특정 장소가 아닌 일반 모양)
- `components/blocks/BlockViewer.tsx` — 3D로 돌려 보는 조각. 3D를 못 쓰면 앞모습 그림으로 대신
- `components/blocks/BlockFlatPreview.tsx` — 앞모습 그림. 2단계 도감의 작은 그림에도 쓴다
- `components/plugins/travel/BlockPreviewScreen.tsx` — 새 화면 `/view/BLOCK_PREVIEW` (메뉴에는 넣지 않음)
- `app/styles/blocks.css`

## 2단계에서 만든 위치

웹 (`subproject/SDUI/metadata-project/`)
- `lib/blocks/placeBlocks.ts` — 장소 종류를 본뜬 블록 9개(대문 · 팔각정 · 나무 · 다리 · 산 · 기차 · 미술관 · 공원 · 옛 골목집)
- `lib/blocks/blockCatalog.ts` — 도감 묶음과 장소. 첫 묶음을 바꾸려면 이 파일만 고친다
- `lib/blocks/blockBook.ts` — 받은 블록 보관(계정별 브라우저 저장), 받기 조건, 채움률
- `lib/travel/accountSync.ts` — 블록 맞추기 추가. 기존 저장 장소 · 여행 기록 맞추기와 따로 돌고 실패해도 서로 영향이 없다
- `components/plugins/travel/BlockBookScreen.tsx` — 새 화면 `/view/BLOCK_BOOK`. 내 여행 화면에 들어가는 길 1개

서버 (`subproject/SDUI/SDUI-server/`)
- `db/migration/V133__block_souvenir.sql` — 새 표 `user_block_souvenir` (기존 표 변경 없음)
- `domain/tour/travelops/` 아래 `BlockSouvenirController` · `BlockSouvenirService` · `BlockSouvenirRepository` · `BlockSouvenirDtos` (기존 자바 파일 변경 없음)
- 주소: `GET /api/v1/travel/me/block-souvenirs`, `POST /api/v1/travel/me/block-souvenirs/import`

## 2단계의 규칙

- 받을 수 있는 조건: 도감에 있는 장소이고, 여행 기록에서 "방문함"으로 표시했을 때. 3단계에서 실제 위치 확인으로 바꾼다.
- 받은 기록은 쌓이기만 한다. 같은 장소는 처음 받은 기록이 남는다(브라우저 · 서버 모두).
- 손님(로그인 전)이 받은 블록은 그 기기에만 남고, 이번 단계에서는 계정으로 옮기지 않는다.
- 첫 묶음: 성지 자료(V90)의 방탄소년단 관련 서울 장소 중 식당 · 카페 · 가게를 뺀 야외 · 공공 장소 9곳. 답을 받지 못해 정한 기본값이다.

## 3단계에서 만든 것

- `lib/blocks/blockLocation.ts` — 반경 150m(`COLLECT_RADIUS_M`), 거리 계산, 기기에 위치 묻기
- `lib/blocks/blockBook.ts` — 칸 상태 규칙 `slotInfo`, 받은 블록에 확인 방법(`proof`: location / visit) 추가
- `components/blocks/BlockViewer.tsx` — `assemble`: 받는 순간 칸이 아래층부터 쌓이는 연출
- `components/plugins/travel/BlockBookScreen.tsx` — "내 위치 확인" 단추, 거리 표시, "위치 확인 안 됨" 표시
- 서버: `V134__block_souvenir_verified_by.sql` (기존 표에 `verified_by` 칸 1개 추가), 블록 기념품 자바 파일 3개

## 3단계의 규칙 (2026-12-05 결정: 반경 150m)

- 위치를 확인했으면: 성지 150m 안일 때만 받는다. 방문 체크가 있어도 멀면 잠기고 거리를 보여 준다.
- 위치를 못 쓰면(허락 안 함 · 실패 · 오차 150m 초과): 방문 체크로 대신 받되 "위치 확인 안 됨"으로 남는다. (답이 없어 기본값으로 진행)
- 위치는 단추를 눌렀을 때 한 번만 묻고, 확인한 위치는 5분 동안만 쓴다.
- 좌표는 기기 안에서 거리 계산에만 쓴다. 저장하지 않고 서버로 보내지 않는다. 서버에는 확인 방법(LOCATION / VISIT_CHECK)만 남는다.
- 거리 확인은 기기에서만 한다. 위치를 속이는 앱이나 위치 거절로 우회할 수 있다(완전히 막지 못함).
- "위치 확인 안 됨"으로 받은 블록을 나중에 현장에서 "확인됨"으로 바꾸는 기능은 없다.

## 4단계에서 만든 것 (사진 → 블록)

- FastAPI `src/api/public_block.py` — `POST /api/public/block-from-photo`, `GET …/quota`. 모델의 답(앞에서 본 16x16 색 칸 + 칸마다 두께)을 검사해 블록 모양으로 바꾼다
- 웹 `app/api/kride/block-from-photo/route.ts` — 로그인 확인 뒤 서버 열쇠로 FastAPI 를 부르는 길 (AI 코스와 같은 방식)
- 웹 `lib/blocks/photoBlock.ts`, `components/plugins/travel/BlockPhotoScreen.tsx` — 새 화면 `/view/BLOCK_PHOTO`
- 테스트: `tests/test_public_block.py`, 웹 `tests/lib/blocks/photoBlock.test.ts` 등

## 4단계의 규칙 (답이 없어 안내 문서의 기본값으로 진행)

- 사람 사진: 막는다. 사람이 주인공이거나 로고 · 캐릭터가 주인공이면 모델이 거절하게 한다(모델 판단이라 완전하지 않다).
- 하루 무료 횟수: 한 사람 3번(`BLOCK_PHOTO_DAILY_LIMIT`). 거절 · 실패한 요청은 세지 않는다.
- AI 열쇠: 기존 `GROQ_API_KEY` 를 그대로 쓰고, 그림을 이해하는 모델 이름은 `KRIDE_BLOCK_VISION_MODEL` 로 따로 정한다. 비어 있으면 기능이 닫혀 있다(503).
- 기존 AI 코스와 같은 문지기: 로그인 + 허용된 시험 계정(`KRIDE_AI_TEST_USERS`), 같은 하루 비용 한도 장부. 사진 요청도 그 장부의 "한 사람 하루 10번"에 함께 세어진다.
- 사진은 저장하지 않는다. 웹이 긴 변 512칸으로 줄여 보내고, 서버가 다시 그려(부가 정보 제거) 모델에 한 번 보낸 뒤 버린다.
- 만든 블록은 이 기기에만 보관한다(최근 12개). 서버 DB 변경 없음. 성지 도감의 블록과는 따로다.

## 마인크래프트 연결 (2026-12-05 질문으로 확정)

자바 에디션, KRIDE 전용 서버 한 곳, 웹에서 받은 일회용 연결 코드를 게임에 넣으면 내 블록이 내 자리에 세워진다. 받은 블록과 사진 블록 둘 다 내보낸다. 세 묶음으로 나눈다: M1 사진 블록 서버 저장 → M2 연결 코드와 게임용 창구 → M3 플러그인과 서버 열기.

| 묶음 | 내용 | 상태 |
|---|---|---|
| M1 | 사진 블록 서버 저장 | 합쳐짐 (PR 369) |
| M2 | 연결 코드와 게임용 창구 | 합쳐짐 (PR 370) |
| M3 | 플러그인 | PR 올림. 진짜 게임 서버에서는 아직 돌려 보지 못함 |
| M3 | 게임 서버 열기 | 미니PC용 시험 환경을 만듦 (`subproject/minecraft-plugin/test-server/`). 진짜 서버에서는 아직 돌려 보지 못함 |

### M1에서 만든 것 (사진 블록 서버 저장)

- DB 표 `user_photo_block` (V135): 누구(`user_sqno`) · 웹이 붙인 번호(`client_id`) · 이름 · 모양(`model_json`) · 만든 시각. 기존 표는 바꾸지 않는다.
- 서버 주소: `GET /api/v1/travel/me/photo-blocks` (목록), `POST /api/v1/travel/me/photo-blocks/sync` (기기에서 지운 번호와 새 블록을 보내고 남은 목록을 받음). `PhotoBlockController → PhotoBlockService → PhotoBlockRepository`.
- 웹: `lib/blocks/photoBlock.ts` 에 올라간 표시(`synced`)와 지운 번호 대기 목록(`kride:photo-blocks-removed.v1`), `lib/travel/accountSync.ts` 의 `syncPhotoBlocks`.

### M1의 규칙

- 계정당 30개(`MAX_BLOCKS` = 웹 `MAX_KEPT`). 넘으면 오래된 것부터 지운다.
- 서버는 모양을 검사만 한다: 가로 · 높이 16칸, 깊이 8칸, 색 8개 이하(사진 → 블록 서버가 만드는 크기). 5단계에서 더 큰 블록을 만들면 이 한도를 함께 올린다.
- 받은 블록과 달리 지울 수 있다. 로그인한 채 지우면 계정에서도 지워지고, 다른 기기에서도 사라진다.
- 손님 상태에서 만든 블록은 그 기기에만 남는다(받은 블록과 같은 규칙).
- 서버는 블록이 실제로 AI가 만든 것인지 확인하지 않는다. 로그인한 사람이 직접 요청을 만들면 한도 안의 아무 모양이나 넣을 수 있다. M2에서 남에게 보이는 범위를 정할 때 함께 다룬다.

### M2에서 만든 것 (연결 코드와 게임용 창구)

- DB 표 `user_minecraft_link` (V136): 계정당 한 줄. 연결 코드(`link_code`, `code_expires_at`)와 이어진 게임 계정(`player_uuid`, `player_name`, `linked_at`).
- 웹에서 쓰는 주소(로그인 필요): `GET /api/v1/travel/me/minecraft-link` 상태, `POST .../code` 코드 받기, `DELETE` 연결 끊기.
- 게임 서버만 쓰는 주소(열쇠 `X-Kride-Game-Token`): `POST /api/v1/game/minecraft/link` {code, playerUuid, playerName}, `GET /api/v1/game/minecraft/players/{uuid}/blocks` → 받은 블록(번호)과 사진 블록(모양).
- 공개 자료: `GET /api/kride/minecraft/catalog` (Next) — 도감 블록의 모양과 마인크래프트 블록 이름(`materials`), 색 대응표(`palette`). 색 대응은 `lib/blocks/minecraftPalette.ts`.
- 화면: 도감(`/view/BLOCK_BOOK`) 아래 "마인크래프트 연결" 칸 (`MinecraftLinkPanel`).

### M2의 규칙

- 서버 설정 `KRIDE_MINECRAFT_SERVER_TOKEN` 을 넣기 전에는 기능 전체가 닫혀 있고 화면에 연결 칸이 보이지 않는다. `KRIDE_MINECRAFT_SERVER_ADDRESS` 는 화면 안내에 보여 줄 게임 서버 주소다.
- 연결 코드는 헷갈리는 글자를 뺀 8글자, 10분, 한 번만 쓴다. 새로 받으면 앞의 코드는 못 쓴다.
- 한 KRIDE 계정에 게임 계정 하나, 한 게임 계정에 KRIDE 계정 하나. 게임 계정이 다른 KRIDE 계정의 코드를 넣으면 앞의 연결이 풀린다.
- 게임 서버에는 KRIDE 계정 번호 · 이름을 주지 않는다. 게임 계정 번호로 블록 목록만 준다.
- 색 대응표는 처음에 콘크리트 16색 + 테라코타 16색이었고, M3에서 83개로 넓히고 계산을 바꿨다(아래 "M3의 색 대응"). 게임에 밝은 원색 블록이 적어 순수한 빨강(`#ff0000`)은 주황 콘크리트로 바뀐다.
- 게임 안 명령은 `/kride <코드>` 로 안내한다(M3 플러그인이 이 이름으로 만든다).

### M3에서 만든 것 (플러그인) — `subproject/minecraft-plugin/`

- Paper 서버(1.21 이상, 자바 21)에 넣는 플러그인. 이 저장소 안에 따로 떨어진 Gradle 프로젝트로 두었다. 웹 · 서버 배포와는 엮이지 않는다.
- 게임 명령: `/kride <코드>`(잇고 세우기), `/kride sync`, `/kride home`. 운영자 명령: `/krideadmin photos <이름> off|on`, `/krideadmin sync <이름>`.
- 접속할 때마다 KRIDE 의 목록과 자리를 맞춘다: 새 블록은 세우고, 웹에서 지운 사진 블록은 치우고, 그대로인 블록은 건드리지 않는다.
- 사람마다 자리 하나(128 × 192칸): 입구 쪽에 받은 블록 칸 24개, 뒤에 사진 블록 칸 30개. 블록은 아래층부터 조금씩 쌓인다.
- 자동 검사에 `minecraft-plugin` 을 추가했다. 빌드와 시험을 돌리고 jar 파일을 내려받을 수 있게 남긴다.
- 설치 · 설정 · 코드 위치는 `subproject/minecraft-plugin/README.md` 에 있다.

### M3의 규칙 (답이 없어 기본값으로 진행한 것 포함)

- 서버 종류는 Paper. 플러그인은 이 저장소 안에 둔다. (인수인계 문서는 따로 관리하는 편이 낫다고 했다. 폴더째 옮기면 된다.)
- 블록은 따로 만든 평평한 세상 `kride_blocks` 에 선다. 그 세상에서는 운영자가 아니면 블록을 놓거나 부수지 못한다.
- "위치 확인 안 됨" 블록은 받침 색으로 구분한다: 흰색 = 위치 확인됨, 회색 = 방문 체크, 나무 = 사진 블록. 팻말에도 적는다.
- 사진 블록은 본인 자리에만 선다. 팻말에는 "사진 블록"만 적고 사람이 붙인 이름은 적지 않는다(함께 쓰는 서버라 마음대로 넣은 글이 보이면 안 된다).
- 부적절한 사진 블록은 운영자가 그 사람의 사진 블록을 모두 가리는 것으로 치운다. 블록 하나만 가리거나 게임 안에서 신고하는 기능은 없다.
- 팻말의 받은 블록 이름은 웹이 내주는 모양 이름(예: 팔각정)이다. 장소 이름(예: 북악팔각정)은 게임 서버에 주는 자료에 믿을 수 있는 값이 없어 쓰지 않았다.
- 웹에서 연결을 끊으면 다음 접속 때 자리의 블록을 치운다. 자리 번호는 남는다.
- 색 계산은 웹과 플러그인이 똑같아야 한다. 플러그인 시험이 웹의 자료(`catalog.json`, `color-picks.txt`)로 이를 확인하고, 웹 시험(`tests/integration/minecraft-plugin-fixtures.test.ts`)이 그 자료가 지금 웹과 같은지 확인한다.

### M3의 색 대응 (2026-12-06 고침)

- 고치기 전: 나무의 잎(`#7fae5a`)이 밝은 회색 콘크리트로, 나무 줄기(`#7a5536`)가 보라색 테라코타로 바뀌었다. 도감 블록 9개 가운데 6개에서 서로 다른 색이 같은 블록으로 뭉개졌다.
- 원인은 두 가지였다. ① 표에 색이 32개뿐이라 연한 파랑 · 청록 · 선명한 초록 · 나무색 · 크림색이 비어 있었다. ② 빨강 · 초록 · 파랑 숫자의 차이로 가까운 색을 골라서 채도가 낮은 초록 · 갈색이 회색 · 보라로 넘어갔다. (처음 적어 둔 "색 값이 눈대중"은 틀렸다. 게임의 블록 그림을 평균 내 보니 콘크리트 · 테라코타 값은 정확했다.)
- 고친 것 ① 표를 83개로 넓혔다: 콘크리트 · 테라코타 · 양털 16색씩 + 35개(눈, 석영, 사암, 점토, 돌, 껍질 벗긴 나무 9종, 버섯 블록, 밀랍 칠한 구리 2종, 프리즈머린, 얼음 2종, 이끼, 청금석 · 에메랄드 · 다이아몬드 · 레드스톤 · 자수정 · 퍼퍼 블록 등). 색 값은 게임(자바 에디션 1.21.8) 블록 그림의 평균이다.
- 고친 것 ② 사람 눈이 느끼는 차이에 맞춘 색 공간(Oklab)에서 비교한다. 거리 = 0.5 × 밝기 차이² + 색감 차이². 밝기를 절반만 세는 것은 밝기가 조금 달라도 색감이 맞는 블록을 고르기 위해서다.
- 표에 넣는 블록의 조건: 색이 고르고, 여섯 면이 같고, 꽉 찬 블록이고, 떨어지거나(모래 · 콘크리트 가루) 사라지거나(나뭇잎) 변하거나(밀랍 없는 구리) 빛나지 않는다. 레드스톤 블록은 신호를 내지만 표에 반응하는 블록이 없어 넣었다.
- 고친 뒤: 잎 → 연두 콘크리트 · 풍화된 구리 · 이끼, 줄기 → 껍질 벗긴 가문비나무, 대문의 붉은 기둥 → 빨간 양털, 유리 → 하늘색 양털, 물 → 프리즈머린 벽돌. 뭉개지는 도감 블록은 6개에서 2개로 줄었다. 나무와 공원에서 가까운 초록 두 가지(`#6a9a4b`, `#3f8f4f`)가 같은 블록(풍화된 구리)이 된다.
- 새 블록 때문에 보호를 늘렸다: 블록 세상에서 운영자가 아니면 블록에 대고 도구 · 물건을 쓰지 못한다(도끼로 밀랍 벗기기, 뼛가루로 이끼 퍼뜨리기, 괭이 · 삽으로 바닥 바꾸기). 음식 먹기는 된다.
- 이 색 값과 블록 고르기는 블록 그림 파일로 계산한 것이다. 진짜 게임 화면에서 눈으로 본 것은 아니다.

### 플러그인은 이 저장소의 것 하나만 쓴다 (2026-12-12)

- 같은 날 다른 작업에서 새 저장소 `feed-mina/kride-minecraft-plugin` 에 같은 일을 하는 플러그인을 한 번 더 만들었다. 둘을 따로 두면 같은 것을 두 번 고쳐야 해서 이 저장소의 `subproject/minecraft-plugin` 만 남기기로 했다.
- 새 저장소에는 "더 쓰지 않는다"는 안내만 남겼다. 그 저장소의 플러그인 파일은 게임 서버에 넣지 않는다(같은 `/kride` 명령을 써서 부딪힌다).
- 배포 설정이 `KRIDE_MINECRAFT_SERVER_TOKEN` 과 `KRIDE_MINECRAFT_SERVER_ADDRESS` 를 Spring 서버에 넘기게 됐다(EC2: GitHub Secret · Variable, Hostinger G1: VPS 의 `.env`). 값을 넣기 전에는 기능이 닫혀 있다.
- 진짜 서버에서 돌려 보는 순서는 ME 저장소 `docs/2026-12-12/kride-minecraft-real-server/` 에 있다.

### 미니PC용 게임 서버 시험 환경 (2026-12-13)

- 위치: `subproject/minecraft-plugin/test-server/`. 플러그인 폴더 안에 둔 것은 플러그인 코드로 jar 를 바로 만들고, 웹 시험이 만든 모양 자료(`src/test/resources/catalog.json`)를 그대로 쓰기 위해서다.
- 미니PC 는 Windows 로 보고 만들었다. 자바 21 만 있으면 되고, `.bat` 파일을 두 번 눌러 실행한다. 일하는 프로그램은 `KrideTestServer.java` 하나다.
- 순서: `1-setup.bat`(Paper 1.21.11 받기 · 플러그인 만들기 · 약관 동의 묻기) → `2-start-mock.bat`(흉내 KRIDE 서버 + 게임 서버) → `3-start-real.bat`(진짜 KRIDE 서버).
- 흉내 KRIDE 서버: 진짜 서버와 같은 주소 · 답 번호. 연결 코드는 `TEST2345`. 조종 화면(http://127.0.0.1:8765)의 버튼으로 받은 블록 더하기 · 사진 블록 지우기 · 연결 끊기를 해 본다. 사진 블록은 확인용 3개(색 띠, 앞뒤 확인용 F, 작은 탑).
- 진짜 서버로 켤 때는 게임 서버를 켜기 전에 모양 자료 주소와 열쇠를 먼저 확인해 알려 준다. 열쇠는 `config.yml` 에 적지 않고 환경 변수로만 건넨다.
- 기본은 이 PC 안에서만 접속된다. `home-network-on.bat` 으로 집 안의 다른 PC 에 열 수 있고, 그때는 허락한 이름만 들어온다.
- 약관 동의는 본인이 직접 `y` 를 입력해야 한다. 대신 동의해 두지 않는다.
- 확인한 것: 플러그인의 실제 요청 코드(`HttpKrideBackend`)가 흉내 서버의 답을 모두 읽는다. 준비 → 켜기 흐름은 게임 서버 자리에 대역 파일을 넣어 돌려 봤다.
- 확인 못 한 것: 진짜 Paper 파일로 켜기, Paper 내려받기, Windows 에서 `.bat` 실행. 작업 환경에서 Paper 내려받기 창구에 닿을 수 없었다.
- 자동 검사(`ci.yml`)에는 손대지 않았다. `java KrideTestServer.java selftest` 를 `minecraft-plugin` 검사에 넣을지는 정해야 한다.

### M3에서 남은 것

- 진짜 Paper 서버에 넣어 게임 화면에서 확인하기 (이 작업 환경에서는 Paper 서버 파일을 내려받을 수 없었다).
- 색 대응을 진짜 게임 화면에서 눈으로 확인하기 (계산은 고쳤다. 위 "M3의 색 대응").
- 게임 서버 열기: 어디에 둘지와 비용, 마인크래프트 이름 · 상표 규칙과 서버 운영 규칙 확인.

## 블록 모양을 한 가지로 정한 이유

`{ size, palette, voxels: [x, y, z, 색 번호] }` 한 가지로 받는다. 사람이 만든 블록과 나중에 AI가 답한 블록을 같은 검사(`parseBlockModel`)로 통과시키기 위해서다. 한 변 최대 32칸, 최대 8,000칸.

## 아직 정하지 않은 것

- 첫 묶음을 다른 작품·지역으로 바꿀지 (지금은 기본값)
- 첫 블록들을 누가 만들지 (직접 / 외주 / AI로 뽑고 다듬기)

## 지킬 것

- 사람 얼굴, 소속사·방송사 로고와 캐릭터는 블록으로 만들지 않는다.
- 2단계의 DB 표 추가는 PR에서 표 구조를 먼저 보여 주고 진행한다.
