import os
from types import SimpleNamespace
from concurrent.futures import ThreadPoolExecutor
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from src.api.public_itinerary import router,ground_plan
from src.api.itinerary_budget import reserve_budget,record_usage


@pytest.fixture(autouse=True)
def course_signing_fixture(monkeypatch):
    monkeypatch.setenv('KRIDE_COURSE_SIGNING_KEY','unit-test-only-not-a-production-secret')


@pytest.mark.parametrize('raw', [None, [], {'itinerary':None}, {'itinerary':{}},
    {'itinerary':[None, {'morning':{'places':None}}]},
    {'itinerary':[{'morning':{'places':[{'poiId':[]},{'poiId':{}},None]}}]}])
def test_malformed_generated_values_never_escape_grounding(raw):
    result=ground_plan(raw, {})
    assert result['itinerary']==[]
    assert result['resolvedMarkerCount']==0


@pytest.mark.parametrize('field', ['artists','regions','purposes'])
def test_oversized_conditions_rejected_before_catalog_lookup(field):
    from src.api.public_itinerary import PublicItineraryRequest
    from pydantic import ValidationError
    with pytest.raises(ValidationError):PublicItineraryRequest(**{field:['x'*101]})


def test_fixed_evaluation_preserves_days_sources_and_marker_count():
    # Synthetic fixed catalog: regression evidence, not live recommendation quality.
    source={key:{'id':key,'name':key,'address':'서울','lat':37.5,'lon':127}
            for key in ('a','b','c')}
    raw={'itinerary':[
        {'morning':{'places':[{'poiId':'a'},{'poiId':'invented'}]},'evening':{'places':[{'poiId':'b'}]}},
        {'afternoon':{'places':[{'poiId':'a'},{'poiId':'c'}]}},
        {'morning':{'places':[{'poiId':'extra'}]}}]}
    result=ground_plan(raw,source,max_days=2)
    assert [d['day'] for d in result['itinerary']]==[1,2]
    assert [m['id'] for m in result['mapData']['markers']]==['a','b','c']
    assert result['resolvedMarkerCount']==3
    assert result['rejectedPlaceCount']==2

def test_grounding_discards_invented_and_duplicate_places_and_coordinates():
    source={'a':{'id':'a','name':'공개 장소','address':'서울','lat':37.5,'lon':127}}
    raw={'itinerary':[{'morning':{'places':[{'poiId':'a','name':'거짓 이름','lat':0},{'poiId':'fake'},{'poiId':'a'}]}}]}
    result=ground_plan(raw,source)
    assert result['resolvedMarkerCount']==1 and result['rejectedPlaceCount']==2
    assert result['mapData']['markers'][0]['name']=='공개 장소'
    assert result['mapData']['markers'][0]['lat']==37.5
    assert ground_plan(raw,{})['itinerary']==[]

def test_budget_is_persistent_and_atomic(tmp_path,monkeypatch):
    for key,value in {'ITINERARY_BUDGET_DB':str(tmp_path/'ledger.sqlite'),'ITINERARY_INPUT_USD_PER_M':'1','ITINERARY_OUTPUT_USD_PER_M':'1','ITINERARY_DAILY_USD':'0.003'}.items():monkeypatch.setenv(key,value)
    def reserve():
        try:return reserve_budget('7',1000,1000)
        except RuntimeError:return None
    with ThreadPoolExecutor(max_workers=2) as pool:results=list(pool.map(lambda _:reserve(),range(2)))
    successful=[r for r in results if r];assert len(successful)==1
    usage=record_usage(successful[0],SimpleNamespace(prompt_tokens=100,completion_tokens=100))
    assert usage['estimatedCostUsd']==.0002
    with pytest.raises(RuntimeError,match='exhausted'):reserve_budget('8',1000,1000)

def test_internal_auth_and_empty_result(monkeypatch):
    from src.api import public_itinerary as module
    app=FastAPI();app.include_router(router);client=TestClient(app)
    monkeypatch.setenv('KRIDE_INTERNAL_TOKEN','fixture-only')
    monkeypatch.setenv('KRIDE_AI_TEST_USERS','7')
    assert client.post('/api/public/itinerary',json={}).status_code==401
    monkeypatch.setattr(module,'generate_public',lambda *_:{'itinerary':[],'status':'empty_candidates'})
    r=client.post('/api/public/itinerary',json={'regions':['서울'],'visitDate':'2026-10-26'},headers={'X-Kride-Token':'fixture-only','X-Kride-User':'7'})
    assert r.status_code==200 and r.json()['status']=='empty_candidates'

