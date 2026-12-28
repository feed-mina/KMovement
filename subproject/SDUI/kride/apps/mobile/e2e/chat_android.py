#!/usr/bin/env python3
"""AI 언어 채팅 화면을 에뮬레이터에서 끝까지 써 보는 테스트.

채팅은 로그인한 시험 계정만 쓸 수 있고 AI 사용료가 든다. 그래서 진짜 서버 대신 이 컴퓨터에 작은 가짜 서버를 띄우고,
그 주소(http://10.0.2.2:8787)로 만든 시험용 앱에서 답이 차례로 나오는지, 멈추기가 바로 멈추는지 본다.
진짜 AI 답은 확인하지 않는다.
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

from screen_tour_android import adb, bounds_center, cold_start, dump_xml, parse, screencap, sh, texts_of, wait_ready

PORT = 8787
FIRST = "はい、"
REST = "このグッズは千円です。(이 굿즈는 천 엔이에요.)"
REST_SENT = REST.replace("千円", "**千円**")  # AI 는 굵은 글씨를 별표로 표시해 보낸다. 화면에는 별표가 없어야 한다
requests: list[dict] = []


class FakeServer(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *args) -> None:
        pass

    def reply(self, status: int, body: dict) -> None:
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self) -> None:
        self.reply(200, {"data": []})

    def chunk(self, data: bytes) -> None:
        self.wfile.write(b"%x\r\n%s\r\n" % (len(data), data))
        self.wfile.flush()

    def do_POST(self) -> None:
        raw = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        if self.path != "/api/kride/chat/stream":
            return self.reply(404, {})
        body = json.loads(raw)
        seen = {**body, "auth": self.headers.get("Authorization", ""), "ended": ""}
        requests.append(seen)
        if "refuse" in body["message"].split("Current message:")[-1]:
            return self.reply(403, {})
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Transfer-Encoding", "chunked")
        self.end_headers()
        try:
            self.chunk(b"data: " + json.dumps({"content": FIRST}, ensure_ascii=False).encode() + b"\n\n")
            # 첫 조각만 보이는 동안 화면을 읽고 멈추기를 누를 시간을 준다. 앱이 끊으면 곧바로 알아챈다.
            started = time.time()
            while time.time() - started < 20:
                time.sleep(0.5)
                self.chunk(b": waiting\n\n")
            # 글자 하나(3바이트)의 가운데에서 잘라 보낸다.
            rest = b"data: " + json.dumps({"content": REST_SENT}, ensure_ascii=False).encode() + b"\n\ndata: [DONE]\n\n"
            cut = rest.index("千".encode()) + 1
            self.chunk(rest[:cut])
            time.sleep(0.5)
            self.chunk(rest[cut:])
            self.wfile.write(b"0\r\n\r\n")
            seen["ended"] = "finished"
        except OSError:
            seen["ended"] = "cut by app"
            seen["cut_after"] = round(time.time() - started, 1)
            self.close_connection = True


class Failed(Exception):
    pass


def wait_text(word: str, timeout: int = 40) -> str:
    end = time.time() + timeout
    xml = ""
    while time.time() < end:
        xml = dump_xml()
        if any(word in t for t in texts_of(xml)):
            return xml
        time.sleep(0.5)
    raise Failed(f"'{word}' 글자가 {timeout}초 안에 안 보임. 보이는 글자: {' | '.join(texts_of(xml)[:20])}")


def tap(xml: str, label: str) -> None:
    root = parse(xml)
    for node in root.iter("node") if root is not None else []:
        if label in ((node.get("text") or "").strip(), (node.get("content-desc") or "").strip()):
            center = bounds_center(node.get("bounds", ""))
            if center:
                adb("shell", f"input tap {center[0]} {center[1]}")
                return
    raise Failed(f"'{label}' 단추를 못 찾음")


def check(ok: bool, what: str) -> None:
    if not ok:
        raise Failed(what)
    print("  확인:", what)


def run(out: Path) -> None:
    claims = base64.urlsafe_b64encode(json.dumps({"userSqno": 7, "email": "test@example.com"}).encode()).decode().rstrip("=")
    cold_start(f"kride://kakao-callback?accessToken=h.{claims}.s")
    wait_ready()

    print("[1] 일본어: 답이 차례로 나온다")
    cold_start("kride://AI_JAPANESE_CHAT_PAGE")
    xml = wait_text("このグッズはいくらですか？", 90)
    screencap(out / "chat_01_japanese.png")
    tap(xml, "このグッズはいくらですか？")
    xml = wait_text(FIRST)
    check(REST not in xml, "뒷부분이 오기 전에 앞부분이 먼저 보인다")
    screencap(out / "chat_02_writing.png")
    xml = wait_text(FIRST + REST)
    check("멈추기" not in xml, "답이 끝나면 전송 단추로 돌아온다")
    check(not any("**" in t for t in texts_of(xml)), "굵은 글씨 표시(별표)가 글자로 보이지 않는다")
    screencap(out / "chat_03_answered.png")
    check(requests[0]["language"] == "ja" and requests[0]["auth"].startswith("Bearer h."), "일본어로, 로그인 정보와 함께 보냈다")

    print("[2] 영어: 글자판으로 쓰고, 도중에 멈춘다")
    tap(xml, "영어")
    xml = wait_text("How can I order an iced americano?")
    tap(xml, "영어 메시지")
    time.sleep(3)
    adb("shell", "input text Hello%sthere")
    xml = wait_text("Hello there")
    keyboard = re.search(r"mInputShown=(true|false)", sh("dumpsys input_method"))
    print("  글자판:", keyboard.group(0) if keyboard else "모름")
    screencap(out / "chat_04_keyboard.png")
    tap(xml, "전송")
    wait_text(FIRST)
    tap(dump_xml(), "멈추기")
    xml = wait_text("답변을 멈췄어요.", 10)
    screencap(out / "chat_05_stopped.png")
    time.sleep(3)
    check(requests[-1]["message"] == "Hello there" and requests[-1]["language"] == "en", "쓴 글이 영어로 갔다")
    check(requests[-1]["ended"] == "cut by app", f"서버에도 바로 멈췄다고 알려졌다 (첫 조각 뒤 {requests[-1].get('cut_after')}초)")
    check("다시 시도" in xml, "다시 시도 단추가 있다")

    print("[3] 한국어: 쓸 수 없는 계정 안내")
    tap(dump_xml(), "한국어")
    xml = wait_text("근처 지하철역이 어디예요?")
    screencap(out / "chat_06_korean.png")
    tap(xml, "한국어 메시지")
    time.sleep(2)
    adb("shell", "input text refuse")
    tap(wait_text("refuse"), "전송")
    xml = wait_text("시험 계정만")
    check("다시 시도" not in xml, "소용없는 다시 시도는 보이지 않는다")
    screencap(out / "chat_07_refused.png")

    print("[4] 일본어로 돌아오면 대화가 남아 있고, 종료하면 사라진다")
    tap(xml, "일본어")
    tap(wait_text(FIRST + REST), "대화 종료")
    tap(wait_text("종료할까요?"), "종료")
    xml = wait_text("東京でおすすめの場所は？")
    check(REST not in xml, "종료하면 대화가 사라진다")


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
    adb("shell", "settings put secure show_ime_with_hard_keyboard 1")
    print(adb("install", "-r", args.apk, timeout=240).stdout.decode(errors="replace").strip()[-200:])
    try:
        run(out)
    except Failed as error:
        screencap(out / "chat_failed.png")
        (out / "chat_failed.xml").write_text(dump_xml(), encoding="utf-8")
        (out / "logcat.txt").write_text(adb("logcat", "-d", "-t", "3000").stdout.decode("utf-8", "replace"), encoding="utf-8")
        print(json.dumps(requests, ensure_ascii=False, indent=1))
        print(f"::error::AI 언어 채팅 테스트 불합격: {error}")
        return 1
    print("AI 언어 채팅 테스트 합격")
    return 0


if __name__ == "__main__":
    sys.exit(main())
