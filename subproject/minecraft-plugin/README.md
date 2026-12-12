# KRIDE 마인크래프트 플러그인 (마인크래프트 연결 M3)

KRIDE 에서 모은 블록 기념품을 마인크래프트 자바 에디션 서버의 "내 자리"에 세우는 플러그인이다.
마인크래프트 공식 제품이 아니다.

## 한 줄

플레이어가 게임에서 `/kride <연결 코드>` 를 입력하면 KRIDE 계정과 이어지고, 성지에서 받은 블록과 사진으로 만든 블록이 그 사람의 자리에 아래층부터 쌓인다.

## 흐름

1. 웹의 도감 화면(`/view/BLOCK_BOOK`)에서 "연결 코드 받기"를 누른다. 8글자, 10분, 한 번만 쓸 수 있다.
2. 마인크래프트 자바 에디션으로 KRIDE 서버에 접속한다.
3. 채팅 창에 `/kride <코드>` 를 입력한다.
4. 플러그인이 KRIDE 서버에 코드를 확인하고, 그 사람의 블록 목록을 받아 자리에 세운다. 그 사람은 자기 자리 입구로 옮겨진다.
5. 그 뒤로는 접속할 때마다 새로 받은 블록이 더해지고, 웹에서 지운 사진 블록은 치워진다.

## 필요한 것

- Paper 서버 1.21 이상 (자바 21 이상). 이 플러그인은 Paper 용이다.
- KRIDE 서버에 `KRIDE_MINECRAFT_SERVER_TOKEN` 이 설정돼 있어야 한다(M2). 이 값이 비어 있으면 KRIDE 쪽 기능이 닫혀 있다.
- 게임 서버의 `server.properties` 는 `online-mode=true` 로 둔다. 꺼 두면 남의 이름으로 접속할 수 있다.

## 만들기

```bash
./gradlew build
```

`build/libs/kride-minecraft-0.1.0.jar` 가 생긴다. 시험도 함께 돈다.
GitHub 의 자동 검사(`minecraft-plugin`)에서도 같은 파일을 내려받을 수 있다.

## 설치

1. 위의 jar 파일을 게임 서버의 `plugins/` 폴더에 넣고 서버를 켠다.
2. `plugins/Kride/config.yml` 이 생긴다. 아래 세 값을 채우고 서버를 다시 켠다.

| 설정 | 넣을 값 |
|---|---|
| `kride.api-url` | KRIDE 서버(Spring) 주소. 끝에 `/api` 를 붙이지 않는다 |
| `kride.catalog-url` | 웹이 내주는 블록 모양 자료 주소. `…/api/kride/minecraft/catalog` 로 끝난다 |
| `kride.token` | KRIDE 서버의 `KRIDE_MINECRAFT_SERVER_TOKEN` 과 같은 값 |

- 열쇠(`kride.token`)는 남에게 보이면 안 된다. `config.yml` 에 적는 대신 게임 서버의 환경 변수 `KRIDE_MINECRAFT_SERVER_TOKEN` 으로 넣어도 된다.
- 세 값 중 하나라도 비어 있으면 `/kride` 는 "서버 설정이 아직 끝나지 않았어요"라고만 답한다.
- KRIDE 서버 설정 `KRIDE_MINECRAFT_SERVER_ADDRESS` 에 게임 서버 주소를 넣으면 웹 화면의 안내에 그 주소가 보인다.

## 진짜 게임 서버에서 돌려 보기 (미니PC)

`test-server/` 폴더에 시험 환경이 있다. 파일을 두 번 눌러 Paper 서버를 받고 켜며, 진짜 KRIDE 서버 없이도 흉내 KRIDE 서버로 블록을 세워 볼 수 있다. 순서는 `test-server/README.md`.

## 명령

| 명령 | 누가 | 하는 일 |
|---|---|---|
| `/kride <코드>` | 누구나 | KRIDE 계정과 잇고 블록을 세운다 |
| `/kride sync` | 누구나 | 새로 받은 블록을 지금 가져온다 |
| `/kride home` | 누구나 | 내 자리 입구로 간다 |
| `/krideadmin photos <이름> off\|on` | 운영자 | 한 사람의 사진 블록을 가리거나 다시 보인다 |
| `/krideadmin sync <이름>` | 운영자 | 한 사람의 자리를 지금 다시 맞춘다 |

권한: `kride.admin`(운영자 명령), `kride.build`(블록 세상에서 블록을 놓고 부수기). 둘 다 기본값은 서버 운영자(op)만이다.

## 자리 모양

- 블록은 따로 만든 평평한 세상 `kride_blocks` 에 선다. 없으면 플러그인이 만든다.
- 사람마다 자리 하나(가로 128칸 × 세로 192칸)를 받는다. 자리는 한 줄에 8개씩 늘어선다.
- 자리의 남쪽 끝이 입구이고 이름 팻말이 있다. 입구 쪽에 받은 블록 칸 24개, 그 뒤에 사진 블록 칸 30개가 있다.
- 블록은 앞면이 입구를 보게 선다. 입구에서 북쪽을 보면 웹의 앞모습 그림과 같게 보인다.
- 받침 색으로 종류를 구분한다: 흰색(석영) = 현장에서 위치로 확인한 블록, 회색(매끄러운 돌) = 방문 체크로 받은 블록, 나무 = 사진 블록. `config.yml` 의 `pads` 에서 바꿀 수 있다.
- 블록 앞에 팻말이 선다. 받은 블록은 모양 이름과 "위치 확인됨 / 위치 확인 안 됨", 사진 블록은 "사진 블록"만 적는다.

