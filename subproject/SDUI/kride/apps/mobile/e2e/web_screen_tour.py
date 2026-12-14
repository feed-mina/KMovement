#!/usr/bin/env python3
"""앱과 비교하려고, 같은 화면을 웹사이트에서 휴대폰 크기로 열어 사진을 찍는다.

웹 첫 화면(/)과 screens.txt 의 화면(/view/화면ID)을 Pixel 5 크기로 연다.
서버가 각 화면 정보(/api/ui/화면ID)를 주는지도 같이 적는다.
결과: OUT_DIR 아래 jpg 사진과 results.json
"""
from __future__ import annotations

import argparse
import json
import os
import urllib.error
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent


def load_screens(path: Path) -> list[tuple[str, str]]:
    rows = []
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        sid, _, desc = line.partition(" ")
        rows.append((sid, desc.strip()))
    return rows


def probe_api(base: str, sid: str) -> dict:
    url = f"{base}/api/ui/{sid}"
    try:
        with urllib.request.urlopen(url, timeout=20) as r:
            body = json.loads(r.read().decode("utf-8", "replace") or "{}")
            data = body.get("data") if isinstance(body, dict) else None
            return {"http": r.status, "rows": len(data) if isinstance(data, list) else 0}
    except urllib.error.HTTPError as e:
        return {"http": e.code, "rows": 0}
    except Exception as e:  # noqa: BLE001
        return {"http": 0, "rows": 0, "error": str(e)[:120]}


def close_overlays(page) -> None:
    """앱에는 없는 통계 동의 창·광고 팝업을 닫고 찍는다(앱 화면과 맞대어 보려고)."""
    for name in ("거부", "오늘 하루 안 보기", "닫기"):
        try:
            btn = page.get_by_role("button", name=name, exact=True)
            if btn.count() and btn.first.is_visible():
                btn.first.click(timeout=3000)
                page.wait_for_timeout(600)
        except Exception:  # noqa: BLE001
            pass


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default=os.environ.get("WEB_BASE", "https://kmovement.srv1869569.hstgr.cloud"))
    ap.add_argument("--out", default=os.environ.get("OUT_DIR", "artifacts/screen-tour/web"))
    ap.add_argument("--screens", default=str(HERE / "screens.txt"))
    args = ap.parse_args()
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)

    pages = [("WEB_HOME", "웹 첫 화면(/)", "/")]
    pages += [(sid, desc, f"/view/{sid}") for sid, desc in load_screens(Path(args.screens))]

    results = {"base": args.base, "pages": []}
    with sync_playwright() as p:
        browser = p.chromium.launch()
        device = dict(p.devices["Pixel 5"])
        ctx = browser.new_context(**device, locale="ko-KR", timezone_id="Asia/Seoul")
        for i, (sid, desc, path) in enumerate(pages):
            page = ctx.new_page()
            errors: list[str] = []
            page.on("pageerror", lambda e, errors=errors: errors.append(str(e)[:200]))
            status = 0
            try:
                resp = page.goto(args.base + path, wait_until="domcontentloaded", timeout=45000)
                status = resp.status if resp else 0
                try:
                    page.wait_for_load_state("networkidle", timeout=20000)
                except Exception:  # noqa: BLE001
                    pass
                page.wait_for_timeout(2500)
                close_overlays(page)
            except Exception as e:  # noqa: BLE001
                errors.append(f"goto: {str(e)[:200]}")
            top = out / f"{i:02d}_{sid}.jpg"
            full = out / f"{i:02d}_{sid}_full.jpg"
            try:
                page.screenshot(path=str(top), type="jpeg", quality=72)
                page.screenshot(path=str(full), type="jpeg", quality=60, full_page=True)
            except Exception as e:  # noqa: BLE001
                errors.append(f"screenshot: {str(e)[:200]}")
            try:
                text = page.inner_text("body", timeout=5000)
            except Exception:  # noqa: BLE001
                text = ""
            entry = {
                "index": i, "screen": sid, "desc": desc, "path": path, "http": status,
                "final_url": page.url.replace(args.base, ""), "errors": errors,
                "text": " ".join(text.split())[:1500], "files": [top.name, full.name],
                "api": probe_api(args.base, sid) if sid != "WEB_HOME" else None,
            }
            results["pages"].append(entry)
            print(f"[웹] {sid:18s} HTTP {status} → {entry['final_url']} api={entry['api']} 오류 {len(errors)}개")
            page.close()
        browser.close()
    (out / "results.json").write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
