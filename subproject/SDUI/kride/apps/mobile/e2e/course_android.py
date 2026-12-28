#!/usr/bin/env python3
"""코스 만들기 화면을 로그인한 채로 에뮬레이터에서 써 보는 테스트.

저장한 장소 코스와 AI 코스는 로그인해야 나오고, AI 코스는 시험 계정과 사용료가 든다. 그래서 진짜 서버 대신
이 컴퓨터에 작은 가짜 서버를 띄우고, 그 주소(http://10.0.2.2:8787)로 만든 시험용 앱으로 끝까지 눌러 본다.
진짜 계정과 진짜 AI 답은 확인하지 않는다.
"""
from __future__ import annotations

import argparse
import base64
import json
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from screen_tour_android import adb, bounds_center, cold_start, dump_xml, parse, screen_size, screencap, texts_of, wait_ready

PORT = 8787  # chat_android.py 와 같은 시험용 앱을 쓴다
SAVED = [
    {"id": "A", "title": "남산서울타워", "addr": "서울특별시 용산구", "lat": 37.5512, "lng": 126.9882, "areaCode": "1"},
    {"id": "B", "title": "광장시장", "addr": "서울특별시 종로구", "lat": 37.5701, "lng": 126.9996, "areaCode": "1"},
    {"id": "C", "title": "명동교자", "addr": "서울특별시 중구", "lat": 37.5625, "lng": 126.9856, "areaCode": "1"},
]


def every_day(hours: list) -> dict:
    return {str(day): hours for day in range(7)}


HOURS = {
    "A": {"status": "verified", "weekly": every_day([[600, 1320]])},
    "B": {"status": "unverified", "weekly": every_day([[540, 1380]])},
    "C": {"status": "unverified", "weekly": every_day([])},
}


def ai_place(key: str, name: str, lat: float, lon: float, time_text: str) -> dict:
    return {"poiId": key, "name": name, "address": "서울특별시 종로구", "lat": lat, "lon": lon, "visitTime": time_text,
            "selectionReason": "선택한 테마(성지순례)에 맞는 곳", "aiReason": "걸어서 이어지기 좋은 곳이에요."}


COURSE = {
    "status": "ok", "aiSummary": "고궁과 시장을 걸어서 잇는 하루예요.", "scopeNotice": "방문 전에 영업 여부를 확인하세요.",
    "itinerary": [{"day": 1,
                   "morning": {"places": [ai_place("m", "경복궁", 37.5796, 126.9770, "09:00–12:00")]},
                   "afternoon": {"places": [ai_place("a", "북촌한옥마을", 37.5826, 126.9836, "13:00–17:00")]},
                   "evening": {"places": [ai_place("e", "통인시장", 37.5807, 126.9700, "18:00–21:00")]}}],
}
requests: list[dict] = []
kept_trip: dict = {}


def sent_to(part: str) -> list[dict]:
    return [r for r in requests if part in r["path"]]


class FakeServer(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *args) -> None:
        pass

    def answer(self) -> None:
        raw = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        body = json.loads(raw) if raw else None
        requests.append({"method": self.command, "path": self.path, "body": body,
                         "auth": self.headers.get("Authorization", ""),
                         "account": self.headers.get("X-Kride-Travel-Account", ""),
                         "trip_key": self.headers.get("X-Kride-Travel-Trip-Key", "")})
        reply: dict = {"data": []}
        if "/me/sync-status" in self.path:
            reply = {"data": {"protocol": 2}}
        elif "/me/saved-places" in self.path:
            reply = {"data": SAVED}
        elif self.path == "/api/kride/visit-hours":
            reply = {"hours": HOURS}
        elif "/me/trips" in self.path:
            # 진짜 서버처럼 받은 여행을 갖고 있다가 다시 읽어 준다. 안 그러면 앱은 다른 곳에서 지운 여행으로 안다.
            if self.command != "GET":
                kept_trip.update(body, id=1)
            reply = {"data": dict(kept_trip) if self.command != "GET" else [dict(kept_trip)] if kept_trip else []}
        elif self.path == "/api/kride/recommend/itinerary":
            agreed = body["acknowledgeUnverifiedConditions"]
            reply = COURSE if agreed else {"status": "empty_candidates", "reasonCode": "no_verified_candidates", "itinerary": []}
        data = json.dumps(reply).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    do_GET = do_POST = do_PUT = answer


class Failed(Exception):
    pass


def check(ok: bool, what: str) -> None:
    if not ok:
        raise Failed(what)
    print("  확인:", what)


def wait_text(word: str, timeout: int = 60) -> str:
    end = time.time() + timeout
    xml = ""
    while time.time() < end:
        xml = dump_xml()
        if any(word in t for t in texts_of(xml)):
            return xml
        time.sleep(0.5)
    raise Failed(f"'{word}' 글자가 {timeout}초 안에 안 보임. 보이는 글자: {' | '.join(texts_of(xml)[:20])}")


def find(xml: str, label: str) -> tuple[int, int] | None:
    root = parse(xml)
    for node in root.iter("node") if root is not None else []:
        if label in ((node.get("text") or "").strip(), (node.get("content-desc") or "").strip()):
            center = bounds_center(node.get("bounds", ""))
            if center:
                return center[0], center[1]
    return None


