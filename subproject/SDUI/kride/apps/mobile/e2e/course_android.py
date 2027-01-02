#!/usr/bin/env python3
"""코스 만들기 · 여행 저장 안내 · 혜택함 · 여행봇 · 성지 도감과 도착 알림을 로그인한 채로 에뮬레이터에서 써 보는 테스트.

저장한 장소 코스와 AI 코스는 로그인해야 나오고, AI 코스는 시험 계정과 사용료가 든다. 그래서 진짜 서버 대신
이 컴퓨터에 작은 가짜 서버를 띄우고, 그 주소(http://10.0.2.2:8787)로 만든 시험용 앱으로 끝까지 눌러 본다.
진짜 계정과 진짜 AI 답은 확인하지 않는다.
"""
from __future__ import annotations

import argparse
import base64
import json
import re
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import concerts_fake
from screen_tour_android import PKG, adb, bounds_center, cold_start, dump_xml, parse, screen_size, screencap, texts_of, wait_ready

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
            "selectionReason": "선택한 테마(성지순례)에 맞는 곳", "aiReason": f"{name}에서 다음 장소까지 걸어가기 좋아요."}


COURSE = {
    "status": "ok", "aiSummary": "고궁과 시장을 걸어서 잇는 하루예요.", "scopeNotice": "방문 전에 영업 여부를 확인하세요.",
    "itinerary": [{"day": 1,
                   "morning": {"places": [ai_place("m", "경복궁", 37.5796, 126.9770, "09:00–12:00")]},
                   "afternoon": {"places": [ai_place("a", "북촌한옥마을", 37.5826, 126.9836, "13:00–17:00")]},
                   "evening": {"places": [ai_place("e", "통인시장", 37.5807, 126.9700, "18:00–21:00")]}}],
}
# 진짜 서버는 여행봇 답에 지도에 찍을 곳도 함께 보낸다.
MARKERS = [{"name": "경복궁", "lat": 37.5796, "lng": 126.9770}, {"name": "북촌한옥마을", "lat": 37.5826, "lng": 126.9836},
           {"name": "통인시장", "lat": 37.5807, "lng": 126.9700}]
# 지하철 정보 열쇠가 없는 서버는 예시로 만든 역과 차를 보낸다. 여행봇 코스에는 나오면 안 된다.
FAKE_STATION = {"subway": [{"station": "가상역 가", "lines": ["가상선"], "dist": 330, "walk": 5}], "bus": [], "mode": {"subway": "mock", "bus": "mock"}}
FAKE_TRAINS = {"mode": "mock", "rows": [{"kind": "T", "name": "가상종점행", "line": "가상선", "toward": "가상역 나 방면", "eta": "6분", "etaSec": 360,
                                         "pos": 25, "status": "3역 전", "extra": "", "msg": "슬슬 준비해요", "gone": False}]}
COUPON = {"id": 1, "kind": "COUPON", "title": "남산 카페 음료 할인", "partnerName": "시험 제휴 매장", "benefit": "음료 10% 할인",
          "howToUse": "계산할 때 이 화면을 보여 주세요.", "startsAt": "2020-01-01", "endsAt": "2099-12-31", "totalQty": 50, "remainingQty": 42}
