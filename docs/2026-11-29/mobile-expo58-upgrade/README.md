# 모바일 앱 Expo Go 58 테스트 준비 가이드 (2026-11-29)

기준 커밋: main `1db5f88` · 코드 수정·배포 없음 (분석 문서)

## 왜
스토어의 Expo Go는 SDK 58 하나만 연다. `subproject/SDUI/kride/apps/mobile`은 Expo SDK 51(React Native 0.74.5)이라
QR을 찍어도 호환 오류로 열리지 않는다. 안드로이드 Expo Go 58에서 테스트하려면 모바일 앱을 SDK 58로 올려야 한다.

## 파일
- `kmovement-mobile-expo58-upgrade-guide-20261129-1db5f88.html` — 단일 HTML 가이드 (바깥 자원 없음, 브라우저로 바로 열기)
  - 01 오늘까지의 작업과 모바일의 위치 · 02 용어 · 03 왜 안 열리나(플로우차트)
  - 04 앱 구조(다이어그램) · 05 바꿀 의존성 21개 · 06 바꿀 파일 10개를 말로 풀어 설명
  - 07 작업 순서와 명령 · 08 Expo Go 58 검증 체크리스트 12항목 · 09 위험과 대안
  - 10 다음 작업 후보 A~D · 11 지킬 원칙 · 12 확인하지 못한 것

## 한 줄 결론
업그레이드의 무게는 코드가 아니라 의존성·설정에 있다. 앱 코드는 RN 0.87~0.88 삭제 API를 쓰지 않고,
SDK 58 Expo Go에는 react-native-maps가 포함되므로 기존 "Expo Go면 지도 숨김" 가드는 풀 수 있다.
카카오 로그인 복귀(`kride://`)와 OTA는 Expo Go에서 검증할 수 없어 개발 빌드가 필요하다.

## 참고
- https://expo.dev/changelog/sdk-58
- https://expo.dev/blog/how-to-upgrade-to-sdk-58
- https://docs.expo.dev/workflow/upgrading-expo-sdk-walkthrough
