"""Admission policy tests without HTTP transport or an event-loop socket."""
from unittest.mock import Mock
import pytest
from fastapi import HTTPException
from pydantic import ValidationError
from src.api import public_itinerary as module

BODY = {'duration': '당일치기', 'regions': ['서울'], 'artists': ['BTS'], 'artistIds': [1], 'visitDate': '2026-10-26', 'budget': {'min': 30000, 'max': 200000}, 'responseLocale': 'ja'}


@pytest.mark.parametrize('consent', [False, None])
def test_verified_course_does_not_precheck_or_enable_general_consent(monkeypatch, consent):
    class Admitted(Exception): pass
    async def admission(): raise Admitted()
    monkeypatch.setattr(module.ai_runtime, 'authenticate', Mock())
    monkeypatch.setattr(module.ai_runtime, 'acquire_slot', admission)
    request=module.PublicItineraryRequest(**BODY, **({'acknowledgeUnverifiedConditions':consent} if consent is not None else {}))
    with pytest.raises(Admitted):
        module.itinerary(request,'fixture','7').send(None)
    assert request.acknowledgeUnverifiedConditions is False


@pytest.mark.parametrize('change', [{'regions': []}, {'regions': ['서울', '제주']}])
def test_unsupported_policy_precedes_generation(monkeypatch, change):
    monkeypatch.setattr(module.ai_runtime, 'authenticate', Mock())
    request = module.PublicItineraryRequest(**{**BODY, **change, 'acknowledgeUnverifiedConditions': True})
    with pytest.raises(HTTPException) as error:
        module.itinerary(request, 'fixture', '7').send(None)
    assert error.value.status_code == 422
    assert error.value.detail['code'] == 'unsupported_conditions'


@pytest.mark.parametrize('consent', ['true', 1, 'false'])
def test_consent_is_a_strict_boolean(consent):
    with pytest.raises(ValidationError):
        module.PublicItineraryRequest(**BODY, acknowledgeUnverifiedConditions=consent)


def test_explicit_consent_reaches_admission_with_conditions_intact(monkeypatch):
    class Admitted(Exception):
        pass
    async def admission():
        raise Admitted()
    monkeypatch.setattr(module.ai_runtime, 'authenticate', Mock())
    monkeypatch.setattr(module.ai_runtime, 'acquire_slot', admission)
    body = {**BODY, 'acknowledgeUnverifiedConditions': True}
    request = module.PublicItineraryRequest(**body)
    with pytest.raises(Admitted):
        module.itinerary(request, 'fixture', '7').send(None)
    assert request.model_dump() == {**body, 'purposes': []}


@pytest.mark.parametrize('text', ['themeMatch가 true이며, 아침에 무료로 관람합니다.', '조건이 true이며 무료예요', 'poiId poi:1 을 골랐습니다', 'sceneNote 기준'])
def test_ai_explanation_with_field_names_is_dropped(text):
    # Shown to travellers as "AI 설명"; the rule-based reason still explains the pick.
    assert module._ai_text(text, 80) is None


def test_ai_explanation_in_plain_korean_is_kept():
    assert module._ai_text('아침 일찍 무료로 볼 수 있는 박물관이에요.', 80) == '아침 일찍 무료로 볼 수 있는 박물관이에요.'
