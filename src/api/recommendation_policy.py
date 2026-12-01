"""Eligibility is checked against current DB facts, never names or generated claims."""
import re
from bisect import bisect_left
from datetime import date, datetime, timezone
from itertools import combinations, product
from urllib.parse import urlparse

from src.api.graphrag_client import _REGION_ALIASES

SLOTS = {"morning": (540, 570), "afternoon": (780, 810), "evening": (1080, 1110)}


def in_regions(address, regions):
    """True when the address's first word (its 시·도) is one of the chosen regions.
    Short names use the alias table (충북 → 충청북도, 전북 → 전라북도/전북특별자치도), and only the
    first word is compared so 서울 세종대로 is not 세종 and 경기도 광주시 is not 광주."""
    if not regions:
        return True
    words = address.split() if isinstance(address, str) else []
    head = words[0] if words else ""
    return any(head.startswith(alias) for region in regions for alias in _REGION_ALIASES.get(region, (region,)))

def url_ok(value):
    try:
        u = urlparse(value)
        return u.scheme == "https" and bool(u.hostname) and not u.username and not u.password
    except (TypeError, ValueError, AttributeError):
        return False

def current_review(fact, now=None):
    now = now or datetime.now(timezone.utc)
    try:
        start = datetime.fromisoformat(fact["verifiedAt"].replace("Z", "+00:00"))
        end = datetime.fromisoformat(fact["reviewBy"].replace("Z", "+00:00"))
        return fact["status"] == "verified" and bool(start.tzinfo and end.tzinfo) and start <= now < end and url_ok(fact["sourceUrl"])
    except (KeyError, TypeError, ValueError, AttributeError):
        return False

def valid_intervals(intervals):
    return isinstance(intervals, list) and all(
        isinstance(i, list) and len(i) == 2 and all(type(v) is int for v in i)
        and 0 <= i[0] < i[1] <= 1440 for i in intervals)

def unverified_hours(h):
    """PENDING public-data hours: usable only with consent, never presented as verified."""
    return isinstance(h, dict) and h.get("status") == "unverified" and url_ok(h.get("sourceUrl"))

def open_slots(place, visit_date, now=None, allow_unverified=False):
    """Only holidays and opening hours. No reservation/last-order/additional gate."""
    h = place.get("openingHours", {})
    if not (current_review(h, now) or (allow_unverified and unverified_hours(h))):
        return []
    try:
        visit = date.fromisoformat(visit_date)
        if ("visitFrom" in h and visit < date.fromisoformat(h["visitFrom"])) or (
            "visitThrough" in h and visit > date.fromisoformat(h["visitThrough"])
        ):
            return []
        weekday = str(visit.weekday())  # Monday=0, KST visit date
        overrides = h.get("dateOverrides", {})
        if not isinstance(overrides, dict):
            return []
        intervals = overrides[visit_date] if visit_date in overrides else h["weekly"][weekday]
        # Explicit [] is a closed day; missing hours are unknown, not 24-hour opening.
        if not valid_intervals(intervals):
            return []
        return [slot for slot, (start, end) in SLOTS.items()
                if any(a <= start and end <= b for a, b in intervals)]
    except (KeyError, TypeError, ValueError):
        return []

def verified_relations(place, artist_ids, now=None):
    result = []
    for e in place.get("artistEvidence", []):
        if not isinstance(e, dict) or not current_review(e, now):
            continue
        if (type(e.get("artistId")) is not int or e["artistId"] not in artist_ids
            or type(e.get("contentId")) is not int or e["contentId"] <= 0
            or e.get("poiId") != place.get("id")
            or e.get("action") not in ("MV", "CONTENT_VISIT", "SNS", "POPUP", "ALBUM_PHOTO", "COLLABORATION_EVENT")
            or not all(isinstance(e.get(k), str) and e[k].strip()
                       for k in ("artistEvidence", "placeEvidence", "actionEvidence", "locator"))):
            continue
        result.append(e)
    return result

def cost_amount(place, now=None):
    c = place.get("cost", {})
    if (not current_review(c, now) or c.get("scope") != "per_person_visit"
        or type(c.get("amountKrw")) is not int or not 0 <= c["amountKrw"] <= 100_000_000
        or not isinstance(c.get("evidence"), str) or not c["evidence"].strip()):
        return None
    return c["amountKrw"]

def unverified_cost(place):
    """(usable, amount) for a PENDING place: unknown cost is usable with amount None."""
    c = place.get("cost", {})
    if not isinstance(c, dict):
        return False, None
    if c.get("status") == "unknown":
        return True, None
    if (c.get("status") == "unverified" and type(c.get("amountKrw")) is int
            and 0 <= c["amountKrw"] <= 100_000_000):
        return True, c["amountKrw"]
    return False, None

