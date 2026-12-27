#!/usr/bin/env python3
"""지금 앱 화면 모음 가이드용 캡처. 로그인하지 않고, 화면을 열고 읽기만 한다."""
from __future__ import annotations
import argparse, io, json, time, urllib.request
from pathlib import Path
from PIL import Image
import screen_tour_android as T

def shot(out, name):
    d = T.adb("exec-out", "screencap -p", timeout=30).stdout
    try: Image.open(io.BytesIO(d)).convert("RGB").resize((540, 1170)).save(out / f"{name}.jpg", quality=82); return d
    except Exception as e: print("캡처 실패", name, e); return b""  # noqa: BLE001

def tap(label, contains=True):
    x = T.parse(T.dump_xml())
    if x is None: return False
    for n in x.iter("node"):
        t = (n.get("text") or "") + " " + (n.get("content-desc") or "")
        if label in t:
            c = T.bounds_center(n.get("bounds", ""))
            if c: T.adb("shell", f"input tap {c[0]} {c[1]}"); return True
    return False

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--out"); ap.add_argument("--apk"); ap.add_argument("--base"); a = ap.parse_args()
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True); w, h = T.screen_size()
    T.adb("shell", "settings put global hide_error_dialogs 1")
    print(T.adb("install", "-r", a.apk, timeout=240).stdout.decode()[-100:])
    def first(path, *keys):
        try:
            d = json.loads(urllib.request.urlopen(a.base + path, timeout=25).read()); r = d.get("data")
            if isinstance(r, dict): r = r.get("items") or r.get("content") or []
            r = next((x for x in r if str(x.get("name", "")).upper() == "BTS"), r[0])
            return next(r[k] for k in keys if r.get(k))
        except Exception as e: print("ID 실패", path, e); return 1  # noqa: BLE001
    aid, eid = first("/api/v1/kpop/artists", "id", "artistId"), first("/api/v1/kpop/events", "id", "eventId", "event_id")
    S = [(s, s) for s in """MAIN_PAGE KRIDE_INTRO1 KRIDE_INTRO2 KRIDE_INTRO3 KRIDE_INTRO4 KRIDE_INTRO5 KRIDE_FOCUS KRIDE_MY_LIST KPOP_EXPLORE KPOP_EVENTS KPOP_PRODUCTS KPOP_AI_FIND KPOP_AI_RESULT KPOP_SAVED_ITEMS
      TOUR_EXPLORE ROUTE_PLANNER BLOCK_PREVIEW TRIP_LIVE TRIP_LOG BENEFITS COMMUNITY_LIST LOGIN_PAGE REGISTER_PAGE MY_PAGE VERIFY_CODE_PAGE ADDITIONAL_INFO_PAGE SET_TIME_PAGE TUTORIAL_PAGE
      AI_ENGLISH_CHAT_PAGE AI_JAPANESE_CHAT_PAGE AI_KOREAN_CHAT_PAGE KRIDE_CHAT BLOCK_BOOK BLOCK_PHOTO CONTENT_LIST f2-address-check""".split()]
    S += [("KPOP_ARTIST_DETAIL", f"KPOP_ARTIST_DETAIL?artistId={aid}"), ("KPOP_EVENT_DETAIL", f"KPOP_EVENT_DETAIL?eventId={eid}")]
    steps = [("LOGIN_EMAIL", "LOGIN_PAGE", ["이메일로 로그인"]), ("ARTIST_DETAIL_AGAIN", f"KPOP_ARTIST_DETAIL?artistId={aid}", ["상세 보기"]),
             ("PRODUCTS_PHOTO", "KPOP_PRODUCTS", ["사진 올리기"]), ("COMMUNITY_POST", "COMMUNITY_LIST", ["게시글 열기"]), ("COMMUNITY_COMPOSER", "COMMUNITY_LIST", ["새 게시글 작성"]),
             ("REGISTER_ADDRESS", "REGISTER_PAGE", ["주소 찾기"]), ("FOCUS_CHAT_CLOSED", "KRIDE_FOCUS", ["여행봇 닫기"])]
    res = []
    def record(name, uri, st, xml, secs, tapped=None):
        time.sleep(2.5); xml = T.dump_xml() or xml; tx = T.texts_of(xml); prev = shot(out, name); files = [name + ".jpg"]
        blank = T.is_blank(tx)
        for i in range(1, 5):
            if blank or st not in ("ok",): break
            T.swipe_up(w, h); cur = T.adb("exec-out", "screencap -p", timeout=30).stdout
            try:
                box = (0, 120, w, int(h * .85)); A, B = (Image.open(io.BytesIO(z)).convert("L").crop(box).resize((108, 200)) for z in (prev, cur))
                same = sum(abs(x - y) > 24 for x, y in zip(A.getdata(), B.getdata())) < 60
            except Exception: same = True  # noqa: BLE001
            if same: break
            shot(out, f"{name}_s{i}"); files.append(f"{name}_s{i}.jpg"); prev = cur; tx += [t for t in T.texts_of(T.dump_xml()) if t not in tx]
        res.append({"id": name, "uri": uri, "status": "blank" if blank and st == "ok" else st, "seconds": round(secs, 1), "tapped": tapped, "texts": tx[:120], "files": files})
        print(name, res[-1]["status"], len(files), " | ".join(tx[:7]), flush=True)
        (out / "results.json").write_text(json.dumps({"device": [w, h], "screens": res}, ensure_ascii=False, indent=1), encoding="utf-8")
    for name, uri in S:
        T.cold_start(None if name == "MAIN_PAGE" else f"kride://{uri}"); st, xml, secs = T.wait_ready(60); record(name, uri, st, xml, secs)
    for name, uri, taps in steps:
        T.cold_start(f"kride://{uri}"); T.wait_ready(60); time.sleep(2); ok = []
        for t in taps:
            hit = tap(t)
            if not hit: T.swipe_up(w, h); hit = tap(t)
            ok.append(hit); time.sleep(3)
        st, xml, secs = T.wait_ready(40); record(name, uri, st, xml, secs, dict(zip(taps, ok)))
    # 첫 화면 버튼이 어디로 가는지
    seen = {}
    T.cold_start(); st, xml, _ = T.wait_ready(60); tg = []
    for pg in range(3):
        if pg: T.swipe_up(w, h); xml = T.dump_xml()
        for c in T.clickables(xml, h):
            if c["label"] not in seen: seen[c["label"]] = 1; tg.append({**c, "page": pg})
    taps = []
    for i, t in enumerate(tg[:16], 1):
        T.cold_start(); T.wait_ready(60)
        for _ in range(t["page"]): T.swipe_up(w, h)
        T.adb("shell", f"input tap {t['x']} {t['y']}"); time.sleep(3); st, xml, _ = T.wait_ready(40); tx = T.texts_of(xml)
        shot(out, f"tap_{i:02d}"); taps.append({"label": t["label"], "status": "blank" if st == "ok" and T.is_blank(tx) else st, "fg": T.foreground_pkg(), "texts": tx[:12]}); print("버튼", taps[-1], flush=True)
    (out / "results.json").write_text(json.dumps({"device": [w, h], "ids": [aid, eid], "screens": res, "taps": taps}, ensure_ascii=False, indent=1), encoding="utf-8")

main()
