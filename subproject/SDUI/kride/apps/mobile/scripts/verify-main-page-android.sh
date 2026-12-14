#!/usr/bin/env bash
# CI 안드로이드 에뮬레이터에서 앱을 켜고 첫 화면(MAIN_PAGE)이 실제로 뜨는지 본다.
# "불러오는 중…"이나 "화면을 불러오지 못했습니다."에 머무르면 실패로 끝낸다.
set -Eeuo pipefail

artifact_dir="${GITHUB_WORKSPACE}/artifacts/main-page-android"
mkdir -p "$artifact_dir"

report() {
  # 아티팩트를 못 내려받는 곳에서도 원인을 읽을 수 있게 작업 로그에도 남긴다.
  echo "--- 지금 앞에 떠 있는 창"
  adb shell dumpsys window 2>/dev/null | grep -E 'mCurrentFocus|mFocusedApp' | head -3 || true
  echo "--- 앱 실행 여부: $(adb shell pidof com.kride.mobile 2>/dev/null || echo '실행 안 됨')"
  echo "--- 앱 로그(마지막 40줄)"
  adb logcat -d -s ReactNativeJS:V ReactNative:V AndroidRuntime:E 2>/dev/null | tail -40 || true
}

capture() {
  adb exec-out screencap -p > "$artifact_dir/screen.png" 2>/dev/null || true
  adb logcat -d -t 1200 > "$artifact_dir/logcat.txt" 2>/dev/null || true
}
trap capture EXIT

cd "${GITHUB_WORKSPACE}/subproject/SDUI/kride/apps/mobile"
apk="android/app/build/outputs/apk/release/app-release.apk"
test -f "$apk"

# 막 켜진 에뮬레이터는 시스템 앱이 아직 바빠 "응답 없음" 창이 뜨기 쉽다.
# 그런 창은 띄우지 않게 하고, 잠시 진정될 시간을 준다.
adb shell settings put global hide_error_dialogs 1 || true
adb shell settings put secure anr_show_background 0 || true
sleep 30
adb shell input keyevent KEYCODE_HOME || true

adb install -r "$apk"
adb logcat -c || true
adb shell am force-stop com.kride.mobile
adb shell am start -W -n com.kride.mobile/.MainActivity

dump_ui() {
  timeout 20 adb shell uiautomator dump /sdcard/main-window.xml >/dev/null 2>&1 || return 1
  adb pull /sdcard/main-window.xml "$artifact_dir/window.xml" >/dev/null 2>&1
}

dismiss_system_dialog() {
  # 다른 앱의 "응답 없음" 창이 앞을 가리면 "기다리기"를 누르고 앱을 다시 앞으로 부른다.
  if grep -Eq "isn't responding|text=\"Wait\"" "$artifact_dir/window.xml"; then
    echo "시스템 '응답 없음' 창을 닫습니다."
    adb shell input keyevent KEYCODE_BACK || true
    adb shell am start -n com.kride.mobile/.MainActivity >/dev/null 2>&1 || true
    return 0
  fi
  return 1
}

# 앱이 화면 정보를 받을 시간을 넉넉히 준다(최대 약 3분).
deadline=$((SECONDS + 180))
attempt=0
while [ "$SECONDS" -lt "$deadline" ]; do
  attempt=$((attempt + 1))
  sleep 3
  dump_ui || continue
  dismiss_system_dialog && continue
  if grep -Fq '화면을 불러오지 못했습니다' "$artifact_dir/window.xml"; then
    echo "첫 화면이 오류 화면으로 끝났습니다(시도 $attempt)." >&2
    grep -o 'text="[^"]\+"' "$artifact_dir/window.xml" | head -20 >&2
    report
    exit 1
  fi
  if grep -Fq '불러오는 중' "$artifact_dir/window.xml"; then
    echo "아직 불러오는 중(시도 $attempt, ${SECONDS}초)"
    continue
  fi
  # 첫 화면이 뜨면 KRIDE 제목과 화면 정보로 그린 글자들이 나온다.
  texts="$(grep -o 'text="[^"]\+"' "$artifact_dir/window.xml" | wc -l)"
  if grep -Fq 'text="KRIDE"' "$artifact_dir/window.xml" && [ "$texts" -ge 4 ]; then
    echo "첫 화면이 떴습니다(시도 $attempt, 글자 $texts 개)."
    grep -o 'text="[^"]\+"' "$artifact_dir/window.xml" | head -20
    sleep 3
    exit 0
  fi
done

echo "3분 안에 첫 화면이 뜨지 않았습니다." >&2
grep -o 'text="[^"]\+"' "$artifact_dir/window.xml" 2>/dev/null | head -20 >&2 || true
report
exit 1
