#!/usr/bin/env python3
"""지금 웹 화면 모음 가이드용 캡처. 로그인하지 않고, 읽기만 한다(글쓰기·저장 없음)."""
from __future__ import annotations
import argparse, json, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

def get(base, path):
    try:
        with urllib.request.urlopen(base + path, timeout=25) as r:
            return json.loads(r.read().decode("utf-8", "replace"))
    except Exception as e:  # noqa: BLE001
        print("API 실패", path, str(e)[:150]); return {}

def rows(d):
    x = d.get("data") if isinstance(d, dict) else d
    if isinstance(x, dict):
        for k in ("items", "content", "posts", "list"):
            if isinstance(x.get(k), list): return x[k]
    return x if isinstance(x, list) else []

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--base"); ap.add_argument("--out"); a = ap.parse_args()
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    artists = rows(get(a.base, "/api/v1/kpop/artists")); events = rows(get(a.base, "/api/v1/kpop/events"))
    posts = rows(get(a.base, "/api/v1/community/posts"))
    art = next((x for x in artists if str(x.get("name", "")).upper() == "BTS"), artists[0] if artists else {})
    aid = art.get("id") or art.get("artistId") or 1
    ev = events[0] if events else {}; eid = ev.get("id") or ev.get("eventId") or ev.get("event_id") or 1
    pid = (posts[0].get("postId") or posts[0].get("id")) if posts else 1
    ids = {"artist": aid, "event": eid, "post": pid, "n_artists": len(artists), "n_events": len(events), "n_posts": len(posts)}
    print("IDS", ids); (out / "ids.json").write_text(json.dumps(ids))
    V = "/view/"
    P = [("HOME_FIRST", "/"), ("HOME", "/"), ("HOME_MORE", "/"),
         ("TRAVEL_KPOP", "/travel/kpop"), ("TRAVEL_KPOP_AREA", "/travel/kpop/seoul"), ("TRAVEL_FOOD", "/travel/food"), ("TRAVEL_FOOD_AREA", "/travel/food/seoul"), ("TRAVEL_VIDEO", "/travel/video"), ("HOLY_SUBMIT", "/holy/submit"),
         ("KPOP_ARTIST_DETAIL", f"/view/KPOP_ARTIST_DETAIL/{aid}"), ("KPOP_EVENT_DETAIL", f"/view/KPOP_EVENT_DETAIL/{eid}"), ("COMMUNITY_DETAIL", f"/view/COMMUNITY_DETAIL/{pid}"), ("COMMUNITY_MODIFY", f"/view/COMMUNITY_MODIFY/{pid}")]
    P += [(s, V + s) for s in """MAIN_PAGE TOUR_EXPLORE ROUTE_PLANNER KRIDE_INTRO1 KRIDE_INTRO2 KRIDE_INTRO3 KRIDE_INTRO4 KRIDE_INTRO5 KRIDE_FOCUS KRIDE_CHAT KRIDE_MY_LIST
      TRIP_LIVE TRIP_LOG BENEFITS BLOCK_PREVIEW BLOCK_BOOK BLOCK_PHOTO KPOP_EXPLORE KPOP_EVENTS KPOP_PRODUCTS KPOP_AI_FIND KPOP_AI_RESULT KPOP_SAVED_ITEMS
      COMMUNITY_LIST COMMUNITY_WRITE LOGIN_PAGE REGISTER_PAGE FIND_ACCOUNT_PAGE RESET_PASSWORD_PAGE VERIFY_CODE_PAGE ADDITIONAL_INFO_PAGE GOOGLE_CALLBACK MY_PAGE
      AI_ENGLISH_CHAT_PAGE AI_JAPANESE_CHAT_PAGE AI_KOREAN_CHAT_PAGE AI_INTERVIEW_PAGE SET_TIME_PAGE TUTORIAL_PAGE MEMBERSHIP_SHOP_PAGE
      CONTENT_LIST CONTENT_WRITE CONTENT_DETAIL CONTENT_MODIFY USER_LIST ADMIN_DASHBOARD THEME_SETTINGS""".split()]
    P += [("ADMIN_" + s.upper().replace("-", "_"), "/admin/" + s) for s in ("ads", "community", "goal-dashboard", "holy-review", "sdui")]
    P += [("PARTNER_DASHBOARD", "/partner/dashboard"), ("NOT_FOUND", "/no-such-page")]
    EXTRA = {"LOGIN_EMAIL": "이메일로 로그인", "TOUR_EXPLORE_MAP": "지도 보기", "KPOP_PRODUCTS_TEXT": "상품명·브랜드"}
    P += [("LOGIN_EMAIL", "/view/LOGIN_PAGE"), ("TOUR_EXPLORE_MAP", "/view/TOUR_EXPLORE"), ("KPOP_PRODUCTS_TEXT", "/view/KPOP_PRODUCTS")]
    res = []
    with sync_playwright() as p:
        b = p.chromium.launch(); dev = dict(p.devices["Pixel 5"]); dev["viewport"] = {"width": 393, "height": 851}
        def ctx(): return b.new_context(**dev, locale="ko-KR", timezone_id="Asia/Seoul")
        first = ctx(); c = ctx(); primed = False
        for sid, path in P:
            page = (first if sid == "HOME_FIRST" else c).new_page(); errs = []; dialogs = []; st = 0
            page.on("pageerror", lambda e, l=errs: l.append(str(e)[:200]))
            page.on("dialog", lambda d, l=dialogs: (l.append(d.message[:200]), d.dismiss()))
            try:
                r = page.goto(a.base + path, wait_until="domcontentloaded", timeout=45000); st = r.status if r else 0
                try: page.wait_for_load_state("networkidle", timeout=12000)
                except Exception: pass
                page.wait_for_timeout(2500)
                if sid != "HOME_FIRST":
                    for n in ("거부", "오늘 하루 안 보기", "닫기"):
                        try:
                            q = page.get_by_role("button", name=n, exact=True)
                            if q.count() and q.first.is_visible(): q.first.click(timeout=2500); page.wait_for_timeout(500)
                        except Exception: pass
                if sid in EXTRA:
                    page.get_by_role("button", name=EXTRA[sid], exact=True).first.click(timeout=5000); page.wait_for_timeout(4000)
                if sid == "HOME_MORE":
                    page.locator("details.kride-more > summary").click(); page.wait_for_timeout(700)
            except Exception as e: errs.append("goto: " + str(e)[:200])  # noqa: BLE001
            files = []
            try:
                page.screenshot(path=str(out / f"{sid}.jpg"), type="jpeg", quality=80); files.append(f"{sid}.jpg")
                if not sid.startswith("HOME_"):
                    h = page.evaluate("document.documentElement.scrollHeight"); y = 0
                    while y < min(h, 12000): page.evaluate(f"window.scrollTo(0,{y})"); page.wait_for_timeout(450); y += 500
                    page.evaluate("window.scrollTo(0,0)"); page.wait_for_timeout(800)
                    if h > 900:
                        page.set_viewport_size({"width": 393, "height": int(min(h, 12000))}); page.wait_for_timeout(2500)
                        page.screenshot(path=str(out / f"{sid}_full.jpg"), type="jpeg", quality=70); files.append(f"{sid}_full.jpg")
            except Exception as e: errs.append("shot: " + str(e)[:200])  # noqa: BLE001
            try: t = " ".join(page.inner_text("body", timeout=5000).split())[:1200]
            except Exception: t = ""
            try: hh = page.evaluate("[document.documentElement.scrollHeight, document.documentElement.scrollWidth]")
            except Exception: hh = []
            res.append({"id": sid, "path": path, "http": st, "final": page.url.replace(a.base, ""), "dialogs": dialogs, "errors": errs, "size": hh, "text": t, "files": files})
            print(sid, st, "→", res[-1]["final"], dialogs, len(errs), flush=True); page.close()
        b.close()
    (out / "results.json").write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")

main()