## 규칙

- 게임 서버는 KRIDE 의 계정 번호 · 이름 · 비밀번호를 모른다. 게임 계정 번호로 블록 목록만 받는다.
- 블록 세상에서는 운영자가 아닌 사람이 블록을 놓거나 부수지 못하고, 블록에 대고 도구나 물건을 쓰지 못하고(도끼로 밀랍 벗기기, 뼛가루 뿌리기 등), 팻말을 고치지 못하고, 서로 때리지 못한다. 음식 먹기는 된다.
- 블록의 색은 색 대응표(83개 블록)에서 가장 가까운 블록으로 바뀐다. 표와 계산은 웹(`lib/blocks/minecraftPalette.ts`)과 `MinecraftPalette.java` 에 똑같이 있다. 한쪽을 고치면 다른 쪽도 고친다.
- 사진 블록의 이름은 사람이 마음대로 넣을 수 있는 글이라 팻말에 적지 않는다.
- 부적절한 사진 블록은 운영자가 `/krideadmin photos <이름> off` 로 그 사람의 사진 블록을 모두 가린다. `photo-blocks.enabled: false` 로 하면 서버 전체에서 사진 블록을 세우지 않는다.
- 웹에서 연결을 끊으면 다음에 접속했을 때 자리의 블록을 치운다. 자리 번호는 그대로 둔다.
- KRIDE 에 닿지 않을 때는 이미 세운 블록을 건드리지 않는다.
- 칸보다 큰 블록(가로 18칸, 깊이 16칸 초과)이나 칸 수를 넘는 블록은 세우지 않고 서버 기록에 남긴다.
- 누가 어느 자리를 쓰는지와 세워 둔 블록은 `plugins/Kride/plots.yml` 에 적는다. 이 파일을 지우면 자리 배정이 처음부터 다시 된다.
- `/kride` 는 한 사람이 5초에 한 번만 쓸 수 있다.

## 코드 위치

| 파일 | 하는 일 |
|---|---|
| `model/MinecraftPalette.java` | 색 → 마인크래프트 블록. 웹의 `lib/blocks/minecraftPalette.ts` 와 같은 표, 같은 계산 |
| `model/BlockShape.java` | 블록 모양 읽기와 검사. 웹의 `parseBlockModel` 과 같은 한도 |
| `model/Catalog.java` · `model/PlayerBlocks.java` | 웹의 모양 자료와 KRIDE 서버의 블록 목록 읽기 |
| `api/HttpKrideBackend.java` | KRIDE 에 묻기: 코드 확인, 블록 목록, 모양 자료(5분 보관) |
| `plot/PlotLayout.java` | 자리와 칸의 위치 계산 |
| `plot/SyncPlanner.java` | 세워진 것과 세워져야 하는 것을 비교해 할 일 정하기 |
| `plot/PlotBuilder.java` · `plot/BuildQueue.java` | 블록 놓기 목록 만들기와 조금씩 나눠 놓기 |
| `plot/PlotStore.java` | `plots.yml` 읽고 쓰기 |
| `SyncService.java` | 한 사람의 자리를 KRIDE 목록과 맞추는 전체 흐름 |
| `KrideCommand.java` · `KrideAdminCommand.java` · `KrideListener.java` | 명령, 접속 때 맞추기, 블록 세상 보호 |

## 시험

`./gradlew test` 로 돈다. 진짜 게임 서버 대신 흉내 서버(MockBukkit)를 쓴다.

- `src/test/resources/catalog.json` 은 웹의 `/api/kride/minecraft/catalog` 가 내주는 것과 같은 내용이고, `color-picks.txt` 는 웹이 729가지 색마다 고른 블록이다. 플러그인 시험은 이 자료와 같은 블록을 고르는지 본다.
- 이 두 파일은 웹의 시험이 만든다. 도감 블록이나 색 대응표를 바꾸면 웹 폴더(`subproject/SDUI/metadata-project`)에서 아래를 돌려 다시 만들고, `MinecraftPalette.java` 도 같이 고친다. 다시 만들지 않으면 웹 시험이 실패해서 알려 준다.

```bash
UPDATE_MINECRAFT_FIXTURES=1 npx jest tests/integration/minecraft-plugin-fixtures.test.ts
```

## 확인하지 못한 것

- 진짜 Paper 서버와 진짜 게임 화면에서는 한 번도 돌려 보지 못했다. 흉내 서버에서 블록 위치 · 종류 · 팻말 글자까지만 확인했다.
- 진짜 KRIDE 서버와는 이어 보지 못했다. 같은 주소와 같은 답 모양을 쓰는 흉내 서버로 확인했다.
- 색 대응표의 색 값은 게임(1.21.8)의 블록 그림 파일을 평균 내서 구했다. 진짜 게임 화면에서 블록이 어떻게 보이는지는 눈으로 확인하지 못했다.
- 순수한 빨강(`#ff0000`)은 게임에 그만큼 밝은 빨강 블록이 없어 주황 콘크리트로 바뀐다. 보통 쓰이는 빨강(`#d32f2f` 등)은 레드스톤 블록이나 빨간 양털이 된다.
