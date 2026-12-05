# 모바일 Expo Go 58 실기기 검증 체크리스트 (2026-12-05)

기준: main `d54a752` · PR #357(SDK 58 업그레이드)·#358(개발 빌드 준비) 머지 이후, 아직 실기기로 확인하지 않은 항목을 기록하는 문서.
가이드: `docs/2026-11-29/mobile-expo58-upgrade/` 8장 · 실행 방법: `subproject/SDUI/kride/apps/mobile/DEPLOYMENT.md`

이 문서는 **결과를 적어 넣는 용도**다. 각 표의 `결과` 칸에 `통과` / `실패` / `건너뜀` 중 하나를 쓰고, 실패는 `메모`에 화면 첫 오류 줄을 남긴다.
증거 사진은 이 폴더의 `evidence/` 아래에 `<번호>-<짧은이름>.png`로 둔다(예: `evidence/06-focus-map.png`).

---

## 0. 테스트 환경 기록

| 항목 | 값 |
|---|---|
| 날짜 | |
| 테스트한 사람 | |
| 폰 기종 / Android 버전 | |
| Expo Go 버전 (Play 스토어 → 앱 정보) | |
| PC Node 버전 (`node -v`, 22.13 이상) | |
| pnpm 버전 (`pnpm -v`, 9.15.9) | |
| main 커밋 (`git rev-parse --short HEAD`) | |
| Metro 연결 방식 (LAN / tunnel) | |
| `EXPO_PUBLIC_API_BASE` (.env) | |
| 로그인에 쓴 테스트 계정 (아이디만, 비밀번호 금지) | |

### 시작 전 준비 (한 번만)

```powershell
cd <repo>\subproject\SDUI\kride
corepack enable
corepack prepare pnpm@9.15.9 --activate
pnpm install
cd apps\mobile
Copy-Item .env.example .env     # 기본값 yerin.duckdns.org 그대로 두면 로컬 서버 없이 테스트 가능
```

폰과 PC가 같은 Wi-Fi에 있어야 한다. 안 되면 `pnpm run start:tunnel`.

---

## A. PC에서 먼저 돌리는 검사 (클라우드에서 못 돌린 것)

클라우드 컨테이너는 api.expo.dev가 막혀 있어 아래 두 가지는 아직 온라인으로 확인되지 않았다.

| # | 명령 | 통과 기준 | 결과 | 메모 |
|---|---|---|---|---|
| A1 | `npx expo install --check` | "Dependencies are up to date" 또는 제안 변경 0개. 제안이 있으면 그 목록을 메모에 적고 **아직 적용하지 않는다** | | |
| A2 | `npx expo-doctor@latest` | 20개 중 네트워크 검사 2개 추가 통과 → 19/20. 남는 1개는 eas-cli devDependency 권고(기존 이슈) | | |
| A3 | `pnpm exec jest --runInBand` | 16 suites / 78 tests 통과 | | |
| A4 | `$env:EXPO_NO_WATCHMAN="1"; pnpm run export:android` | `dist/_expo/static/js/android/*.hbc` 생성 | | |

A1·A2가 실패하면 실기기 테스트 전에 원인을 먼저 본다. A3·A4는 PR #357·#358에서 통과했으므로 로컬 환경 확인용이다.

---

## B. Expo Go 58 체크리스트 (필수, 위에서 아래 순서)

Metro 시작: `pnpm run start:clear` (LAN) 또는 `pnpm run start:tunnel`. Expo Go에서 QR 스캔.
**앞 항목이 실패하면 뒤 항목은 보지 않고** 실패 항목의 메모와 사진만 남긴다.