# 예전 버전의 AI 서버는 동의가 필요하다는 말을 코드 없이 문장으로만 보낸다.
OLD_CONSENT = "영업시간·휴무일 재확인이 필요한 장소를 사용하려면 동의가 필요해요."
coupon_claims: list[dict] = []
souvenirs: dict[str, dict] = {}  # 계정에 모인 블록 (장소 번호 → 블록)
requests: list[dict] = []
kept_trip: dict = {}
shows_on = False  # 공연 화면을 시험할 때만 한국 공연이 있는 서버가 된다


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
        status = 200
        reply: dict = {"data": []}
        if shows_on and (found := concerts_fake.reply(self.path)):
            reply = found
        elif "/me/sync-status" in self.path:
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
        elif self.path.endswith("/me/block-souvenirs/import"):
            for block in body["souvenirs"]:
                souvenirs.setdefault(block["placeKey"], block)
            reply = {"data": list(souvenirs.values())}
        elif self.path.endswith("/travel/promotions"):
            reply = {"data": [COUPON]}
        elif self.path.endswith("/promotions/1/claim"):
            coupon_claims.append({"claimId": 1, "promotionId": 1, "status": "ISSUED"})
            reply = {"data": coupon_claims[0]}
        elif self.path.endswith("/promotion-claims/1/use"):
            coupon_claims[0]["status"] = "USED"
            reply = {"data": coupon_claims[0]}
        elif self.path.endswith("/me/promotion-claims"):
            reply = {"data": coupon_claims}
        elif self.path.startswith("/api/transit/nearby"):
            reply = FAKE_STATION
        elif self.path.startswith("/api/transit/arrivals"):
            reply = FAKE_TRAINS
        elif self.path == "/api/kride/chat":
            if body["acknowledgeUnverifiedConditions"]:
                reply = {"intent": "itinerary", "reply": "이 코스를 추천해요.", "itinerary": {**COURSE, "mapData": {"markers": MARKERS}}}
            else:
                status, reply = 422, {"detail": OLD_CONSENT}
        elif self.path == "/api/kride/recommend/itinerary":
            agreed = body["acknowledgeUnverifiedConditions"]
            reply = COURSE if agreed else {"status": "empty_candidates", "reasonCode": "no_verified_candidates", "itinerary": []}
        data = json.dumps(reply).encode()
        self.send_response(status)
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
    # 느린 가상 휴대폰은 여는 데 4초가 넘게 걸리기도 한다(2026-12-31: 카카오맵이 열렸는데도 5초 뒤 한 번만 읽어 놓쳤다).
    end = time.time() + 30
    while time.time() < end:
        time.sleep(2)
        log = adb("logcat", "-d", timeout=30).stdout.decode("utf-8", "replace")
        if any("android.intent.action.VIEW" in line and "map.kakao.com" in line for line in log.splitlines()):
            return True
    return False


class FakeGps:
    """가상 휴대폰의 위치를 정하고, 진짜 GPS 처럼 계속 새 값을 보낸다."""

    def __init__(self) -> None:
        self.at: tuple[float, float] | None = None
        threading.Thread(target=self.keep_sending, daemon=True).start()

    def keep_sending(self) -> None:
        step = 0
        while True:
            if self.at:
                step += 1
                lat, lng = self.at
                adb("emu", "geo", "fix", str(lng + (step % 2) * 0.00001), str(lat))
            time.sleep(2)


def notification_shown(word: str) -> bool:
    return word in adb("shell", "dumpsys notification --noredact", timeout=30).stdout.decode("utf-8", "replace")


def wait_notification(word: str, timeout: int) -> bool:
    end = time.time() + timeout
    while time.time() < end:
        if notification_shown(word):
            return True
        time.sleep(3)
    return False