def candidates(req, catalog, general=False, now=None, unverified=False, *, enforce_ceiling=True, require_open_slot=True):
    """unverified=True also admits PENDING visit-hour places (consent required by the caller)."""
    admitted = {}
    for identity, p in catalog.items():
        if not isinstance(p, dict) or p.get("visibility") != "PUBLIC" or p.get("id") != identity:
            continue
        if not in_regions(p.get("address", ""), req.regions):
            continue
        pending = p.get("visitStatus") == "unverified"
        if pending and not unverified:
            continue
        if pending:
            usable, amount = unverified_cost(p)
            if not usable:
                continue
        else:
            amount = cost_amount(p, now)
            if amount is None:
                continue
        if enforce_ceiling and amount is not None and amount > req.budget["max"]:
            continue
        slots = open_slots(p, req.visitDate, now, allow_unverified=pending)
        evidence = verified_relations(p, req.artistIds, now)
        hours = p.get("openingHours", {})
        hours_known = current_review(hours, now) or (pending and unverified_hours(hours))
        if not slots and (require_open_slot or not hours_known):
            continue
        if req.artistIds and not general and not evidence:
            continue
        admitted[identity] = {**p, "allowedSlots": slots, "artistEvidence": evidence,
                              "visitCostKrw": amount,
                              "visitStatus": "unverified" if pending else "verified",
                              "artistRelationStatus": "verified" if evidence and not general else "general",
                              "personalizedEligible": bool(evidence) and not general}
    return admitted

def check_budget(plan, budget):
    places = [p for d in plan["itinerary"] for slot in SLOTS for p in d[slot]["places"]]
    known = [p["visitCostKrw"] for p in places if p.get("visitCostKrw") is not None]
    total = sum(known)
    if not places:
        return False, total
    if len(known) < len(places):
        # Unknown (consented) costs: only the known part can be checked, and never above max.
        return total <= budget["max"], total
    return budget["min"] <= total <= budget["max"], total

MIN_VERIFIED_FOR_COURSE = 3  # fewer verified places than slots → top up with consented PENDING ones

def find_feasible_course(places, budget):
    """Find a nonempty assignment with distinct places and an inclusive total.
    Unknown (consented PENDING) costs count as 0; check_budget then only enforces the maximum."""
    known = [p for p in places if p.get("visitCostKrw") is not None]
    plan = _feasible(known, budget)
    if plan is None and len(known) < len(places):
        zeroed = [{**p, "visitCostKrw": 0} if p.get("visitCostKrw") is None else p for p in places]
        plan = _feasible(zeroed, {"min": 0, "max": budget["max"]})
        if plan is not None:
            unknown = {p["id"] for p in places if p.get("visitCostKrw") is None}
            chosen = {s["places"][0]["poiId"] for k, s in plan["itinerary"][0].items() if k in SLOTS}
            if not chosen & unknown:
                plan = None  # an all-known course below the minimum is not a valid course
    return plan


def find_feasible_trip(day_places, budget):
    """Multi-day version: one feasible day per entry of day_places (each with that day's allowedSlots),
    places never repeat across days, and the known costs of the whole trip stay within budget."""
    if len(day_places) == 1:
        return find_feasible_course(day_places[0], budget)
    used, days, spent = set(), [], 0
    for index, places in enumerate(day_places):
        pool = [p for p in places if p["id"] not in used]
        plan = find_feasible_course(pool, {"min": 0, "max": budget["max"] - spent})
        if plan is None:
            return None
        day = {**plan["itinerary"][0], "day": index + 1}
        chosen = [s["places"][0]["poiId"] for k, s in day.items() if k in SLOTS]
        costs = {p["id"]: p.get("visitCostKrw") for p in pool}
        spent += sum(costs[i] or 0 for i in chosen)
        used.update(chosen)
        days.append(day)
    every_known = all(c is not None for places in day_places for c in
                      [p.get("visitCostKrw") for p in places if p["id"] in used])
    if every_known and spent < budget["min"]:
        return None
    return {"itinerary": days}


def _feasible(places, budget):
    by_slot = {slot: [place for place in places if slot in place["allowedSlots"]] for slot in SLOTS}
    by_price = {slot: sorted(rows, key=lambda place: place["visitCostKrw"])
                for slot, rows in by_slot.items()}
    prices = {slot: [place["visitCostKrw"] for place in rows] for slot, rows in by_price.items()}
    open_periods = [slot for slot in SLOTS if by_slot[slot]]

    for count in range(len(open_periods), 0, -1):
        for periods in combinations(open_periods, count):
            *earlier, last = periods
            for prefix in product(*(by_slot[slot] for slot in earlier)):
                used = {place["id"] for place in prefix}
                if len(used) != len(prefix):
                    continue
                subtotal = sum(place["visitCostKrw"] for place in prefix)
                if subtotal > budget["max"]:
                    continue
                start = bisect_left(prices[last], budget["min"] - subtotal)
                # At most len(used) options can be ruled out by duplicate IDs.
                for final in by_price[last][start:start + len(used) + 1]:
                    if subtotal + final["visitCostKrw"] > budget["max"]:
                        break
                    if final["id"] not in used:
                        day = {"day": 1}
                        for slot, place in zip(periods, (*prefix, final)):
                            day[slot] = {"places": [{"poiId": place["id"]}]}
                        return {"itinerary": [day]}
    return None