def test_empty_candidates_never_load_paid_client(monkeypatch):
    from src.api import public_itinerary as module
    from src.api import rag_client
    monkeypatch.setattr(module,'public_catalog',lambda **_:{})
    monkeypatch.setattr(module,'search_public',lambda *_:[])
    monkeypatch.setattr(rag_client,'get_chroma',lambda:object())
    monkeypatch.delenv('GROQ_API_KEY',raising=False)
    assert module.generate_public(module.PublicItineraryRequest(visitDate='2026-10-26'),'7')['usage'] is None

def test_full_generation_rechecks_approval_and_records_usage(tmp_path,monkeypatch):
    monkeypatch.setenv('KRIDE_AI_MODEL','fixture-model')
    import groq
    from src.api import public_itinerary as module,rag_client
    from tests.test_recommendation_policy import place
    source={'a':place('a'),'b':place('b')}
    calls=iter([source,{'a':source['a']}])
    monkeypatch.setattr(module,'public_catalog',lambda **_:next(calls))
    monkeypatch.setattr(module,'search_public',lambda *_:list(source.values()))
    monkeypatch.setattr(rag_client,'get_chroma',lambda:object())
    response=SimpleNamespace(usage=SimpleNamespace(prompt_tokens=100,completion_tokens=50),choices=[SimpleNamespace(message=SimpleNamespace(content='{"itinerary":[{"morning":{"places":[{"poiId":"a"}]},"afternoon":{"places":[{"poiId":"b"}]},"evening":{"places":[{"poiId":"invented"}]}}]}'))])
    monkeypatch.setattr(groq,'Groq',lambda **_:SimpleNamespace(close=lambda:None,chat=SimpleNamespace(completions=SimpleNamespace(create=lambda **_:response))))
    for key,value in {'GROQ_API_KEY':'fixture','ITINERARY_BUDGET_DB':str(tmp_path/'usage.sqlite'),'ITINERARY_INPUT_USD_PER_M':'1','ITINERARY_OUTPUT_USD_PER_M':'1','ITINERARY_DAILY_USD':'1'}.items():monkeypatch.setenv(key,value)
    result=module.generate_public(module.PublicItineraryRequest(regions=['서울'],visitDate='2026-10-26'),'7')
    assert result['resolvedMarkerCount']==1 and result['rejectedPlaceCount']==2
    assert result['sourcePoiCount']==1 and result['usage']['inputTokens']==100

def test_cpu_entrypoint_exposes_only_selected_features():
    from src.api.cpu_app import app
    client=TestClient(app)
    assert client.post('/api/public/itinerary',json={}).status_code==401
    assert client.get('/api/users/7/route-history').status_code==404
    assert client.post('/jobs/celery/embed',json={'texts':['x']}).status_code==404

def test_reviewed_seoul_fallback_handles_free_route_and_tower_ceiling(monkeypatch):
    from datetime import datetime, timezone
    from src.api import public_itinerary as module, recommendation_policy as policy
    from src.api.public_search import curated_catalog

    now = datetime(2026, 11, 29, tzinfo=timezone.utc)

    class ReviewClock(datetime):
        @classmethod
        def now(cls, tz=None):
            return now.astimezone(tz)

    monkeypatch.setattr(policy, 'datetime', ReviewClock)
    monkeypatch.delenv('GROQ_API_KEY', raising=False)
    source = curated_catalog(now=now)
    monkeypatch.setattr(module, 'public_catalog', lambda **_: source)
    req = module.PublicItineraryRequest(regions=['서울'], visitDate='2026-11-29', budget={'min': 0, 'max': 0})

    result = module.generate_public(req, '7')
    assert result['generationSource'] == 'verified_fallback'
    assert result['visitCostTotalKrw'] == 0
    assert result['resolvedMarkerCount'] == 2
    assert result['usage'] is None
    assert result['courseContext']

    req.budget['max'] = 29000
    result = module.generate_public(req, '7')
    assert result['visitCostTotalKrw'] == 29000
    assert result['resolvedMarkerCount'] == 3
    assert all(marker['slot'] != 'morning' for marker in result['mapData']['markers']
               if marker['id'] == 'curated:seoul:100291')

    req.visitDate = '2026-11-30'
    req.budget['max'] = 28999
    assert module.generate_public(req, '7')['reasonCode'] == 'budget_no_combination'
    req.visitDate = '2027-01-01'
    assert module.generate_public(req, '7')['reasonCode'] == 'no_open_slot'


def test_feasible_place_outside_first_fifteen_is_available_to_generation(monkeypatch):
    from src.api import public_itinerary as module
    from tests.test_recommendation_policy import place

    source = {p['id']: p for p in [place(f'poi:{i:02}', cost=0) for i in range(1, 16)]}
    source['poi:16'] = place('poi:16', cost=29000)
    monkeypatch.setattr(module, 'public_catalog', lambda **_: source)
    req = module.PublicItineraryRequest(regions=['서울'], visitDate='2026-11-29', budget={'min': 29000, 'max': 29000})

    def generated(_identity, _system, prompt):
        import json
        assert 'poi:16' in {p['poiId'] for p in json.loads(prompt)['candidates']}
        return {}, None

    monkeypatch.setattr(module, '_model_course', generated)
    result = module.generate_public(req, '7')
    assert result['visitCostTotalKrw'] == 29000
    assert result['generationSource'] == 'verified_fallback'