| # | 확인할 일 | 조작 | 통과 기준 | 결과 | 사진 | 메모 |
|---|---|---|---|---|---|---|
| B1 | 번들 수신 | QR 스캔 | 호환 오류 없이 "불러오는 중…" 다음에 화면이 뜬다. 빨간 화면이면 첫 줄 기록 | | `evidence/01-*.png` | |
| B2 | 첫 화면 MAIN_PAGE | 자동 진입 | KRIDE 제목과 벤토 카드. 로딩 줄에 `yerin.duckdns.org` | | `evidence/02-*.png` | |
| B3 | 로그인 LOGIN_PAGE | 도메인 칩 선택 → 아이디·비밀번호 → 로그인 | MAIN_PAGE로 이동. 틀린 비밀번호는 "로그인 정보가 올바르지 않습니다" 알림 | | `evidence/03-*.png` | |
| B4 | 세션 유지 | 앱 강제 종료 → 재실행 | 로그인 상태 유지(보안저장소). 자동 테스트가 없는 유일한 항목 | | `evidence/04-*.png` | |
| B5 | 온보딩 INTRO1→5 | 기간 → 아티스트 → 지역 → 목적 → 예산 | 카드·슬라이더가 보이고 다음으로 이동. 예산 슬라이더(네이티브 모듈 5.2.1) 특히 확인 | | `evidence/05-*.png` | |
| B6 | 지도 KRIDE_FOCUS | 온보딩 끝 또는 `/FOCUS` | **실제 지도 타일과 마커**가 그려진다. 이전 SDK 51에서는 안내 문구만 나왔다 | | `evidence/06-*.png` | |
| B7 | 주소검색 모달 | REGISTER_PAGE → 주소 찾기 → "테헤란로 152" | 두 글자 이상 입력 후 결과 최대 10개, 선택 시 우편번호 `06236`·도로명이 칸에 들어감 | | `evidence/07-*.png` | |
| B8 | 이미지 선택 KPOP_AI_FIND | 의상 후보 사진 선택 | 한국어 권한 문구 → 사진 선택기 | | `evidence/08-*.png` | |
| B9 | 커뮤니티 COMMUNITY_LIST | 목록 → 글 보기 | 네이티브 화면이 그려지고 목록 로드 | | `evidence/09-*.png` | |

### B에서 함께 볼 것 (가이드 9장 위험 R4)

| # | 확인할 일 | 통과 기준 | 결과 | 메모 |
|---|---|---|---|---|
| B10 | 상단 여백 (edge-to-edge) | MAIN_PAGE·INTRO 화면의 "KRIDE" 제목이 상태바 아이콘과 겹치지 않는다 | | |
| B11 | 하단 여백 | 온보딩 "다음" 버튼이 시스템 내비게이션 바에 가리지 않는다 | | |

B10·B11이 실패해도 B 전체는 통과로 본다. 별건(안전 영역 여백 PR)으로 기록한다.

---

## C. 개발 빌드 체크리스트 (카카오 복귀 · Expo Go에서는 불가)

Expo Go는 `exp://` 스킴만 받으므로 카카오 로그인의 `kride://kakao-callback` 복귀는 개발 빌드가 있어야 한다. PR #358이 설정을 넣어 두었다.

빌드 (둘 중 하나):

```powershell
# (1) EAS 클라우드 빌드 — Expo 로그인 필요. 중복 빌드 가드가 먼저 실행된다
pnpm run eas:build:development

# (2) 로컬 빌드 — Android Studio/SDK가 있는 PC
npx expo run:android
```

주의: 패키지명이 같아서 개발 빌드가 폰의 preview APK를 덮어쓴다. 로컬 debug 키로 만든 빌드는 서명이 달라 **preview 앱을 먼저 삭제**해야 설치된다.

Metro: `pnpm run start:dev-client` → 폰의 "KRIDE" 개발 빌드 앱으로 접속(Expo Go 아님).

