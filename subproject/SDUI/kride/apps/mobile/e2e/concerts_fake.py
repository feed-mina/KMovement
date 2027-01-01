"""공연 화면 시험에 쓰는 가짜 서버의 자료. 공연은 진짜로 넣을 자료(V140)를 그대로 읽는다.

날짜는 몇 주씩 통째로 미뤄서, 언제 시험해도 첫 공연이 앞으로 1~7일 안에 오고 요일도 맞는다.
"""
from __future__ import annotations

import re
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse

SEED = Path(__file__).resolve().parents[4] / "SDUI-server/src/main/resources/db/migration/V140__seed_korea_shows_2027.sql"
ROW = re.compile(r"\('((?:[^']|'')*)', '((?:[^']|'')*)', '((?:[^']|'')*)', '((?:[^']|'')*)', '((?:[^']|'')*)', DATE '(\d{4}-\d{2}-\d{2})',\s*'((?:[^']|'')*)',\s*'((?:[^']|'')*)'\)")
NAMES = {"stray kids": "스트레이 키즈(Stray Kids)", "태연": "태연(Taeyeon)", "bts": "방탄소년단(BTS)"}
DAY = re.compile(r"\d{4}-\d{2}-\d{2}")
PLACES = [
    {"contentId": "h1", "title": "석촌호수", "addr": "서울특별시 송파구 잠실동 47", "mapX": 127.1012, "mapY": 37.5090, "areaCode": "1", "artist": "태연", "contentTypeId": "HOLY", "verificationStatus": None, "verified": True},
    {"contentId": "h2", "title": "올림픽공원 들꽃마루", "addr": "서울특별시 송파구 방이동", "mapX": 127.1300, "mapY": 37.5166, "areaCode": "1", "artist": "태연", "contentTypeId": "HOLY", "verificationStatus": "UNOFFICIAL", "verified": False},
    {"contentId": "h3", "title": "방이동 국숫집", "addr": "서울특별시 송파구 방이동", "mapX": 127.1215, "mapY": 37.5140, "areaCode": "1", "artist": "태연", "contentTypeId": "HOLY_FOOD", "verificationStatus": "PENDING", "verified": False},
]


def today() -> date:
    return (datetime.now(timezone.utc) + timedelta(hours=9)).date()


def read_shows() -> list[dict]:
    found = [tuple(value.replace("''", "'") for value in row) for row in ROW.findall(SEED.read_text(encoding="utf-8"))]
    first = min(date.fromisoformat(row[5]) for row in found)
    weeks = 0
    while first + timedelta(weeks=weeks) <= today():
        weeks += 1
    later = lambda text: DAY.sub(lambda m: (date.fromisoformat(m.group()) + timedelta(weeks=weeks)).isoformat(), text)  # noqa: E731
    slugs = list(dict.fromkeys(row[0] for row in found))
    rows = []
    for number, (slug, title, title_en, region, venue, day, description, url) in enumerate(found, 1):
        checked = re.sub(r"확인한 날 \S+", f"확인한 날 {today().isoformat()}", later(description))
        rows.append({"id": 9000 + number, "artistId": slugs.index(slug) + 1, "artistNameKo": NAMES.get(slug, slug), "titleKo": title, "titleEn": title_en,
                     "region": region, "venue": venue, "date": later(day), "description": checked, "officialUrl": url, "geography": "domestic", "followed": False})
    return sorted(rows, key=lambda row: (row["date"], row["id"]))


SHOWS = read_shows()
TAEYEON = next(row for row in SHOWS if row["artistNameKo"].startswith("태연"))


def reply(path: str) -> dict | None:
    """공연 화면이 묻는 주소면 답을, 아니면 None 을 돌려준다."""
    url = urlparse(path)
    query = {key: value[0] for key, value in parse_qs(url.query).items()}
    if url.path.endswith("/event-feed"):
        rows = [row for row in SHOWS if not query.get("artistId") or str(row["artistId"]) == query["artistId"]]
        artists = [{"id": TAEYEON["artistId"], "name": TAEYEON["artistNameKo"]}]
        if "/me/" in url.path:
            rows = [row for row in rows if row["artistId"] == TAEYEON["artistId"]]
        start = (int(query.get("page", 1)) - 1) * 12
        return {"data": {"items": rows[start:start + 12], "totalCount": len(rows), "artists": artists, "counts": {}}}
    if url.path.startswith("/api/v1/kpop/events/"):
        return {"data": next((row for row in SHOWS if str(row["id"]) == url.path.rsplit("/", 1)[1]), None)}
    if url.path.startswith("/api/v1/kpop/artists/"):
        ref = unquote(url.path.rsplit("/", 1)[1])
        row = next((row for row in SHOWS if ref == str(row["artistId"])), TAEYEON)
        return {"data": {"id": row["artistId"], "nameKo": row["artistNameKo"], "events": [], "officialUrl": "https://weverse.io/"}}
    if url.path.endswith("/tour/holy"):
        return {"data": [place for place in PLACES if query.get("kind") != "FOOD" or place["contentTypeId"] == "HOLY_FOOD"]}
    return None


if __name__ == "__main__":
    assert len(SHOWS) == 34, len(SHOWS)
    print(SHOWS[0]["date"], TAEYEON)
