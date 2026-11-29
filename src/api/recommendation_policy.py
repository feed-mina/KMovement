"""Eligibility is checked against current DB facts, never names or generated claims."""
from datetime import date, datetime, timezone
from urllib.parse import urlparse

SLOTS = {"morning": (540, 570), "afternoon": (780, 810), "evening": (1080, 1110)}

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
        weekday = str(date.fromisoformat(visit_date).weekday())  # Monday=0, KST visit date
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

def candidates(req, catalog, general=False, now=None, unverified=False):
    """unverified=True also admits PENDING visit-hour places (consent required by the caller)."""
    admitted = {}
    for identity, p in catalog.items():
        if not isinstance(p, dict) or p.get("visibility") != "PUBLIC" or p.get("id") != identity:
            continue
        if req.regions and not any(r in p.get("address","") for r in req.regions):
            continue
        pending = p.get("visitStatus") == "unverified"
        if pending and not unverified:
            continue
        if pending:
            usable, amount = unverified_cost(p)
            if not usable or (amount is not None and amount > req.budget["max"]):
                continue
        else:
            amount = cost_amount(p, now)
            if amount is None or amount > req.budget["max"]:
                continue
        slots = open_slots(p, req.visitDate, now, allow_unverified=pending)
        evidence = verified_relations(p, req.artistIds, now)
        if not slots:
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

def select_scope(req, catalog):
    """Returns (candidates, general, unverified). Verified places always come first;
    PENDING visit-hour places are added only after explicit consent."""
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
    if len(exact) >= MIN_VERIFIED_FOR_COURSE:
        return exact, general, False
    loose = candidates(req, catalog, general=general, unverified=True)
    if not loose and req.artistIds and not general:
        loose = candidates(req, catalog, general=True, unverified=True)
        general = bool(loose)
    if len(loose) <= len(exact):
        return exact, general, False
    if not ack:
        if exact:
            return exact, general, False
        raise HTTPException(422, {"code": "consent_required",
            "message": "영업시간·방문비를 아직 확인하지 않은 장소만 있어요. 확인 필요 장소로 코스를 받으려면 직접 동의해 주세요."})
    return loose, general, True
