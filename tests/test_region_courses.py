"""Every course region × purpose × duration builds a course from the real public-data places.

The catalog is rebuilt from the same files that filled production (V90 nationwide seed + the
2026-11-29 visit-hour SQL, all PENDING), shaped like the pending_visit_catalog view (V129).
The scheduling half of generate_public (scope → ranking → per-day hours → find_feasible_trip)
runs without the model; the model only reorders places inside this scope."""
import json
import re
from datetime import date, timedelta
from functools import lru_cache
from pathlib import Path

import pytest

from src.api.public_itinerary import DAYS, PublicItineraryRequest
from src.api.recommendation_policy import (SLOTS, candidates, find_feasible_trip, in_regions, matches_theme,
                                           select_scope, themes_of)

ROOT = Path(__file__).resolve().parents[1]
SEED = ROOT / "subproject/SDUI/SDUI-server/src/main/resources/db/migration/V90__holy_poi_nationwide_seed.sql"
HOURS = ROOT / "docs/2026-11-29/visit-policy-import/apply_kcisa_visit_policy.sql"
SOURCE = "https://www.data.go.kr/data/15111405/fileData.do"
REGIONS = ["부산", "제주", "경기", "인천", "강원", "충북", "충남", "전북", "전남",
           "경북", "경남", "대구", "광주", "대전", "울산", "세종"]
PURPOSES = ["성지순례", "맛집투어", "자연·힐링"]
VISIT = "2026-12-05"  # a Saturday

_Q = r"'((?:[^']|'')*)'"
_SEED_ROW = re.compile(r"^\(" + ", ".join([_Q] * 5) + r", ([\d.]+), ([\d.]+), (?:NULL|" + _Q + r"), (?:NULL|"
                       + _Q + r"), (?:NULL|" + _Q + r"), (?:NULL|" + _Q + r"), " + _Q + ", " + _Q + "::jsonb")
_HOURS_ROW = re.compile(r"^\(" + ",".join([_Q] * 5) + r"\)")


def _text(value):
    return value.replace("''", "'") if value else value


@lru_cache(maxsize=1)
def catalog():
    seed = {}
    for line in SEED.read_text(encoding="utf-8").splitlines():
        if m := _SEED_ROW.match(line):
            g = m.groups()
            seed[g[0]] = {"type": g[1], "name": _text(g[3]), "address": _text(g[4]), "lon": float(g[5]),
                          "lat": float(g[6]), "media": _text(g[9]), "scene": _text(g[10]), "raw": json.loads(_text(g[12]))}
    places = {}
    for line in HOURS.read_text(encoding="utf-8").splitlines():
        m = _HOURS_ROW.match(line)
        if not m or m.group(1) not in seed:
            continue
        s = seed[m.group(1)]
        pid = f"poi:{len(places) + 1}"
        places[pid] = {"id": pid, "name": s["name"], "address": s["address"], "lat": s["lat"], "lon": s["lon"],
                       "visibility": "PUBLIC", "visitStatus": "unverified", "placeType": s["type"],
                       "subCategory": s["raw"].get("sub_category") or None, "mediaTitle": s["media"],
                       "sceneNote": s["scene"], "artistEvidence": [], "cost": {"status": "unknown"},
                       "openingHours": {"status": "unverified", "sourceUrl": SOURCE,
                                        "weekly": json.loads(m.group(3)), "dateOverrides": json.loads(m.group(4))}}
    return places


def plan_course(region, purpose, duration):
    """Same steps as generate_public before and after the model call, minus the model."""
    cat = catalog()
    req = PublicItineraryRequest(regions=[region], purposes=[purpose], duration=duration, visitDate=VISIT,
                                 acknowledgeUnverifiedConditions=True)
    days = DAYS[duration]
    allowed, _, unverified = select_scope(req, cat, need=len(SLOTS) * days)
    themes = themes_of(req.purposes)
    ranked = sorted((p for p in allowed.values() if in_regions(p["address"], req.regions)),
                    key=lambda p: (not matches_theme(p, themes), p["id"]))
    order = {p["id"]: i for i, p in enumerate(ranked)}
    if days == 1:
        day_scope = [allowed]
    else:
        day_scope = []
        for d in range(days):
            day_req = req.model_copy(update={"visitDate": (date.fromisoformat(VISIT) + timedelta(days=d)).isoformat()})
            day_scope.append({k: v for k, v in candidates(day_req, cat, unverified=unverified).items() if k in order})
    plan = find_feasible_trip([sorted((p for k, p in day.items() if k in order), key=lambda p: order[p["id"]])
                               for day in day_scope], req.budget)
    return plan, sum(matches_theme(p, themes) for p in ranked)


def test_catalog_matches_the_production_import():
    assert len(catalog()) == 7939  # the 7,939 rows the 2026-11-29 visit-hour import wrote


@pytest.mark.parametrize("duration", list(DAYS))
@pytest.mark.parametrize("purpose", PURPOSES)
@pytest.mark.parametrize("region", REGIONS)
def test_every_region_purpose_and_duration_builds_a_course(region, purpose, duration):
    plan, on_theme_available = plan_course(region, purpose, duration)
    assert plan is not None, f"{region} {purpose} {duration}: 코스 없음"
    days = plan["itinerary"]
    assert len(days) == DAYS[duration]
    chosen = [slot["places"][0]["poiId"] for day in days for key, slot in day.items() if key in SLOTS]
    assert all(any(key in SLOTS for key in day) for day in days), "빈 날이 있음"
    assert len(chosen) == len(set(chosen)), "장소가 겹침"
    assert all(in_regions(catalog()[c]["address"], [region]) for c in chosen), "다른 지역 장소가 섞임"
    themes = themes_of([purpose])
    # Every on-theme place the region has is used before general places fill the rest.
    assert sum(matches_theme(catalog()[c], themes) for c in chosen) >= min(on_theme_available, len(chosen))