| # | 조작 | 통과 기준 | 결과 | 사진 | 메모 |
|---|---|---|---|---|---|
| C0 | 빌드 산출물 | APK 설치 성공, 앱 이름 KRIDE, 런처 화면에서 Metro 프로젝트가 보임 | | `evidence/c0-*.png` | |
| C1 | LOGIN_PAGE 카카오 버튼 | Chrome에 카카오 로그인 페이지, 주소에 `state=app` | | `evidence/c1-*.png` | |
| C2 | 동의·로그인 | 브라우저가 앱으로 넘김 ("열 수 있는 앱이 없음"이 아님) | | | |
| C3 | 복귀 직후 | "카카오 로그인 처리 중…" 후 MAIN_PAGE | | `evidence/c3-*.png` | |
| C4 | 강제 종료 후 재실행 | 로그인 유지 | | | |
| C5 | 앱을 완전히 끈 상태에서 C1~C3 반복 | 런처 화면 없이 바로 MAIN_PAGE (`launchMode: most-recent`) | | | |

수동 딥링크 확인(복귀가 안 될 때 앱 쪽인지 서버 쪽인지 가르기):

```powershell
adb shell am start -W -a android.intent.action.VIEW -d "kride://kakao-callback?accessToken=test" com.kride.mobile
```

이 명령으로 앱이 열리고 "카카오 로그인 처리 중…"이 보이면 앱 쪽 스킴 등록은 정상이고, 문제는 서버의 302 또는 브라우저 쪽이다.

---

## D. 실패했을 때 보는 곳

| 증상 | 먼저 볼 것 | 가이드 참조 |
|---|---|---|
| QR 뒤 "호환되지 않는 프로젝트" | 폰 Expo Go가 SDK 58용인지, `app.json`·`package.json`의 expo가 `~58.x`인지 | 3장 |
| "Failed to download remote update" | 네트워크. PC LAN IP가 폰에서 열리는지, 아니면 `start:tunnel` | web-to-app 가이드 6장 |
| 앱 시작 즉시 "Invalid hook call" / TurboModule 오류 | `pnpm why react-native react` 에 두 벌이 있는지 | 9장 R1 |
| 화면이 흰 배경에 검은 글자만 (스타일 없음) | NativeWind·worklets 플러그인. Metro 로그의 babel 경고 | 9장 R2 |
| 지도 자리에 "지도를 불러오지 못했습니다" | react-native-maps 로드 실패. Metro 로그의 require 오류 | 6장 6번 |
| 특정 화면이 비어 보임 | 웹에만 등록된 component_type. `GET /api/ui/<화면ID>` 응답의 componentType 수집 | 9장 R5 (별건) |
| 카카오 복귀 안 됨 | 위 adb 수동 딥링크로 앱/서버 가르기 | C절 |

Metro 터미널의 첫 오류 줄과 `adb logcat -d -t 300`의 마지막 부분을 메모에 붙인다.

---

## E. 결과 요약 (끝나면 채운다)

| 구역 | 통과 / 전체 | 판정 |
|---|---|---|
| A. PC 검사 | / 4 | |
| B. Expo Go 58 필수 (B1~B9) | / 9 | |
| B. 여백 확인 (B10~B11) | / 2 | 참고용 |
| C. 개발 빌드 · 카카오 복귀 | / 6 | |

판정 기준:

- **B1~B9 전부 통과** → "Expo Go 58에서 모바일 앱 동작 확인"으로 보고 `DEPLOYMENT.md` Store Readiness Note의 첫 조건이 충족된다.
- **C 전부 통과** → 카카오 로그인 복귀 확인. 다음은 EAS preview 빌드(versionCode 6)와 OTA 채널 재검증(가이드 10장 C안).
- 실패가 있으면 이 문서와 `evidence/`를 그대로 커밋하고, 실패 번호를 적은 이슈 또는 PR 코멘트로 넘긴다.

---

## 바꾸지 않는 것

- 서버·DB(`ui_metadata`, `/api/ui`)와 웹(`metadata-project`)은 이 검증으로 건드리지 않는다.
- 테스트 계정 비밀번호, 액세스 토큰, 카카오 키는 이 문서와 사진에 남기지 않는다. 사진에 토큰이 보이는 주소창은 가린다.
- `npm install`을 쓰지 않는다(pnpm만).