def test_model_transport_failure_keeps_reserved_usage_and_uses_verified_plan(monkeypatch):
    import groq
    from httpx import Request
    from src.api import public_itinerary as module
    from tests.test_recommendation_policy import place

    monkeypatch.setattr(module, 'public_catalog', lambda **_: {'poi:1': place()})
    monkeypatch.setenv('GROQ_API_KEY', 'fixture')
    monkeypatch.setenv('KRIDE_AI_MODEL', 'fixture-model')
    reserve, calls, close = [], [], []
    monkeypatch.setattr(module, 'reserve_budget', lambda *args: reserve.append(args))

    def unavailable(**kwargs):
        calls.append(kwargs)
        raise groq.APIError('fixture unavailable', Request('POST', 'https://example.test'), body=None)

    monkeypatch.setattr(groq, 'Groq', lambda **kwargs: SimpleNamespace(
        close=lambda: close.append(True),
        chat=SimpleNamespace(completions=SimpleNamespace(create=unavailable)),
    ))
    req = module.PublicItineraryRequest(regions=['서울'], visitDate='2026-11-29')
    result = module.generate_public(req, '7')
    assert result['visitCostTotalKrw'] == 10000
    assert result['generationSource'] == 'verified_fallback'
    assert result['usage'] is None
    assert len(reserve) == len(calls) == len(close) == 1


def test_course_shows_ai_and_rule_reasons(monkeypatch):
    """추천 이유: 규칙 이유는 늘 붙고, AI 설명은 모델이 준 글만 한 줄로 다듬어 붙인다."""
    from src.api import public_itinerary as module
    import src.api.recommendation_policy as policy
    hours = {str(d): [[540, 1200]] for d in range(7)}
    place = {"id": "poi:9", "name": "식당", "address": "서울 중구", "lat": 37.5, "lon": 127.0, "artist": "",
             "visibility": "PUBLIC", "visitStatus": "unverified", "sourceUrl": "https://www.data.go.kr/x",
             "openingHours": {"status": "unverified", "sourceUrl": "https://www.data.go.kr/x", "weekly": hours, "dateOverrides": {}},
             "cost": {"status": "unknown"}, "artistEvidence": [], "placeType": "HOLY", "subCategory": "restaurant", "mediaTitle": "드라마A"}
    catalog = {"poi:9": place, **{f"poi:{i}": {**place, "id": f"poi:{i}", "name": f"식당{i}"} for i in (10, 11)}}
    monkeypatch.setattr(module, 'public_catalog', lambda **_: catalog)
    monkeypatch.setattr(module, 'validate_signing_configuration', lambda: None)
    monkeypatch.setattr(module, 'issue_context', lambda *a, **k: {})
    raw = {"itinerary": [{"day": 1, "morning": {"places": [{"poiId": "poi:9", "why": "드라마A 촬영지 식당이라\n<b>골랐어요</b>"}]}}],
           "summary": "맛집 테마에 맞춰 오전에 촬영지 식당을 넣었어요."}
    monkeypatch.setattr(module, '_model_course', lambda *a: (raw, None))
    req = module.PublicItineraryRequest(artists=[], artistIds=[], regions=['서울'], purposes=['맛집투어'],
        visitDate='2026-11-29', budget={'min': 0, 'max': 30000}, acknowledgeUnverifiedConditions=True)
    result = module.generate_public(req, '7')
    item = result['itinerary'][0]['morning']['places'][0]
    assert item['aiReason'] == '드라마A 촬영지 식당이라 b 골랐어요 /b'
    assert '<' not in item['aiReason'] and '\n' not in item['aiReason']
    assert '맛집' in item['selectionReason'] and '「드라마A」 촬영지' in item['selectionReason'] and '오전' in item['selectionReason']
    assert result['aiSummary'].startswith('맛집 테마')


def _trip_catalog(address, count, closed_weekday=None):
    hours = {str(d): ([] if d == closed_weekday else [[540, 1200]]) for d in range(7)}
    base = {"lat": 35.1, "lon": 129.0, "artist": "", "visibility": "PUBLIC", "visitStatus": "unverified",
            "sourceUrl": "https://www.data.go.kr/x", "cost": {"status": "unknown"}, "artistEvidence": [],
            "placeType": "HOLY", "subCategory": "restaurant",
            "openingHours": {"status": "unverified", "sourceUrl": "https://www.data.go.kr/x", "weekly": hours, "dateOverrides": {}}}
    return {f"poi:{i}": {**base, "id": f"poi:{i}", "name": f"장소{i}", "address": address} for i in range(count)}