def run_block_book(out: Path) -> None:
    """허락 창은 휴대폰이 그리는 것이라 미리 허락해 두고, 위치와 알림이 이어지는 것만 본다."""
    for name in ("ACCESS_COARSE_LOCATION", "ACCESS_FINE_LOCATION", "ACCESS_BACKGROUND_LOCATION", "POST_NOTIFICATIONS"):
        adb("shell", f"pm grant {PKG} android.permission.{name}")
    adb("shell", "cmd location set-location-enabled true")
    gps = FakeGps()
    arrived = "근처에 성지가 있어요"

    print("[6] 성지 도감: 성지 밖에서는 가장 가까운 곳만 알려 준다")
    gps.at = (37.5663, 126.9779)  # 서울시청 앞
    cold_start("kride://BLOCK_BOOK")
    wait_text("내 위치 확인", 90)
    time.sleep(3)
    screencap(out / "book_01_open.png")
    tap(scroll_to("내 위치 확인"))
    wait_text("가장 가까운 성지는", 90)
    screencap(out / "book_02_far.png")

    print("[7] 도착 알림: 켜 두고 앱을 나간 뒤 조계사로 가면 알림이 온다")
    tap(scroll_to("도착 알림 켜기"))
    wait_text("이어서 켜기")
    screencap(out / "book_03_alert_ask.png")
    tap(scroll_to("이어서 켜기"))
    wait_text("도착 알림 끄기")
    screencap(out / "book_04_alert_on.png")
    check(not notification_shown(arrived), "성지 밖에서는 알림이 없다")
    adb("shell", "input keyevent KEYCODE_HOME")
    time.sleep(5)
    # 휴대폰이 메모리를 아끼려고 뒤에 있는 앱을 치운 것과 같게 만든다(강제 종료와는 다르다).
    adb("shell", f"am kill {PKG}")
    time.sleep(2)
    print("  앱 실행 여부:", adb("shell", f"pidof {PKG}").stdout.decode().strip() or "꺼져 있음")
    adb("logcat", "-c")
    gps.at = (37.57446, 126.982655)  # 조계사
    how = "앱을 나간 채로" if wait_notification(arrived, 90) else ""
    if not how:
        # 가상 휴대폰은 뒤에서 와이파이 · 기지국으로 위치를 짐작하지 못한다. 진짜 휴대폰에서는 이것으로 도착을 안다.
        # 그래서 지도 앱이 위치를 읽게 해서 휴대폰이 새 위치를 알게 한다. KRIDE 는 계속 꺼져 있다.
        maps = "com.google.android.apps.maps"
        for name in ("ACCESS_COARSE_LOCATION", "ACCESS_FINE_LOCATION"):
            adb("shell", f"pm grant {maps} android.permission.{name}")
        adb("shell", f"am start -a android.intent.action.VIEW -d 'geo:37.57446,126.982655?z=17' {maps}")
        how = "앱을 나간 채로, 다른 앱이 위치를 읽은 뒤" if wait_notification(arrived, 180) else ""
        screencap(out / "book_05_other_app.png")
    print("  앱 실행 여부:", adb("shell", f"pidof {PKG}").stdout.decode().strip() or "꺼져 있음")
    if not how:
        print("::warning::앱을 나간 채로는 도착 알림이 오지 않았다")
        log = adb("logcat", "-d", timeout=30).stdout.decode("utf-8", "replace").splitlines()
        print(*[line for line in log if re.search(r"geofenc|TaskService|TaskManager|expo", line, re.I)][-25:], sep="\n    ")
        # 앱에서 위치를 한 번 읽으면 오는지 본다.
        cold_start("kride://BLOCK_BOOK")
        tap(scroll_to("내 위치 확인"))
        check(wait_notification(arrived, 180), "앱에서 위치를 읽은 뒤 도착 알림이 왔다")
        how = "앱을 연 뒤"
    print(f"  도착 알림이 온 때: {how}")
    check(notification_shown("조계사에서 블록을 받을 수 있어요"), "알림에 장소 이름이 있다")

    print("[8] 알림을 누르면 도감이 열리고 위치 확인까지 되며, 블록을 받는다")
    adb("shell", "cmd statusbar expand-notifications")
    time.sleep(3)
    screencap(out / "book_05_notification.png")
    at = find(dump_xml(), arrived)
    check(at is not None, "알림 창에 알림이 보인다")
    tap(at)
    wait_text("조계사에 도착했어요. 블록을 받아 보세요.", 90)
    screencap(out / "book_06_arrived.png")
    receive = scroll_to("조계사, 여기 있어요 · 블록 받기")
    screencap(out / "book_07_ready.png")
    tap(receive)
    wait_text("위치 확인됨 (성지 150m 안)")
    time.sleep(3)
    screencap(out / "book_08_got.png")
    check([b["verifiedBy"] for b in souvenirs.values()] == ["LOCATION"], "받은 블록을 위치 확인으로 계정에 보냈다")
    sent = sent_to("/me/block-souvenirs/import")[-1]
    check(sent["auth"].startswith("Bearer h.") and sent["account"] == "7", "로그인과 회원 번호를 함께 보냈다")
    check(not any('"lat"' in json.dumps(r["body"] or {}) for r in sent_to("/me/block-souvenirs")), "위치 값은 서버로 보내지 않았다")
    tap(scroll_to("닫기"))
    wait_text("9곳 중 1곳")
    screencap(out / "book_09_book.png")


def pick_language(button: str, language: str, then: str) -> None:
    """공연 화면의 언어 단추를 누르고 목록에서 고른다. then 은 바뀐 화면에 보일 글자."""
    tap(scroll_to(button))
    wait_text(language, 30)
    tap(scroll_to(language))
    wait_text(then, 30)
    time.sleep(2)


def check_ticket(price: str, button: str) -> None:
    texts = texts_of(dump_xml())
    check(price in " ".join(texts) and button in texts, f"값({price})과 예매 단추({button})가 고른 언어로 나온다")