# Course themes from the web form. Matching uses only catalog facts (place type, public-data
# category, name); a place that matches no fact is never presented as matching the theme.
THEMES = {"성지순례": "holy", "맛집투어": "food", "맛집": "food", "자연·힐링": "nature", "자연힐링": "nature",
          "자연": "nature", "힐링": "nature"}
FOOD_CATEGORIES = {"restaurant", "cafe"}
NATURE_WORDS = ("공원", "숲", "한강", "호수", "정원", "수목원", "해변", "해수욕장", "계곡", "둘레길",
                "오름", "폭포", "생태", "산책로", "저수지", "강변", "자연휴양림", "식물원", "등산로")
# Names of mountains, peaks, lakes, islands, capes and campsites outside the food categories
# (구담봉, 괴산호, 금당산, 비내섬, 간절곶). Small regions had 0~4 nature places without these.
NATURE_EXTRA_WORDS = ("곶", "캠핑장", "국립공원", "습지", "해안", "유원지", "휴양림", "바다", "전망대")
_NATURE_TOKEN = re.compile(r"^[가-힣]{1,4}(산|봉|호)$")
# Words that end like a mountain or lake but name a city, district or building (부산 자갈치 시장, 일산, 금호 아파트).
_NOT_NATURE_TOKENS = {"부산", "일산", "군산", "아산", "논산", "울산", "마산", "익산", "서산", "경산", "양산", "오산",
                      "금호", "증산", "천호", "모산"}

def _nature_name(name, sub_category):
    if any(word in name for word in NATURE_WORDS):
        return True
    if sub_category in FOOD_CATEGORIES:
        return False
    if any(word in name for word in NATURE_EXTRA_WORDS):
        return True
    for token in name.split():
        if token in _NOT_NATURE_TOKENS:
            continue
        if _NATURE_TOKEN.match(token) or ("섬" in token and not token.startswith("섬")):
            return True
    return False

def themes_of(purposes):
    return {THEMES[p.strip()] for p in purposes if isinstance(p, str) and p.strip() in THEMES}

def matches_theme(place, themes):
    if not themes:
        return True
    name = place.get("name", "") if isinstance(place.get("name"), str) else ""
    for theme in themes:
        if theme == "holy" and (place.get("placeType") == "HOLY" or place.get("artistEvidence")):
            return True
        if theme == "food" and place.get("subCategory") in FOOD_CATEGORIES:
            return True
        if theme == "nature" and _nature_name(name, place.get("subCategory")):
            return True
    return False

def themed(places, themes):
    return {k: v for k, v in places.items() if matches_theme(v, themes)}

def select_scope(req, catalog, need=MIN_VERIFIED_FOR_COURSE):
    """Returns (candidates, general, unverified). Verified places always come first;
    PENDING visit-hour places are added only after explicit consent.
    need is how many places the whole trip uses (3 per day): a themed scope smaller than that
    would leave a later day empty, so the full scope is kept and the theme only ranks places first."""
    from fastapi import HTTPException
    ack = req.acknowledgeUnverifiedConditions
    exact = candidates(req, catalog)
    if not exact and req.artistIds:
        general_candidates = candidates(req, catalog, general=True)
        if general_candidates:
            if not ack:
                raise HTTPException(422, {"code": "consent_required",
                    "message": "선택한 아티스트의 검증된 후보가 없습니다. 일반 코스 전환은 직접 동의해 주세요."})
            exact = general_candidates
            general = True
        else:
            general = False
    else:
        general = False
    themes = themes_of(req.purposes)
    exact_fit = themed(exact, themes)  # == exact when no theme was chosen
    if len(exact_fit) >= need:
        return exact_fit, general, False
    loose = candidates(req, catalog, general=general, unverified=True)
    if not loose and req.artistIds and not general:
        loose = candidates(req, catalog, general=True, unverified=True)
        general = bool(loose)
    loose_fit = themed(loose, themes)
    if len(loose_fit) <= len(exact_fit) and len(loose) <= len(exact):
        return exact, general, False
    if not ack:
        if exact:
            return exact, general, False
        raise HTTPException(422, {"code": "consent_required",
            "message": "영업시간·방문비를 아직 확인하지 않은 장소만 있어요. 확인 필요 장소로 코스를 받으려면 직접 동의해 주세요."})
    # A theme that can fill a course on its own keeps the course on theme.
    if len(loose_fit) >= need:
        return loose_fit, general, True
    return loose, general, True
