# 블록 기념품 (CUBU 아이디어 적용) 단계 계획

작성: 2026-12-05 · 근거 가이드: ME 저장소 `docs/2026-12-05/kmovement-cubu-block-souvenir/`

## 한 줄

성지에 가면 블록 기념품을 받고, 작품별 도감에 모은다. AI 없이 완성되는 1~3단계를 먼저 만든다.

## 단계와 PR

| 단계 | 내용 | 상태 |
|---|---|---|
| 1 | 블록 뷰어 한 개: 3D 그리기 도구(three) 도입, 손으로 만든 블록 1개를 돌려 본다 | 합쳐짐 (#364) |
| 2 | 도감 화면과 저장 구조: 작품별 칸, 채움률, 받은 날짜·장소. 서버 DB 표도 함께 추가 | 이 PR |
| 3 | "그곳에 있다" 확인 후 지급: 성지 반경 150m 안일 때만 받기, 받는 순간 연출 | 합쳐짐 (PR 367) |
| 4 | 사진→블록(쉬운 길): 사진 한 장을 그림을 이해하는 AI가 16칸 블록으로 바꾼다 | PR 올림. 모델 이름을 설정하기 전에는 닫혀 있음 |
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

## 블록 모양을 한 가지로 정한 이유

`{ size, palette, voxels: [x, y, z, 색 번호] }` 한 가지로 받는다. 사람이 만든 블록과 나중에 AI가 답한 블록을 같은 검사(`parseBlockModel`)로 통과시키기 위해서다. 한 변 최대 32칸, 최대 8,000칸.

## 아직 정하지 않은 것

- 첫 묶음을 다른 작품·지역으로 바꿀지 (지금은 기본값)
- 첫 블록들을 누가 만들지 (직접 / 외주 / AI로 뽑고 다듬기)

## 지킬 것

- 사람 얼굴, 소속사·방송사 로고와 캐릭터는 블록으로 만들지 않는다.
- 2단계의 DB 표 추가는 PR에서 표 구조를 먼저 보여 주고 진행한다.