def run_concerts(out: Path) -> None:
    """홈 → 공연 목록 → 아티스트 → 공연 상세 → 거꾸로 짠 하루. 공연은 서버에 넣을 자료(V140)와 같다."""
    global shows_on
    shows_on = True
    print("[공연] 홈 맨 위에 내 아티스트의 다음 공연이 나오고, 목록과 아티스트 화면으로 이어진다")
    cold_start("kride://MAIN_PAGE")
    wait_text("공연 자세히 보기", 90)
    time.sleep(3)
    screencap(out / "show_01_home.png")
    texts = texts_of(dump_xml())
    check("내 아티스트" in texts and "TAEYEON CONCERT - F.L.Y. in Seoul" in " ".join(texts), "저장한 아티스트의 공연이 먼저다")
    cold_start("kride://KPOP_EVENTS")
    wait_text("이번 주", 90) if concerts_fake.today().weekday() < 5 else wait_text("한국 공연", 90)
    time.sleep(2)
    screencap(out / "show_02_list.png")
    check(any("✓ 공식 공지" in t for t in texts_of(dump_xml())), "줄마다 확인한 곳이 보인다")
    cold_start(f"kride://KPOP_ARTIST_DETAIL?artistId={concerts_fake.TAEYEON['artistId']}")
    wait_text("확인된 장소", 90)
    time.sleep(2)
    screencap(out / "show_03_artist.png")
    event = concerts_fake.TAEYEON["id"]
    cold_start(f"kride://KPOP_EVENT_DETAIL?eventId={event}")
    wait_text("이 공연으로 코스 만들기", 90)  # 화면 아래에 붙어 있는 단추
    time.sleep(3)
    screencap(out / "show_04_detail.png")
    # 회차가 많은 공연은 확인한 곳과 가까운 장소가 첫 화면 아래에 있다.
    scroll_to("출처")
    check("에서 확인" in " ".join(texts_of(dump_xml())), "확인한 곳이 보인다")
    scroll_to("석촌호수")
    screencap(out / "show_04_detail_places.png")
    tap(scroll_to("이 공연으로 코스 만들기"))
    wait_text("거꾸로 짠 하루", 60)
    time.sleep(2)
    screencap(out / "show_05_course.png")
    scroll_to("확인된 장소")
    check(True, "코스에 확인된 장소가 들어 있다")
    scroll_to("KSPO DOME 도착")
    scroll_to("막차 정보 없음")
    screencap(out / "show_06_course_end.png")
    print("[공연] 언어 단추로 네 언어를 오가고, 고른 언어는 앱을 다시 켜도 남는다")
    cold_start("kride://KPOP_EVENTS")
    pick_language("언어 바꾸기: 한국어", "English", "K-pop concerts in Korea")
    screencap(out / "show_07_list_en.png")
    pick_language("Change language: English", "日本語", "韓国のK-POPコンサート")
    screencap(out / "show_07_list_ja.png")
    pick_language("言語を変更: 日本語", "繁體中文", "韓國K-POP演唱會")
    screencap(out / "show_07_list_zh.png")
    cold_start(f"kride://KPOP_EVENT_DETAIL?eventId={event}")
    wait_text("還有", 90)
    time.sleep(2)
    screencap(out / "show_08_detail_zh.png")
    check_ticket("韓元", "前往購票")
    pick_language("切換語言: 繁體中文", "日本語", "あと")
    screencap(out / "show_08_detail_ja.png")
    check_ticket("ウォン", "チケットを見る")
    pick_language("言語を変更: 日本語", "English", "days to go")
    screencap(out / "show_08_detail_en.png")
    check_ticket("KRW", "Open ticket page")
    pick_language("Change language: English", "한국어", "이 공연으로 코스 만들기")
    shows_on = False