def scroll_to(label: str) -> tuple[int, int]:
    """그 글자가 나올 때까지 조금씩 내린다."""
    w, h = screen_size()
    for _ in range(14):
        at = find(dump_xml(), label)
        if at:
            return at
        adb("shell", f"input swipe {w // 2} {int(h * 0.7)} {w // 2} {int(h * 0.4)} 500")
        time.sleep(1)
    raise Failed(f"'{label}' 을 끝까지 내려도 못 찾음")


def tap(at: tuple[int, int]) -> None:
    adb("shell", f"input tap {at[0]} {at[1]}")


def opened_kakao_map() -> bool:
    adb("logcat", "-c")
    time.sleep(1)
    tap(scroll_to("여기로 길찾기"))
    time.sleep(5)
    log = adb("logcat", "-d", timeout=30).stdout.decode("utf-8", "replace")
    return any("android.intent.action.VIEW" in line and "map.kakao.com" in line for line in log.splitlines())


def run(out: Path) -> None:
    claims = base64.urlsafe_b64encode(json.dumps({"userSqno": 7, "email": "test@example.com"}).encode()).decode().rstrip("=")
    cold_start(f"kride://kakao-callback?accessToken=h.{claims}.s")
    wait_ready()

    print("[1] 저장한 장소: 탐색의 버튼으로 들어가 계정의 장소를 순서대로 잇고, 여행을 시작해 계정에 저장한다")
    cold_start("kride://TOUR_EXPLORE?category=HOLY")
    wait_text("저장한 3곳으로 코스 만들기", 90)
    screencap(out / "course_00_explore.png")
    tap(scroll_to("저장한 3곳으로 코스 만들기"))
    xml = wait_text("1곳이 이날 쉬거나", 90)
    check("저장한 3곳 코스" in xml, "계정의 세 곳을 읽었다")
    asked = sent_to("/me/saved-places")[-1]
    check(asked["auth"].startswith("Bearer h.") and asked["account"] == "7", "로그인과 회원 번호를 함께 보냈다")
    screencap(out / "course_01_saved.png")
    scroll_to("3. 명동교자")
    screencap(out / "course_02_saved_list.png")
    tap(scroll_to("여행 시작하기"))
    wait_text("2곳 중 0곳 방문")
    screencap(out / "course_03_trip_live.png")
    time.sleep(3)
    trip = next((r for r in sent_to("/me/trips") if r["method"] == "POST"), None)
    check(trip is not None, "시작한 여행을 계정에 보냈다")
    times = [(s["id"], s["plannedTime"]) for s in trip["body"]["stops"]]
    print("  보낸 여행:", times, trip["trip_key"])
    check([key for key, _ in times] == ["B", "A"], "일찍 여는 곳부터 가까운 순서로, 쉬는 곳은 빼고 보냈다")
    check(times[0][1] == "10:00" and trip["trip_key"].startswith("trip-"), "출발 시각 10:00과 여행 열쇠를 보냈다")
    check(trip["auth"].startswith("Bearer h.") and trip["account"] == "7", "여행도 로그인과 회원 번호를 함께 보냈다")
    tap(scroll_to("도착했어요 ✓"))
    wait_text("2곳 중 1곳 방문")
    time.sleep(3)
    check([s["status"] for s in kept_trip.get("stops", [])] == ["VISITED", "PLANNED"], "도착한 곳이 계정에도 다녀온 곳으로 저장됐다")
    scroll_to("여행 기록은 내 계정에 저장돼요.")
    screencap(out / "course_03_trip_kept.png")

    print("[2] 길찾기: 카카오맵 주소를 연다")
    cold_start("kride://ROUTE_PLANNER?from=saved")
    wait_text("1곳이 이날 쉬거나", 90)
    check(opened_kakao_map(), "카카오맵 주소가 열렸다")
    screencap(out / "course_04_kakao.png")

    print("[3] AI 코스: 확인된 장소가 없으면 묻고, 동의하면 코스를 보여 준다")
    cold_start("kride://ROUTE_PLANNER?from=ai")
    wait_text("방문 날짜", 90)
    screencap(out / "course_05_ai_form.png")
    tap(scroll_to("AI 코스 만들기 시작"))
    agree = scroll_to("확인 필요 장소로 코스 받기")
    screencap(out / "course_06_ai_consent.png")
    tap(agree)
    wait_text("AI가 이렇게 골랐어요")
    screencap(out / "course_07_ai_result.png")
    scroll_to("통인시장")
    screencap(out / "course_08_ai_list.png")
    bodies = [r["body"] for r in sent_to("/recommend/itinerary")]
    check([b["acknowledgeUnverifiedConditions"] for b in bodies] == [False, True], "동의를 누른 뒤에만 동의했다고 보냈다")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--apk", required=True)
    ap.add_argument("--out", required=True)
    args = ap.parse_args()
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    server = ThreadingHTTPServer(("0.0.0.0", PORT), FakeServer)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    adb("shell", "settings put global hide_error_dialogs 1")
    print(adb("install", "-r", args.apk, timeout=240).stdout.decode(errors="replace").strip()[-200:])
    try:
        run(out)
    except Failed as error:
        screencap(out / "course_failed.png")
        (out / "course_failed.xml").write_text(dump_xml(), encoding="utf-8")
        (out / "logcat.txt").write_text(adb("logcat", "-d", "-t", "3000").stdout.decode("utf-8", "replace"), encoding="utf-8")
        print(json.dumps(requests[-12:], ensure_ascii=False, indent=1))
        print(f"::error::코스 만들기 테스트 불합격: {error}")
        return 1
    print("코스 만들기 테스트 합격")
    return 0


if __name__ == "__main__":
    sys.exit(main())
