"""What travellers did at a recommended place, read back into recommendations and chat.

Spring counts the trip records (trip_stop: VISITED / SKIPPED / REPLACED) per place and only
returns a number once at least MIN_TRAVELLERS different people stand behind it. No memo, trip
or user reference ever reaches this service. The numbers are travellers' records, not official
facts: they order places and add a sentence, and never change hours, prices or artist links.
"""
import logging
import os
import re
import time

import httpx

log = logging.getLogger(__name__)
MIN_TRAVELLERS = 3
TTL_SECONDS = 600
FIELDS = ('visited', 'skipped', 'closed')
_cache = {'base': None, 'at': 0.0, 'rows': {}}


def reset_cache():
    _cache.update(base=None, at=0.0, rows={})


def _count(value):
    """Fewer than MIN_TRAVELLERS people is reported as nothing, even if an upstream forgets to."""
    return value if type(value) is int and value >= MIN_TRAVELLERS else 0


def _parse(feed):
    rows = {}
    for row in feed:
        if not isinstance(row, dict):
            continue
        counts = {k: _count(row.get(k)) for k in FIELDS}
        if not any(counts.values()):
            continue
        identity, content = row.get('id'), row.get('contentId')
        if isinstance(identity, str) and re.fullmatch(r'(?:poi|curated:seoul):[1-9][0-9]*', identity):
            rows[identity] = counts
        # The same place is listed as tour:<contentId> by the general catalog.
        if isinstance(content, str) and content.strip():
            rows['tour:' + content] = counts
    return rows


def load_outcomes(base, now=None):
    now = time.monotonic() if now is None else now
    if _cache['base'] == base and now - _cache['at'] < TTL_SECONDS:
        return _cache['rows']
    rows = {}
    try:
        response = httpx.get(base + '/api/v1/tour/recommendation-catalog/outcomes', timeout=3)
        response.raise_for_status()
        feed = response.json().get('data')
        if not isinstance(feed, list):
            raise ValueError('invalid_outcomes')
        rows = _parse(feed)
    except (httpx.HTTPError, ValueError, TypeError, AttributeError):
        # An older Spring has no such feed. Courses work as before, without traveller counts.
        log.warning('Traveller outcomes unavailable; recommending without them')
    # A failure is remembered too, so an optional signal cannot slow every request down.
    _cache.update(base=base, at=now, rows=rows)
    return rows


def with_outcomes(places):
    """Attach the counts to a list of places. Kept apart from public_catalog(), which holds facts only."""
    base = os.environ.get('KRIDE_PUBLIC_CATALOG_URL', '').rstrip('/')
    outcomes = load_outcomes(base) if base else {}
    return [{**p, 'travellerOutcomes': outcomes[p['id']]} if p.get('id') in outcomes else p for p in places]


def catalog_with_outcomes(catalog):
    return dict(zip(catalog, with_outcomes(catalog.values())))


def outcomes_of(place):
    value = place.get('travellerOutcomes')
    return value if isinstance(value, dict) else {}


def outcome_rank(place):
    """0 = travellers went, 1 = nothing known (or mixed), 2 = found closed or mostly skipped.

    "Nothing known" stays in the middle: a place nobody recorded is not a bad place.
    """
    seen = outcomes_of(place)
    visited, skipped, closed = (seen.get(k, 0) for k in FIELDS)
    if closed or skipped > visited:
        return 2
    return 0 if visited >= 2 * skipped and visited else 1


def outcome_reasons(place):
    seen = outcomes_of(place)
    parts = []
    if seen.get('visited'):
        parts.append(f"여행 기록에서 {seen['visited']}명이 다녀온 곳")
    if seen.get('closed'):
        parts.append(f"최근 {seen['closed']}명이 문이 닫혔다고 기록해 가기 전 확인 필요")
    return parts


CHAT_NOTE = ('\ntravellerOutcomes are anonymous counts from this service\'s own trip records (visited = went there, '
             'skipped = left it out, closed = found it closed in the last 90 days). They are not official facts. You may '
             'cite them as travellers\' records with the number. If closed is above 0, advise checking the opening '
             'hours before going. When a place has no travellerOutcomes, say there are not enough records yet; '
             'never guess a number.')
