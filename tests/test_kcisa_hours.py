import sys
import unittest
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts/visit_policy"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src/api"))
from kcisa_hours import build_policy  # noqa: E402
from recommendation_policy import valid_intervals  # noqa: E402

START = date(2026, 12, 1)


class KcisaHoursTest(unittest.TestCase):
    def test_daily(self):
        p = build_policy("매일 09시 - 21시", "정보없음", "연중무휴", START)
        self.assertEqual(p["weekly"], {str(d): [[540, 1260]] for d in range(7)})
        self.assertEqual(p["dateOverrides"], {})

    def test_split_days_break_and_rest(self):
        p = build_policy("평일 11시 30분 - 22시, 토 12시 - 21시", "평일만 15시 - 17시", "일요일", START)
        self.assertEqual(p["weekly"]["0"], [[690, 900], [1020, 1320]])
        self.assertEqual(p["weekly"]["5"], [[720, 1260]])
        self.assertEqual(p["weekly"]["6"], [])

    def test_overnight_splits_to_next_day(self):
        p = build_policy("화-일 18시 - (익일) 02시", "정보없음", "월요일", START)
        self.assertEqual(p["weekly"]["0"], [])
        self.assertEqual(p["weekly"]["1"], [[1080, 1440]])
        self.assertEqual(p["weekly"]["2"], [[0, 120], [1080, 1440]])

    def test_nth_weekday_rest_becomes_dates(self):
        p = build_policy("매일 11시 - 20시", "정보없음", "1, 3번째 일요일, 명절", START, months=1)
        self.assertEqual(sorted(p["dateOverrides"]), ["2026-12-06", "2026-12-20"])
        self.assertTrue(p["notes"])

    def test_unreadable_is_skipped(self):
        for oper in ("정보없음", "매일 입실 15시, 퇴실 11시", "하절기 매일 09시 - 18시, 동절기 매일 09시 - 17시",
                     "공연별 상이", "임시휴업"):
            self.assertIsNone(build_policy(oper, "정보없음", "연중무휴", START), oper)

    def test_output_matches_course_checker(self):
        p = build_policy("월,수-금 10시 - 19시, 주말 09시 - (익일) 01시", "12시 - 13시", "화요일", START)
        self.assertTrue(all(valid_intervals(v) for v in p["weekly"].values()))


if __name__ == "__main__":
    unittest.main()