def run(out: Path) -> None:
    claims = base64.urlsafe_b64encode(json.dumps({"userSqno": 7, "email": "test@example.com"}).encode()).decode().rstrip("=")
    cold_start(f"kride://kakao-callback?accessToken=h.{claims}.s")
    wait_ready()

    run_concerts(out)

    print("[0] 저장한 여행이 없으면 여행 화면이 닫혀 있고, 안내 창이 코스 만들기로 이끈다")
    cold_start("kride://MAIN_PAGE")
    wait_text("좋아하는 K-컬처를 따라", 90)
    scroll_to("내 여행 목록, 저장한 여행이 없어요")  # 여행 중 모드의 바로 아래 줄이라, 이 칸까지 내리면 둘 다 보인다
    at = find(dump_xml(), "여행 중 모드, 저장한 여행이 없어요")
    check(at is not None, "여행 중 모드와 내 여행 목록이 닫혀 있다")
    screencap(out / "fix_01_home_closed.png")
    tap(at)
    wait_text("먼저 여행을 저장해 주세요")
    screencap(out / "fix_02_save_first.png")
    tap(scroll_to("코스 만들러 가기"))
    wait_text("어떤 코스를 받을까요?")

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

    cold_start("kride://MAIN_PAGE")
    wait_text("좋아하는 K-컬처를 따라", 90)
    scroll_to("내 여행 목록 열기")
    tap(scroll_to("여행 중 모드 열기"))
    wait_text("2곳 중 1곳 방문")
    check(True, "여행을 저장한 뒤에는 홈에서 여행 중 모드가 열린다")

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
    scroll_to("이 코스로 여행 시작하기")
    screencap(out / "fix_03_ai_start_trip.png")

    print("[4] 여행봇: 예전 서버가 문장으로만 동의를 물어도 단추가 나오고, 누르면 코스가 나온다")
    cold_start("kride://KRIDE_FOCUS")
    wait_text("라이가 취향에 맞는 코스를 준비할게요", 90)
    tap(scroll_to("서울 하루 코스 추천"))
    wait_text(OLD_CONSENT)
    screencap(out / "fix_04_bot_consent.png")
    tap(scroll_to("확인 필요 장소로 코스 받기"))
    wait_text("3곳을 순서대로 가요")
    time.sleep(6)  # 지도 그림과 도착 정보가 올 시간
    screencap(out / "bot_01_course.png")
    shown = texts_of(wait_text("3곳을 순서대로 가요"))
    for word in ("오늘의 코스", "경복궁", "경복궁에서 다음 장소까지 걸어가기 좋아요.", "영업시간은 가기 전에 한 번 더 확인해 주세요.", "이 코스로 여행 시작하기"):
        check(any(word in t for t in shown), f"내리지 않아도 보인다: {word}")
    check(not any(OLD_CONSENT in t for t in shown), "코스가 나온 뒤에는 동의를 묻던 말이 없다")
    asked = len(sent_to("/api/transit/arrivals"))
    check(asked >= 1 and not any("가상" in t for t in shown), f"예시로 만든 지하철 정보는 받아도({asked}번) 보여 주지 않는다")
    scroll_to("통인시장에서 다음 장소까지 걸어가기 좋아요.")
    screencap(out / "bot_02_course_end.png")
    tap(scroll_to("여행봇에게 코스 바꿔 달라고 하기"))
    wait_text("원하는 여행을 알려주세요")
    screencap(out / "bot_03_ask.png")
    tap(scroll_to("코스 보기"))
    wait_text("3곳을 순서대로 가요")
    check([r["body"]["acknowledgeUnverifiedConditions"] for r in sent_to("/api/kride/chat")] == [False, True], "단추를 누른 뒤에만 동의했다고 보냈다")

    print("[5] 혜택함: 앱에서 쿠폰을 받고, 한 번 더 물은 뒤 사용 완료로 바꾼다")
    cold_start("kride://BENEFITS")
    wait_text("음료 10% 할인", 90)
    screencap(out / "fix_06_benefits.png")
    tap(scroll_to("남산 카페 음료 할인 쿠폰 받기"))
    wait_text("쿠폰을 받았어요")
    screencap(out / "fix_07_coupon.png")
    took = sent_to("/promotions/1/claim")[-1]
    check(took["auth"].startswith("Bearer h.") and took["account"] == "7", "로그인과 회원 번호를 함께 보냈다")
    tap(scroll_to("매장에서 사용했어요"))
    wait_text("되돌릴 수 없어요")
    check(not sent_to("/promotion-claims/1/use"), "한 번 더 누르기 전에는 바꾸지 않는다")
    screencap(out / "fix_08_confirm.png")
    tap(scroll_to("네, 사용했어요"))
    wait_text("사용 완료로 바꿨어요")
    check(coupon_claims[0]["status"] == "USED", "서버에도 사용 완료로 남았다")

    run_block_book(out)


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
        log = adb("logcat", "-d", "-t", "3000").stdout.decode("utf-8", "replace")
        (out / "logcat.txt").write_text(log, encoding="utf-8")
        print("앱이 남긴 말:", *[line for line in log.splitlines() if "ReactNativeJS" in line or "NativeResponse" in line][-15:], sep="\n  ")
        print(json.dumps(requests[-12:], ensure_ascii=False, indent=1))
        print(f"::error::코스 만들기 · 성지 도감 테스트 불합격: {error}")
        return 1
    print("코스 만들기 · 성지 도감 테스트 합격")
    return 0


if __name__ == "__main__":
    sys.exit(main())
