"""Course regions are matched on the address's 시·도 word, so every region on the course screen finds
its own places and never another region's (서울 세종대로 is not 세종, 경기도 광주시 is not 광주)."""
import re
from pathlib import Path

import pytest

from src.api.graphrag_client import _REGION_ALIASES
from src.api.recommendation_policy import in_regions

ROOT = Path(__file__).resolve().parents[1]
SEED = ROOT / "subproject/SDUI/SDUI-server/src/main/resources/db/migration/V90__holy_poi_nationwide_seed.sql"
REGIONS = ["서울", "부산", "제주", "경기", "인천", "강원", "충북", "충남", "전북", "전남",
           "경북", "경남", "대구", "광주", "대전", "울산", "세종"]


@pytest.mark.parametrize("address,region,expected", [
    ("충청북도 청주시 상당구 상당로 1", "충북", True),
    ("전북특별자치도 전주시 완산구", "전북", True),
    ("전라북도 군산시 월명로", "전북", True),
    ("강원특별자치도 춘천시", "강원", True),
    ("강원도 강릉시", "강원", True),
    ("제주특별자치도 서귀포시", "제주", True),
    ("서울특별시 종로구 세종대로 175", "세종", False),
    ("경기도 광주시 경안로 1", "광주", False),
    ("경기도 광주시 경안로 1", "경기", True),
    ("부산광역시 해운대구", "부산광역시", True),
    ("", "서울", False),
])
def test_region_is_the_first_word_of_the_address(address, region, expected):
    assert in_regions(address, [region]) is expected


def test_no_region_means_every_address():
    assert in_regions("어디든", [])


def _seed_addresses():
    pattern = re.compile(r"^\('kride-media-\d+', '[A-Z_]+', '[A-Z]+', '(?:[^']|'')*', '((?:[^']|'')*)'")
    return [m.group(1) for line in SEED.read_text(encoding="utf-8").splitlines() if (m := pattern.match(line))]


def test_every_course_region_finds_its_own_places_in_the_nationwide_seed():
    addresses = _seed_addresses()
    assert len(addresses) > 9000
    assert set(REGIONS) <= set(_REGION_ALIASES)
    counts = {region: sum(in_regions(a, [region]) for a in addresses) for region in REGIONS}
    assert all(count > 0 for count in counts.values()), counts
    # 6 provinces used to find nothing because addresses spell out 충청북도·전라남도…
    assert min(counts[r] for r in ["충북", "충남", "전북", "전남", "경북", "경남"]) > 150
    # No address belongs to two regions.
    assert all(sum(in_regions(a, [r]) for r in REGIONS) <= 1 for a in addresses)
