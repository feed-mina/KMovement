#!/usr/bin/env bash
# CI 안드로이드 에뮬레이터에서 앱을 켜고 첫 화면(MAIN_PAGE)이 실제로 뜨는지 본다.
# "불러오는 중…"이나 "화면을 불러오지 못했습니다."에 머무르면 실패로 끝낸다.
set -Eeuo pipefail

artifact_dir="${GITHUB_WORKSPACE}/artifacts/main-page-android"
mkdir -p "$artifact_dir"

capture() {
  adb exec-out screencap -p > "$artifact_dir/screen.png" 2>/dev/null || true
  adb logcat -d -t 1200 > "$artifact_dir/logcat.txt" 2>/dev/null || true
}
trap capture EXIT

cd "${GITHUB_WORKSPACE}/subproject/SDUI/kride/apps/mobile"
apk="android/app/build/outputs/apk/release/app-release.apk"
test -f "$apk"
adb install -r "$apk"
adb shell am force-stop com.kride.mobile
adb shell monkey -p com.kride.mobile -c android.intent.category.LAUNCHER 1 >/dev/null

dump_ui() {
  adb shell uiautomator dump /sdcard/main-window.xml >/dev/null 2>&1 || return 1
  adb pull /sdcard/main-window.xml "$artifact_dir/window.xml" >/dev/null 2>&1
}

# 앱이 화면 정보를 받을 시간을 넉넉히 준다(최대 약 2분).
for attempt in $(seq 1 60); do
  sleep 2
  dump_ui || continue
  if grep -Fq '화면을 불러오지 못했습니다' "$artifact_dir/window.xml"; then
    echo "첫 화면이 오류 화면으로 끝났습니다(시도 $attempt)." >&2
    grep -o 'text="[^"]*"' "$artifact_dir/window.xml" | head -20 >&2
    exit 1
  fi
  if grep -Fq '불러오는 중' "$artifact_dir/window.xml"; then
    continue
  fi
  # 첫 화면이 뜨면 KRIDE 제목과 화면 정보로 그린 글자들이 나온다.
  texts="$(grep -o 'text="[^"]\+"' "$artifact_dir/window.xml" | wc -l)"
  if grep -Fq 'text="KRIDE"' "$artifact_dir/window.xml" && [ "$texts" -ge 4 ]; then
    echo "첫 화면이 떴습니다(시도 $attempt, 글자 $texts 개)."
    grep -o 'text="[^"]\+"' "$artifact_dir/window.xml" | head -15
    sleep 3
    exit 0
  fi
done

echo "2분 안에 첫 화면이 뜨지 않았습니다." >&2
grep -o 'text="[^"]*"' "$artifact_dir/window.xml" 2>/dev/null | head -20 >&2 || true
exit 1
