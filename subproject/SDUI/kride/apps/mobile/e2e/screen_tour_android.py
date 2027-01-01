#!/usr/bin/env python3
"""KRIDE 안드로이드 앱 화면 투어 + 자동 화면 테스트.

에뮬레이터(또는 adb 로 연결된 휴대폰)에서 앱을 켜고
  1) screens.txt 의 화면을 하나씩 kride://화면ID 로 열어 사진을 찍고,
  2) 탐색 화면에서 ♡ 를 눌러 저장, 앱 다시 켜기, 저장 취소를 해 보고,
  3) 첫 화면(MAIN_PAGE)의 누를 수 있는 버튼을 하나씩 눌러 어디로 가는지 사진을 찍는다.
결과는 OUT_DIR 아래에 사진(png)과 results.json 으로 남는다.

--check 를 주면 expectations.json 의 기준으로 합격/불합격을 가르고, 불합격이 있으면 1로 끝난다.

맨 끝에는 시험용 여행을 넣고 여행 중 모드 · 내 여행 기록을 눌러 본다(앱을 껐다 켜도 이어지는지).
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sqlite3
import subprocess
import sys
import tempfile
import time
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

PKG = "com.kride.mobile"
ACTIVITY = f"{PKG}/.MainActivity"
LOADING = "불러오는 중"
LOAD_ERROR = "화면을 불러오지 못했습니다"
HERE = Path(__file__).resolve().parent

# 주소에 값이 있어야 열리는 상세 화면(앱만). (화면ID, 주소 값, 설명, 자료가 오면 보이는 글자)
DETAIL_SCREENS = [
    ("KPOP_ARTIST_DETAIL", "artistId=bts", "아티스트 상세", "다음 한국 공연"),
    ("ROUTE_PLANNER", "from=saved", "코스 만들기 · 저장한 장소(로그인 전)", "로그인하면 저장한 장소로"),
    ("ROUTE_PLANNER", "from=ai", "코스 만들기 · AI 코스 조건", "방문 날짜"),
]


def adb(*args: str, timeout: int = 30, check: bool = False) -> subprocess.CompletedProcess:
    try:
        return subprocess.run(["adb", *args], capture_output=True, timeout=timeout, check=check)
    except subprocess.TimeoutExpired:
        return subprocess.CompletedProcess(["adb", *args], 124, b"", b"timeout")


def sh(cmd: str, timeout: int = 30) -> str:
    return adb("shell", cmd, timeout=timeout).stdout.decode("utf-8", "replace")


def dump_xml() -> str:
    if adb("shell", "uiautomator dump /sdcard/tour.xml", timeout=25).returncode != 0:
        return ""
    return adb("exec-out", "cat /sdcard/tour.xml", timeout=15).stdout.decode("utf-8", "replace")


def parse(xml: str):
    try:
        return ET.fromstring(xml)
    except ET.ParseError:
        return None


def node_label(node) -> str:
    own = (node.get("text") or node.get("content-desc") or "").strip()
    if own:
        return own
    parts = []
    for child in node.iter():
        t = (child.get("text") or child.get("content-desc") or "").strip()
        if t:
            parts.append(t)
    return " ".join(parts)[:60]


def texts_of(xml: str) -> list[str]:
    root = parse(xml)
    if root is None:
        return []
    out = []
    for n in root.iter("node"):
        if n.get("package") not in (None, PKG):
            continue
        t = (n.get("text") or n.get("content-desc") or "").strip()
        if t:
            out.append(t)
    return out


def bounds_center(b: str):
    m = re.match(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", b or "")
    if not m:
        return None
    x1, y1, x2, y2 = map(int, m.groups())
    if x2 - x1 < 8 or y2 - y1 < 8:
        return None
    return (x1 + x2) // 2, (y1 + y2) // 2, (x1, y1, x2, y2)


def clickables(xml: str, screen_h: int) -> list[dict]:
    root = parse(xml)
    if root is None:
        return []
    found = []
    for n in root.iter("node"):
        if n.get("package") != PKG or n.get("clickable") != "true":
            continue
        c = bounds_center(n.get("bounds", ""))
        if not c:
            continue
        x, y, box = c
        if y < 120 or y > screen_h - 60:
            continue
        label = node_label(n)
        if not label:
            continue
        found.append({"label": label, "x": x, "y": y, "box": box})
    return found


def foreground_pkg() -> str:
    out = sh("dumpsys window | grep -E 'mCurrentFocus' | head -1")
    m = re.search(r"\s([\w.]+)/", out)
    return m.group(1) if m else ""


def app_alive() -> bool:
    return bool(sh(f"pidof {PKG}").strip())


def dismiss_anr(xml: str) -> bool:
    if "isn't responding" in xml or 'text="Wait"' in xml or "Close app" in xml:
        adb("shell", "input keyevent KEYCODE_BACK")
        return True
    return False


def wait_ready(timeout: int = 90) -> tuple[str, str, float]:
    """화면이 다 뜰 때까지 기다린다. (상태, xml, 걸린 초)"""
    start = time.time()
    xml = ""
    stable_hits = 0
    last_texts: list[str] = []
    while time.time() - start < timeout:
        time.sleep(2)
        xml = dump_xml()
        if not xml:
            continue
        if dismiss_anr(xml):
            continue
        if not app_alive():
            return "crashed", xml, time.time() - start
        if foreground_pkg() not in ("", PKG):
            return "left_app", xml, time.time() - start
        if LOAD_ERROR in xml:
            return "load_error", xml, time.time() - start
        if LOADING in xml:
            continue
        texts = texts_of(xml)
        if len(texts) >= 1:
            # 글자가 두 번 연속 같으면 다 그려졌다고 본다.
            stable_hits = stable_hits + 1 if texts == last_texts else 0
            last_texts = texts
            if stable_hits >= 1:
                return "ok", xml, time.time() - start
    if LOADING in xml:
        return "stuck_loading", xml, time.time() - start
    return ("empty" if not texts_of(xml) else "ok"), xml, time.time() - start


# 아래 탭 메뉴는 모든 화면에 붙어 있으니 빈 화면을 가를 때는 빼고 본다.
TAB_BAR_TEXTS = {"홈", "탐색", "코스 만들기", "K-POP", "마이", "⌂", "⌕", "◫", "♪", "◯"}


def is_blank(texts: list[str]) -> bool:
    """앱 제목(KRIDE)과 아래 탭 메뉴 말고는 아무 글자도 없으면 빈 화면으로 본다."""
    return all(t.strip() in ("KRIDE", "") or t.strip() in TAB_BAR_TEXTS for t in texts)


def invisible_texts(xml: str, png: Path, min_range: int = 28) -> list[str]:
    """글자 칸 안의 색이 거의 한 가지뿐이면(바탕과 같은 색) 안 보이는 글자로 본다."""
    try:
        from PIL import Image
    except ImportError:
        return []
    root = parse(xml)
    if root is None or not png.exists() or png.stat().st_size == 0:
        return []
    img = Image.open(png).convert("L")
    out = []
    for n in root.iter("node"):
        if n.get("package") != PKG or "TextView" not in (n.get("class") or ""):
            continue
        t = (n.get("text") or "").strip()
        c = bounds_center(n.get("bounds", ""))
        if not t or not c:
            continue
        x1, y1, x2, y2 = c[2]
        if y1 < 100 or y2 > img.height - 10 or x2 > img.width:
            continue
        lo, hi = img.crop((x1, y1, x2, y2)).getextrema()
        if hi - lo < min_range:
            out.append(t)
    return out


def save_crash(path: Path) -> None:
    log = adb("logcat", "-b", "crash", "-d", timeout=30).stdout.decode("utf-8", "replace")
    path.write_text(log, encoding="utf-8")
    tail = [l for l in log.splitlines() if "Exception" in l or "Error" in l][:6]
    for l in tail:
        print("       앱이 꺼진 이유:", l.strip()[:200])


def screencap(path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    data = adb("exec-out", "screencap -p", timeout=30).stdout
    path.write_bytes(data)


def screen_size() -> tuple[int, int]:
    out = sh("wm size")
    m = re.search(r"(\d+)x(\d+)", out)
    return (int(m.group(1)), int(m.group(2))) if m else (1080, 2340)


def cold_start(uri: str | None = None) -> None:
    adb("shell", f"am force-stop {PKG}")
    time.sleep(1)
    if uri:
        adb("shell", f"am start -W -a android.intent.action.VIEW -d '{uri}' {PKG}", timeout=60)
    else:
        adb("shell", f"am start -W -n {ACTIVITY}", timeout=60)


def swipe_up(w: int, h: int) -> None:
    adb("shell", f"input swipe {w // 2} {int(h * 0.78)} {w // 2} {int(h * 0.28)} 450")
    time.sleep(1.5)


def load_screens(path: Path) -> list[tuple[str, str]]:
    rows = []
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        sid, _, desc = line.partition(" ")
        rows.append((sid, desc.strip()))
    return rows


def server_ok(base: str) -> bool:
    """서버가 첫 화면 정보를 20초 안에 주는지 본다(앱 탓인지 서버 탓인지 가르려고)."""
    try:
        with urllib.request.urlopen(f"{base.rstrip('/')}/api/ui/MAIN_PAGE", timeout=20) as r:
            data = json.loads(r.read().decode("utf-8", "replace"))
        return r.status == 200 and len(data.get("data") or []) > 0
    except Exception as e:  # noqa: BLE001 - 어떤 실패든 "답 없음"으로 본다
        print(f"       서버 확인 실패: {type(e).__name__} {str(e)[:120]}")
        return False


def wait_server(base: str, total: int = 180) -> bool:
    if not base:
        return True
    end = time.time() + total
    while True:
        if server_ok(base):
            return True
        if time.time() > end:
            return False
        time.sleep(15)


def wait_for(found, timeout: int = 40, on_miss=None):
    """found(xml) 이 참인 값을 줄 때까지 화면을 다시 읽는다. 시간이 지나면 None."""
    end = time.time() + timeout
    while time.time() < end:
        hit = found(dump_xml())
        if hit:
            return hit
        if on_miss:
            on_miss()
        time.sleep(1.5)
    return None


def tour_saved_heart(out: Path, w: int, h: int) -> dict:
    """탐색에서 ♡ 하나를 눌러 저장되는지, 앱을 껐다 켜도 남는지, 다시 누르면 빠지는지 본다(로그인하지 않은 상태)."""
    bar = "저장한 1곳으로 코스 만들기"
    files: list[str] = []

    EXPLORE = "kride://TOUR_EXPLORE?category=HOLY"

    def shot(name: str) -> None:
        screencap(out / name)
        files.append(name)

    def button(ending: str):
        return lambda xml: next((c for c in clickables(xml, h) if c["label"].endswith(ending)), None)

    def tap(target: dict) -> None:
        adb("shell", f"input tap {target['x']} {target['y']}")

    def result(status: str, place: str = "") -> dict:
        print(f"[저장] {status} {place}")
        return {"status": status, "place": place, "files": files}

    def scroll() -> None:
        swipe_up(w, h)

    # 성지 목록(우리 DB)에서 ♡를 누른다. 기본 탭인 맛집은 TourAPI 를 실시간으로 불러서
    # 그날 사용량이 다 차거나 TourAPI 가 느리면 목록이 비어 이 시험이 장소 저장과 상관없이 떨어진다.
    cold_start(EXPLORE)
    wait_ready()
    heart = wait_for(button(" 저장"), timeout=60, on_miss=scroll)
    if not heart:
        shot("heart_0_missing.png")
        return result("no_heart")
    place = heart["label"][: -len(" 저장")]
    tap(heart)
    if not wait_for(lambda xml: bar in xml):
        shot("heart_1_not_saved.png")
        return result("not_saved", place)
    shot("heart_1_saved.png")
    time.sleep(2)

    cold_start(EXPLORE)
    if not wait_for(lambda xml: bar in xml, timeout=60):
        shot("heart_2_lost.png")
        return result("lost_after_restart", place)
    shot("heart_2_after_restart.png")
    detail = wait_for(button(f"{place} 상세 보기"), timeout=60, on_miss=scroll)
    if detail:
        tap(detail)
        wait_for(lambda xml: "카카오맵에서 보기" in xml, timeout=20)
        shot("heart_3_detail.png")
        adb("shell", "input keyevent KEYCODE_BACK")
        time.sleep(2)
    undo = wait_for(button(f"{place} 저장 취소"), timeout=40, on_miss=scroll)
    if not undo:
        return result("no_undo", place)
    tap(undo)
    if not wait_for(lambda xml: xml and bar not in xml, timeout=20):
        return result("not_removed", place)
    return result("ok", place)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=os.environ.get("OUT_DIR", "artifacts/screen-tour/app"))
    ap.add_argument("--screens", default=str(HERE / "screens.txt"))
    ap.add_argument("--apk", default="")
    ap.add_argument("--max-taps", type=int, default=14)
    ap.add_argument("--check", action="store_true", help="expectations.json 기준으로 합격/불합격을 가른다")
    ap.add_argument("--expectations", default=str(HERE / "expectations.json"))
    ap.add_argument("--api-base", default=os.environ.get("EXPO_PUBLIC_API_BASE", ""),
                    help="앱이 화면 정보를 받는 서버. 화면을 못 불러오면 서버가 살아 있는지 보고 한 번 더 연다")
    args = ap.parse_args()

    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    w, h = screen_size()

    adb("shell", "settings put global hide_error_dialogs 1")
    adb("shell", "settings put secure anr_show_background 0")
    if args.apk:
        r = adb("install", "-r", args.apk, timeout=240)
        print("앱 설치:", r.stdout.decode(errors="replace").strip()[-200:])

    results: dict = {"device": {"width": w, "height": h}, "screens": [], "taps": [], "server_down": False}

    # 0) 서버가 답하지 않으면 앱 화면도 못 뜬다. 앱 문제로 잘못 판정하지 않게 먼저 본다.
    if not wait_server(args.api_base):
        results["server_down"] = True
        (out / "results.json").write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"::error::서버({args.api_base})가 3분 동안 첫 화면 정보를 주지 않아 화면 테스트를 하지 못했습니다. 서버를 확인한 뒤 다시 실행해 주세요.")
        return 1 if args.check else 0

    # 1) 화면 하나씩 열기
    screens = [(sid, desc, "", "") for sid, desc in load_screens(Path(args.screens))]
    screens += [(sid, desc, query, word) for sid, query, desc, word in DETAIL_SCREENS]
    main_texts: list[str] = []
    opened: set[str] = set()
    for i, (sid, desc, query, word) in enumerate(screens, 1):
        # 같은 화면을 다른 주소 값으로 또 열면 이름을 나눠 적는다(예: ROUTE_PLANNER?from=saved).
        key = f"{sid}?{query}" if sid in opened else sid
        opened.add(sid)
        name = re.sub(r"\W+", "_", key)
        uri = None if sid == "MAIN_PAGE" else f"kride://{sid}" + (f"?{query}" if query else "")
        cold_start(uri)
        status, xml, secs = wait_ready()
        retried = False
        if status in ("load_error", "stuck_loading") and args.api_base:
            # 서버가 잠깐 느렸을 수 있다: 서버가 다시 답할 때까지 기다렸다가 한 번만 더 연다.
            print(f"       {sid}: {status} → 서버 확인 뒤 한 번 더 열기")
            if not wait_server(args.api_base, total=120):
                results["server_down"] = True
            cold_start(uri)
            status, xml, secs = wait_ready()
            retried = True
        # 상세 화면은 틀이 먼저 뜨고 자료가 나중에 온다: 자료 글자가 보일 때까지 잠깐 더 기다린다.
        deadline = time.time() + 30
        while word and status == "ok" and word not in xml and time.time() < deadline:
            time.sleep(2)
            xml = dump_xml() or xml
        texts = texts_of(xml)
        if sid == "MAIN_PAGE":
            main_texts = texts
        elif status == "ok" and texts and texts == main_texts:
            status = "same_as_main"
        if status == "ok" and is_blank(texts):
            status = "blank"
        top = out / f"{i:02d}_{name}.png"
        screencap(top)
        files = [top.name]
        hidden = invisible_texts(xml, top) if status == "ok" else []
        if status == "ok":
            swipe_up(w, h)
            more = out / f"{i:02d}_{name}_scrolled.png"
            screencap(more)
            files.append(more.name)
        (out / f"{i:02d}_{name}.xml").write_text(xml, encoding="utf-8")
        entry = {"index": i, "screen": key, "desc": desc, "status": status,
                 "seconds": round(secs, 1), "texts": texts[:60], "invisible": hidden, "files": files, "retried": retried}
        results["screens"].append(entry)
        print(f"[화면] {key:18s} {status:14s} {secs:5.1f}초 글자 {len(texts)}개 안보임 {len(hidden)}개 :: {' | '.join(texts[:8])}")
        if hidden:
            print(f"       안 보이는 글자: {' | '.join(hidden[:8])}")
        if status == "crashed":
            save_crash(out / f"{i:02d}_{name}_crash.txt")
        if status != "ok":
            # 멈춤·빈 화면 원인을 보려고 그때의 기기 기록을 남긴다.
            log = adb("logcat", "-d", "-t", "1500", timeout=30).stdout.decode("utf-8", "replace")
            (out / f"{i:02d}_{name}_logcat.txt").write_text(log, encoding="utf-8")

    # 2) 탐색에서 장소 저장(♡)
    results["heart"] = tour_saved_heart(out, w, h)

    # 3) 첫 화면 버튼 하나씩 누르기 (처음 보이는 곳 + 한 번 내린 곳)
    cold_start()
    status, xml, _ = wait_ready()
    if status != "ok" and args.api_base:
        wait_server(args.api_base, total=120)
        cold_start()
        status, xml, _ = wait_ready()
    targets: list[dict] = []
    seen: set[str] = set()
    for page in (0, 1):
        if page == 1:
            swipe_up(w, h)
            xml = dump_xml()
        for c in clickables(xml, h):
            if c["label"] in seen:
                continue
            seen.add(c["label"])
            c["page"] = page
            targets.append(c)
    targets = targets[: args.max_taps]
    print(f"첫 화면에서 누를 버튼 {len(targets)}개")
    for n, t in enumerate(targets, 1):
        cold_start()
        wait_ready()
        if t["page"] == 1:
            swipe_up(w, h)
        before = texts_of(dump_xml())
        adb("shell", f"input tap {t['x']} {t['y']}")
        time.sleep(3)
        status, xml, secs = wait_ready(timeout=60)
        after = texts_of(xml)
        moved = after != before
        if status == "ok" and not moved:
            status = "no_change"
        if status == "ok" and is_blank(after):
            status = "blank"
        shot = out / f"tap_{n:02d}.png"
        screencap(shot)
        if status == "crashed":
            save_crash(out / f"tap_{n:02d}_crash.txt")
        fg = foreground_pkg()
        entry = {"index": n, "label": t["label"], "page": t["page"], "status": status,
                 "foreground": fg, "seconds": round(secs, 1), "texts": after[:40], "files": [shot.name]}
        results["taps"].append(entry)
        print(f"[버튼] {t['label'][:24]:24s} → {status:12s} 앞 화면 {fg} :: {' | '.join(after[:6])}")

    (out / "results.json").write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding="utf-8")
    log = adb("logcat", "-d", "-t", "3000", timeout=30).stdout.decode("utf-8", "replace")
    (out / "logcat.txt").write_text(log, encoding="utf-8")

    # 끝) 여행 중 모드 · 내 여행 기록을 실제로 눌러 보기 (저장된 여행으로 시작). 저장 상자를 통째로 갈아 끼우니 맨 끝에 둔다.
    results["trip"] = trip_flow(out, w, h)

    (out / "results.json").write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding="utf-8")

    if not args.check:
        return 0
    return run_checks(results, Path(args.expectations))


def seed_trip() -> bool:
    """로그인하지 않은 사람의 여행 하나를 앱 저장 상자(AsyncStorage)에 넣는다. 관리자 권한이 있는 에뮬레이터에서만 된다.

    여행은 여행봇이 짠 코스로 시작하는데 여행봇은 로그인이 필요해서, 자동 시험에서는 저장된 여행에서 시작한다.
    """
    adb("root", timeout=30)
    adb("wait-for-device", timeout=60)
    if sh("id -u").strip() != "0":
        return False
    places = [("광장시장", 37.5701, 126.9996, "10:00"), ("북촌한옥마을", 37.5826, 126.9836, "13:00"), ("남산타워", 37.5512, 126.9882, "16:00")]
    stops = [{"id": f"e2e-{i}", "title": t, "addr": "서울특별시", "lat": lat, "lng": lng, "areaCode": "1",
              "plannedTime": at, "status": "PLANNED"} for i, (t, lat, lng, at) in enumerate(places)]
    trip = {"id": "trip-e2e-1", "title": "화면 시험 여행", "travelDate": time.strftime("%Y-%m-%d"), "createdAt": 1, "source": "route", "stops": stops}
    with tempfile.TemporaryDirectory() as tmp:
        file = Path(tmp) / "RKStorage"
        db = sqlite3.connect(file)
        db.execute("CREATE TABLE catalystLocalStorage (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
        db.execute("INSERT INTO catalystLocalStorage VALUES (?, ?)",
                   ("kride.trips.v1:guest", json.dumps({"trips": [trip], "activeId": trip["id"], "deletes": []}, ensure_ascii=False)))
        db.execute("PRAGMA user_version = 1")
        db.commit()
        db.close()
        adb("shell", f"am force-stop {PKG}")
        adb("push", str(file), "/data/local/tmp/RKStorage")
    home = f"/data/data/{PKG}"
    sh(f"mkdir -p {home}/databases && rm -f {home}/databases/RKStorage* && cp /data/local/tmp/RKStorage {home}/databases/RKStorage"
       f" && chown -R $(stat -c %u:%g {home}) {home}/databases && chmod 771 {home}/databases && chmod 660 {home}/databases/RKStorage"
       f" && restorecon -R {home}/databases; rm -f /data/local/tmp/RKStorage")
    return "RKStorage" in sh(f"ls {home}/databases")


def trip_flow(out: Path, w: int, h: int) -> dict:
    """여행 중 모드를 실제로 눌러 본다: 도착 → 앱 끄고 켜기 → 이어지는지 → 다른 곳으로 바꾸기 → 기록과 메모."""
    result: dict = {"steps": [], "failures": [], "files": [], "invisible": []}
    if not seed_trip():
        result["skipped"] = "관리자 권한이 없는 기기라 시험용 여행을 넣지 못함"
        print("[여행] 건너뜀:", result["skipped"])
        return result

    def look(name: str, *words: str, timeout: int = 45) -> str:
        """글자가 모두 보일 때까지 기다렸다가 사진을 남긴다."""
        end = time.time() + timeout
        xml = ""
        while time.time() < end:
            xml = dump_xml() or xml
            if words and all(word in xml for word in words):
                break
            time.sleep(1.5)
        shot = out / f"trip_{len(result['files']) + 1:02d}_{name}.png"
        screencap(shot)
        result["files"].append(shot.name)
        missing = [word for word in words if word not in xml]
        result["steps"].append({"name": name, "ok": not missing, "texts": texts_of(xml)[:40]})
        result["failures"] += [f"여행 {name}: '{word}' 글자가 안 보임" for word in missing]
        result["invisible"] += invisible_texts(xml, shot)
        print(f"[여행] {name:14s} {'ok' if not missing else '없는 글자: ' + ', '.join(missing)}")
        return xml

    def press(label: str) -> bool:
        """글자가 붙은 버튼을 누른다. 안 보이면 두 번까지 내려 본다."""
        for _ in range(3):
            root = parse(dump_xml())
            # 글 칸은 안내 글("메모 남기기")과 이름("광장시장 메모")을 따로 갖고 있어 둘 다 본다.
            hits = [bounds_center(n.get("bounds", "")) for n in (root.iter("node") if root is not None else [])
                    if n.get("package") == PKG and n.get("clickable") == "true"
                    and any(label in (c.get("text") or "") + "\n" + (c.get("content-desc") or "") for c in n.iter("node"))]
            hit = next((c for c in reversed(hits) if c), None)
            if hit:
                adb("shell", f"input tap {hit[0]} {hit[1]}")
                time.sleep(2)
                return True
            swipe_up(w, h)
        result["failures"].append(f"여행: '{label}' 버튼을 못 찾음")
        return False

    cold_start("kride://TRIP_LIVE")
    look("시작", "다음: 광장시장", "3곳 중 0곳 방문", "도착했어요")
    press("도착했어요")
    look("도착", "다음: 북촌한옥마을", "3곳 중 1곳 방문")
    cold_start("kride://TRIP_LIVE")
    look("껐다 켠 뒤", "다음: 북촌한옥마을", "3곳 중 1곳 방문")
    if press("대신 갈 곳 보기"):
        swipe_up(w, h)
        look("대신 갈 곳", "근처 대체 장소")
    cold_start("kride://TRIP_LOG")
    look("기록", "화면 시험 여행", "3곳 중 1곳 방문", "다녀옴", "진행 중")
    if press("광장시장 메모"):
        adb("shell", "input text good")
        time.sleep(2)
        cold_start("kride://TRIP_LOG")
        look("메모", "good")
    if press("기록 지우기"):
        look("지우기 전 물음", "이 여행 기록을 지울까요?")
    return result


def run_checks(results: dict, exp_path: Path) -> int:
    exp = json.loads(exp_path.read_text(encoding="utf-8"))
    if results.get("server_down"):
        print("::warning::테스트 도중 서버가 2분 넘게 답하지 않은 적이 있습니다. 아래 불합격은 앱이 아니라 서버 탓일 수 있습니다.")
    failures = []
    known = exp.get("known_issues", {})
    warnings = []
    by_sid = {s["screen"]: s for s in results["screens"]}
    for sid, rule in exp.get("screens", {}).items():
        s = by_sid.get(sid)
        if not s:
            failures.append(f"{sid}: 화면 목록에 없음")
            continue
        allowed = rule.get("status", ["ok"])
        if s["status"] not in allowed:
            msg = f"{sid}: 상태 {s['status']} (기대 {allowed})"
            (warnings if sid in known else failures).append(msg + (f" · 알려진 문제: {known[sid]}" if sid in known else ""))
        hidden = s.get("invisible", [])
        if len(hidden) > rule.get("max_invisible", 0):
            msg = f"{sid}: 바탕과 같은 색이라 안 보이는 글자 {len(hidden)}개 ({' | '.join(hidden[:4])})"
            (warnings if sid in known else failures).append(msg)
        joined = " ".join(s["texts"])
        for word in rule.get("contains", []):
            if word not in joined:
                failures.append(f"{sid}: '{word}' 글자가 안 보임")
        for word in rule.get("not_contains", []):
            if word in joined:
                failures.append(f"{sid}: '{word}' 글자가 보이면 안 됨")
        if s["seconds"] > rule.get("max_seconds", 90):
            failures.append(f"{sid}: {s['seconds']}초 걸림 (기준 {rule.get('max_seconds')}초)")
    heart = results.get("heart", {})
    if heart.get("status") != "ok":
        failures.append(f"탐색 장소 저장(♡): {heart.get('status')} {heart.get('place', '')}")
    taps_rule = exp.get("taps", {})
    min_taps = taps_rule.get("min_buttons", 0)
    if len(results["taps"]) < min_taps:
        failures.append(f"첫 화면 버튼이 {len(results['taps'])}개만 보임 (기준 {min_taps}개 이상)")
    for t in results["taps"]:
        if t["status"] in taps_rule.get("forbidden_status", ["crashed", "load_error", "stuck_loading", "blank"]):
            key = next((k for k in known if k in t["label"]), None)
            msg = f"버튼 '{t['label']}': {t['status']}"
            (warnings if key else failures).append(msg + (f" · 알려진 문제: {known[key]}" if key else ""))
    trip = results.get("trip", {})
    failures += trip.get("failures", [])
    if trip.get("invisible"):
        failures.append(f"여행 화면: 안 보이는 글자 {' | '.join(trip['invisible'][:4])}")
    print()
    if warnings:
        print(f"알려진 문제 {len(warnings)}건(불합격으로 치지 않음, 고치면 expectations.json 의 known_issues 에서 지운다):")
        for w in warnings:
            print(" -", w)
            print(f"::warning::{w}")
    if failures:
        print(f"자동 화면 테스트 불합격 {len(failures)}건:")
        for f in failures:
            print(" -", f)
            print(f"::error::{f}")
        return 1
    print("자동 화면 테스트 합격")
    return 0


if __name__ == "__main__":
    sys.exit(main())
