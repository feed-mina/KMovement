# -*- coding: utf-8 -*-
"""한국문화정보원 미디어콘텐츠 영상 촬영지 데이터(data.go.kr 15111405)의 영업시간 글 → poi_visit_policy 형식.

poi_visit_policy.weekly_hours 형식(V125, src/api/recommendation_policy.py 와 같음):
  {"0": [[분, 분], ...], ..., "6": [...]}   0=월요일 … 6=일요일, 분은 0~1440, [] = 휴무.
  자정 넘김은 다음 요일로 나눈다.

읽을 수 없는 글(계절별·공연별·숙소 입실 등)은 None 을 돌려준다. 추측해서 채우지 않는다.
"""
from __future__ import annotations

import calendar
import re
from datetime import date

DAYS = "월화수목금토일"
DAY_RE = r"[월화수목금토일]"
TIME_RE = r"(\d{1,2})시(?:\s*(\d{1,2})분)?"
RANGE_RE = re.compile(rf"{TIME_RE}\s*-\s*(\(익일\)\s*)?{TIME_RE}")


def _minutes(h: str, m: str | None) -> int:
    return int(h) * 60 + int(m or 0)


def parse_days(spec: str) -> set[int] | None:
    """'매일','평일','주말','월-토','월,수-금','월-화, 목-금','토' → 요일 번호 집합."""
    spec = spec.replace(" ", "")
    if spec == "매일":
        return set(range(7))
    out: set[int] = set()
    for part in spec.split(","):
        if part == "평일":
            out |= {0, 1, 2, 3, 4}
        elif part == "주말":
            out |= {5, 6}
        elif re.fullmatch(rf"{DAY_RE}-{DAY_RE}", part):
            a, b = DAYS.index(part[0]), DAYS.index(part[2])
            i = a
            while True:
                out.add(i)
                if i == b:
                    break
                i = (i + 1) % 7
        elif re.fullmatch(DAY_RE + "(요일)?", part):
            out.add(DAYS.index(part[0]))
        else:
            return None
    return out or None


def _add(weekly: dict[int, list[list[int]]], day: int, start: int, end: int) -> None:
    if end > 1440:  # 익일 → 오늘 끝까지 + 다음 날 0시부터
        weekly[day].append([start, 1440])
        weekly[(day + 1) % 7].append([0, end - 1440])
    else:
        weekly[day].append([start, end])


def _merge(intervals: list[list[int]]) -> list[list[int]]:
    out: list[list[int]] = []
    for a, b in sorted(intervals):
        if a >= b:
            continue
        if out and a <= out[-1][1]:
            out[-1][1] = max(out[-1][1], b)
        else:
            out.append([a, b])
    return out


def parse_open(text: str) -> dict[int, list[list[int]]] | None:
    t = (text or "").strip()
    if not t or t == "정보없음" or any(w in t for w in ("하절기", "동절기", "입실", "상이", "임시휴업", "예약")):
        return None
    weekly: dict[int, list[list[int]]] = {d: [] for d in range(7)}
    # "평일 09시 - 18시, 주말 10시 - 20시" / "월-화, 목-금 11시 - 21시, 주말 ..." 를 구간 단위로 자른다.
    pos = 0
    found = False
    for m in RANGE_RE.finditer(t):
        days = parse_days(t[pos:m.start()].strip(" ,"))
        if days is None:
            return None
        start = _minutes(m.group(1), m.group(2))
        end = _minutes(m.group(4), m.group(5))
        if m.group(3) or end <= start:
            end += 1440
        if not (0 <= start < 1440 and start < end <= 2880):
            return None
        for d in days:
            _add(weekly, d, start, end)
        pos = m.end()
        found = True
    if not found or t[pos:].strip(" ,"):
        return None
    return {d: _merge(v) for d, v in weekly.items()}


def parse_break(text: str) -> dict[int, list[list[int]]] | None:
    """브레이크타임. '정보없음' → {} (없음으로 본다). 읽지 못하면 None."""
    t = (text or "").strip()
    if not t or t == "정보없음":
        return {}
    t = re.sub(r"(평일|주말|토요일|화요일)만", r"\1", t)
    if not re.match(r"\d", t):
        return parse_open(t)
    m = RANGE_RE.fullmatch(t.replace("T-T", "T - T"))
    if not m:
        return None
    s, e = _minutes(m.group(1), m.group(2)), _minutes(m.group(4), m.group(5))
    return {d: [[s, e]] for d in range(7)} if s < e else None


def subtract(weekly, brk):
    out = {}
    for d, ivs in weekly.items():
        cur = ivs
        for bs, be in brk.get(d, []):
            nxt = []
            for a, b in cur:
                if be <= a or bs >= b:
                    nxt.append([a, b])
                    continue
                if a < bs:
                    nxt.append([a, bs])
                if be < b:
                    nxt.append([be, b])
            cur = nxt
        out[d] = cur
    return out


NTH_RE = re.compile(r"^((?:\d,\s*)*\d)번째\s*([월화수목금토일])요일$")


def parse_rest(text: str, start: date, months: int):
    """휴무일 → (매주 쉬는 요일 집합, 날짜별 휴무 목록). 읽지 못하면 None.
    명절·공휴일은 날짜를 알 수 없어 건너뛰고 note 로 남긴다."""
    t = (text or "").strip()
    rest: set[int] = set()
    dates: list[str] = []
    notes: list[str] = []
    if t in ("연중무휴", ""):
        return rest, dates, notes
    if t == "정보없음":
        notes.append("휴무일 정보 없음")
        return rest, dates, notes
    holiday = re.match(r"^(.+?)\(공휴일인 경우 정상영업.*\)$", t)
    if holiday:
        notes.append("공휴일이면 정상 영업(날짜 미반영)")
        t = holiday.group(1)
    for part in [p.strip() for p in re.split(r",(?!\s*\d)\s*", t) if p.strip()]:
        if part in ("명절", "명절(당일)", "명절(전날,당일)", "공휴일", "1월1일"):
            notes.append(f"{part} 휴무(날짜 미반영)")
            continue
        m = NTH_RE.match(part)
        if m:
            nths = [int(x) for x in re.findall(r"\d", m.group(1))]
            wd = DAYS.index(m.group(2))
            y, mo = start.year, start.month
            for _ in range(months):
                weeks = [d for d in calendar.Calendar().itermonthdates(y, mo) if d.month == mo and d.weekday() == wd]
                for n in nths:
                    if n <= len(weeks) and weeks[n - 1] >= start:
                        dates.append(weeks[n - 1].isoformat())
                mo += 1
                if mo == 13:
                    y, mo = y + 1, 1
            continue
        days = parse_days(part)
        if days is None:
            return None
        rest |= days
    return rest, dates, notes


def build_policy(oper: str, brk: str, rest_text: str, start: date, months: int = 12):
    weekly = parse_open(oper)
    if weekly is None:
        return None
    b = parse_break(brk)
    if b is None:
        return None
    rest = parse_rest(rest_text, start, months)
    if rest is None:
        return None
    rest_days, rest_dates, notes = rest
    weekly = subtract(weekly, b)
    for d in rest_days:
        weekly[d] = []
    if not any(weekly.values()):
        return None
    return {
        "weekly": {str(d): weekly[d] for d in range(7)},
        "dateOverrides": {d: [] for d in sorted(set(rest_dates))},
        "notes": notes,
    }
