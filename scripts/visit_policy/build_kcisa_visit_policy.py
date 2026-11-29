# -*- coding: utf-8 -*-
"""성지 장소(V90 kride-media-*)의 방문 시간을 공공데이터 영업시간으로 채우는 운영 SQL 생성기.

입력
  - dataset/source/kculture_media/KC_MEDIA_VIDO_AREA_DATA_2023.csv
    (한국문화정보원 미디어콘텐츠 영상 촬영지, data.go.kr 15111405: OPER_TIME·REST_TIME·RSTDE_GUID_CN)
  - V90__holy_poi_nationwide_seed.sql (content_id·상호·주소·좌표)

출력
  - --output 의 SQL. Flyway 폴더에 두지 않는다(운영에서 백업 후 직접 실행).

정책
  - 상호+주소(공백 무시)가 같으면 같은 장소, 아니면 좌표(소수 5자리)+상호. 그래도 없으면 건너뜀.
  - 같은 장소에 서로 다른 영업시간이 있으면 건너뜀(추측 안 함).
  - 읽을 수 없는 글(계절별·공연별·숙소 입실·정보없음·임시휴업)은 건너뜀.
  - status='PENDING', data_basis='PUBLIC_DATA_2022'. 요금은 원자료에 없어 NULL(모름).
    → VERIFIED 가 아니므로 추천 코스(verified_visit_catalog)는 바뀌지 않는다.
  - 운영 행의 상호가 V90 과 다르면(검수로 바뀐 장소) 넣지 않는다. 이미 있는 행은 덮어쓰지 않는다.

사용
  python scripts/visit_policy/build_kcisa_visit_policy.py --output visit-policy-kcisa.sql --start 2026-12-01
"""
from __future__ import annotations

import argparse
import csv
import json
import re
import sys
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from kcisa_hours import build_policy  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
CSV = ROOT / "dataset/source/kculture_media/KC_MEDIA_VIDO_AREA_DATA_2023.csv"
V90 = ROOT / "subproject/SDUI/SDUI-server/src/main/resources/db/migration/V90__holy_poi_nationwide_seed.sql"
SOURCE_URL = "https://www.data.go.kr/data/15111405/fileData.do"
BATCH = 500

ROW = re.compile(r"\('(kride-media-\d+)', '[A-Z_]+', 'CRAWL', '((?:[^']|'')*)', '((?:[^']|'')*)', ([-\d.]+), ([-\d.]+),")


def norm(s: str | None) -> str:
    return re.sub(r"\s+", "", s or "")


def q(s: str) -> str:
    return "'" + s.replace("'", "''") + "'"


def seed_rows():
    text = V90.read_text(encoding="utf-8")
    for cid, title, addr, x, y in ROW.findall(text):
        yield cid, title.replace("''", "'"), addr.replace("''", "'"), float(x), float(y)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--output", required=True)
    ap.add_argument("--start", default=date.today().isoformat(), help="n번째 요일 휴무를 날짜로 펼칠 시작일")
    ap.add_argument("--months", type=int, default=12)
    a = ap.parse_args()
    start = date.fromisoformat(a.start)

    by_name_addr, by_coord = defaultdict(list), defaultdict(list)
    with CSV.open(encoding="utf-8-sig") as f:
        for r in csv.DictReader(f):
            key = (r["OPER_TIME"], r["REST_TIME"], r["RSTDE_GUID_CN"])
            by_name_addr[(norm(r["PLACE_NM"]), norm(r["ADDR"]))].append(key)
            try:
                by_coord[(round(float(r["LC_LA"]), 5), round(float(r["LC_LO"]), 5), norm(r["PLACE_NM"]))].append(key)
            except ValueError:
                pass

    stats = Counter()
    values = []
    for cid, title, addr, x, y in seed_rows():
        stats["seed"] += 1
        found = by_name_addr.get((norm(title), norm(addr))) or by_coord.get((round(y, 5), round(x, 5), norm(title)))
        if not found:
            stats["skip_no_match"] += 1
            continue
        policies = {json.dumps(build_policy(*k, start, a.months), ensure_ascii=False, sort_keys=True) for k in set(found)}
        if len(policies) > 1:
            stats["skip_conflict"] += 1
            continue
        p = json.loads(policies.pop())
        if p is None:
            stats["skip_unparsed"] += 1
            continue
        raw = found[0]
        note = f"원문 영업시간: {raw[0]} / 브레이크: {raw[1]} / 휴무: {raw[2]}"
        if p["notes"]:
            note += " / " + ", ".join(p["notes"])
        if p["weekly"]["0"] == [[0, 1440]] and all(v == [[0, 1440]] for v in p["weekly"].values()):
            stats["all_day"] += 1
        values.append(f"({q(cid)},{q(title)},{q(json.dumps(p['weekly'], separators=(',', ':')))},"
                      f"{q(json.dumps(p['dateOverrides'], separators=(',', ':')))},{q(note)})")
        stats["ready"] += 1

    out = [
        "-- 생성기: scripts/visit_policy/build_kcisa_visit_policy.py (손으로 고치지 말 것)",
        f"-- 시작일 {start.isoformat()}, n번째 요일 휴무 {a.months}개월 펼침. 통계: {dict(stats)}",
        "-- V127(요금 NULL 허용·data_basis·hours_note) 이후에 psql -1 로 실행한다(한 트랜잭션).",
    ]
    for i in range(0, len(values), BATCH):
        out.append(
            "INSERT INTO poi_visit_policy(poi_sqno,poi_name_snapshot,poi_address_snapshot,poi_lat_snapshot,poi_lon_snapshot,\n"
            " weekly_hours,date_overrides,hours_source_url,cost_krw,cost_source_url,cost_evidence,status,data_basis,hours_note)\n"
            f"SELECT p.poi_sqno,p.title,p.addr,p.map_y,p.map_x,v.w::jsonb,v.o::jsonb,{q(SOURCE_URL)},NULL,NULL,NULL,'PENDING','PUBLIC_DATA_2022',v.note\n"
            "FROM (VALUES\n" + ",\n".join(values[i:i + BATCH]) + "\n) AS v(cid,title,w,o,note)\n"
            "JOIN tour_poi p ON p.content_id=v.cid AND p.title=v.title\n"
            "WHERE p.addr IS NOT NULL AND p.map_x IS NOT NULL AND p.map_y IS NOT NULL\n"
            "ON CONFLICT (poi_sqno) DO NOTHING;")
    Path(a.output).write_text("\n".join(out) + "\n", encoding="utf-8")
    print(json.dumps(stats, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