def _patch_trip(monkeypatch, catalog, raw):
    from src.api import public_itinerary as module
    monkeypatch.setattr(module, 'public_catalog', lambda **_: catalog)
    monkeypatch.setattr(module, 'validate_signing_configuration', lambda: None)
    monkeypatch.setattr(module, 'issue_context', lambda *a, **k: {})
    monkeypatch.setattr(module, '_model_course', lambda *a: (raw, None))
    return module


def test_overnight_trip_in_busan_plans_two_days_without_repeating_places(monkeypatch):
    """1박2일: 이틀 치 코스를 짜고, 장소는 날마다 겹치지 않는다(부산)."""
    catalog = {**_trip_catalog("부산 해운대구", 8), "seoul": {**_trip_catalog("서울 중구", 1)["poi:0"], "id": "seoul"}}
    raw = {"itinerary": [
        {"day": 1, "morning": {"places": [{"poiId": "poi:0"}]}, "afternoon": {"places": [{"poiId": "poi:1"}]}, "evening": {"places": [{"poiId": "poi:2"}]}},
        {"day": 2, "morning": {"places": [{"poiId": "poi:0"}, {"poiId": "poi:3"}]}, "afternoon": {"places": [{"poiId": "seoul"}]}, "evening": {"places": [{"poiId": "poi:4"}]}}],
        "summary": "부산 이틀 코스"}
    module = _patch_trip(monkeypatch, catalog, raw)
    req = module.PublicItineraryRequest(regions=['부산'], purposes=['맛집투어'], duration='1박2일',
        visitDate='2026-11-29', budget={'min': 0, 'max': 30000}, acknowledgeUnverifiedConditions=True)
    result = module.generate_public(req, '7')
    assert [d['day'] for d in result['itinerary']] == [1, 2]
    ids = [m['id'] for m in result['mapData']['markers']]
    assert len(ids) == len(set(ids)) and 'seoul' not in ids
    assert all(m['day'] in (1, 2) for m in result['mapData']['markers'])
    assert result['generationSource'] == 'ai'


def test_overnight_trip_rebuilds_a_missing_day_and_respects_next_day_hours(monkeypatch):
    """모델이 둘째 날을 빼먹으면 장소 자료로 이틀을 다시 짠다. 둘째 날 쉬는 곳은 둘째 날에 넣지 않는다(제주)."""
    catalog = _trip_catalog("제주특별자치도 제주시", 6)
    # 2026-11-30 은 월요일(weekday 0): poi:5 는 그날 쉰다.
    catalog["poi:5"]["openingHours"] = {**catalog["poi:5"]["openingHours"],
        "weekly": {str(d): ([] if d == 0 else [[540, 1200]]) for d in range(7)}}
    raw = {"itinerary": [{"day": 1, "morning": {"places": [{"poiId": "poi:0"}]}}]}
    module = _patch_trip(monkeypatch, catalog, raw)
    req = module.PublicItineraryRequest(regions=['제주'], purposes=['맛집투어'], duration='1박2일',
        visitDate='2026-11-29', budget={'min': 0, 'max': 30000}, acknowledgeUnverifiedConditions=True)
    result = module.generate_public(req, '7')
    assert [d['day'] for d in result['itinerary']] == [1, 2]
    assert result['generationSource'] == 'verified_fallback'
    day2 = [m['id'] for m in result['mapData']['markers'] if m['day'] == 2]
    assert day2 and 'poi:5' not in day2
    ids = [m['id'] for m in result['mapData']['markers']]
    assert len(ids) == len(set(ids))


def test_province_course_matches_full_province_name_and_skips_lookalike_addresses(monkeypatch):
    """충북을 고르면 '충청북도' 주소 장소로 코스를 짜고, 이름만 비슷한 다른 지역 장소는 쓰지 않는다."""
    catalog = {**_trip_catalog("충청북도 청주시 상당구", 4),
               "seoul": {**_trip_catalog("서울특별시 중구 충북로", 1)["poi:0"], "id": "seoul"}}
    raw = {"itinerary": [{"day": 1, "morning": {"places": [{"poiId": "poi:0"}]},
        "afternoon": {"places": [{"poiId": "seoul"}]}, "evening": {"places": [{"poiId": "poi:1"}]}}]}
    module = _patch_trip(monkeypatch, catalog, raw)
    req = module.PublicItineraryRequest(regions=['충북'], purposes=['맛집투어'], duration='당일치기',
        visitDate='2026-11-29', budget={'min': 0, 'max': 30000}, acknowledgeUnverifiedConditions=True)
    result = module.generate_public(req, '7')
    ids = [m['id'] for m in result['mapData']['markers']]
    assert ids and 'seoul' not in ids
    assert all(i.startswith('poi:') for i in ids)
