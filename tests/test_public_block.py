"""사진 → 블록: 실제 모델은 부르지 않는다. 검사 · 하루 횟수 · 거절 · 비용 한도 약속을 본다."""
import asyncio
import base64
import json
import sqlite3
from io import BytesIO
from types import SimpleNamespace as NS

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from PIL import Image

from src.api import ai_runtime, public_block as api

HEADERS = {'X-Kride-Token': 'fixture', 'X-Kride-User': '7'}


def photo(size=(640, 480), fmt='JPEG', exif=False) -> str:
    image = Image.new('RGB', size, (200, 120, 40))
    out = BytesIO()
    if exif:
        data = Image.Exif()
        data[0x010F] = 'secret-camera'
        image.save(out, format=fmt, exif=data)
    else:
        image.save(out, format=fmt)
    return base64.b64encode(out.getvalue()).decode()


def good_answer():
    rows = ['.' * 16] * 4 + ['....00000000....'] * 4 + ['...1111111111...'] * 8
    depth = ['.' * 16] * 4 + ['....22222222....'] * 4 + ['...4444444444...'] * 8
    return {'name': '작은 집', 'palette': ['#AA3322', '#ddccbb'], 'rows': rows, 'depth': depth}


@pytest.fixture
def setup(tmp_path, monkeypatch):
    for key, value in {'GROQ_API_KEY': 'fixture', 'KRIDE_INTERNAL_TOKEN': 'fixture', 'KRIDE_AI_TEST_USERS': '7,8',
                       'KRIDE_BLOCK_VISION_MODEL': 'fixture-vision', 'ITINERARY_INPUT_USD_PER_M': '1',
                       'ITINERARY_OUTPUT_USD_PER_M': '1', 'ITINERARY_DAILY_USD': '1',
                       'ITINERARY_BUDGET_DB': str(tmp_path / 'budget.sqlite')}.items():
        monkeypatch.setenv(key, value)
    monkeypatch.delenv('BLOCK_PHOTO_DAILY_LIMIT', raising=False)
    monkeypatch.setattr(ai_runtime, 'slots', asyncio.Semaphore(2))
    app = FastAPI()
    app.include_router(api.router)
    return TestClient(app), tmp_path / 'budget.sqlite'


def provider(monkeypatch, answer=None, raw=None, fail=False, usage=True):
    """모델 답을 정한다. 불린 내용은 calls 에 쌓인다."""
    import groq
    calls = []

    def create(**kw):
        calls.append(kw)
        if fail:
            raise groq.APIError('down', NS(method='POST', url='https://example.test'), body=None)
        content = raw if raw is not None else json.dumps(answer if answer is not None else good_answer())
        return NS(choices=[NS(message=NS(content=content))], usage=NS(prompt_tokens=900, completion_tokens=300) if usage else None)

    monkeypatch.setattr(groq, 'Groq', lambda **kw: NS(close=lambda: None, chat=NS(completions=NS(create=create))))
    return calls


def turns(db):
    with sqlite3.connect(db) as con:
        return con.execute('SELECT count(*) FROM block_photo_calls').fetchone()[0]


def test_makes_a_block_the_web_can_draw(setup, monkeypatch):
    client, db = setup
    calls = provider(monkeypatch)
    res = client.post('/api/public/block-from-photo', json={'image': photo()}, headers=HEADERS)
    assert res.status_code == 200
    body = res.json()
    assert body['remainingToday'] == 2 and body['dailyLimit'] == 3
    block = body['block']
    assert block['id'] == 'photo' and block['name'] == '작은 집'
    assert block['size'] == [16, 16, 4] and block['palette'] == ['#aa3322', '#ddccbb']
    # 지붕 8칸 x 4줄 x 두께 2 + 몸통 10칸 x 8줄 x 두께 4
    assert len(block['voxels']) == 8 * 4 * 2 + 10 * 8 * 4
    assert all(0 <= x < 16 and 0 <= y < 16 and 0 <= z < 4 and c in (0, 1) for x, y, z, c in block['voxels'])
    # 얇은 지붕은 가운데에 놓인다 (두께 4 가운데 z=1,2), 맨 아랫줄이 y=0
    assert {z for x, y, z, c in block['voxels'] if c == 0} == {1, 2}
    assert min(y for x, y, z, c in block['voxels']) == 0
    assert turns(db) == 1
    sent = calls[0]
    assert sent['model'] == 'fixture-vision' and sent['response_format'] == {'type': 'json_object'}
    assert sent['messages'][1]['content'][1]['image_url']['url'].startswith('data:image/jpeg;base64,')


def test_photo_is_redrawn_small_without_extra_info(setup, monkeypatch):
    client, _ = setup
    calls = provider(monkeypatch)
    assert client.post('/api/public/block-from-photo', json={'image': photo((1600, 900), 'PNG')}, headers=HEADERS).status_code == 200
    url = calls[0]['messages'][1]['content'][1]['image_url']['url']
    image = Image.open(BytesIO(base64.b64decode(url.split(',', 1)[1])))
    assert image.format == 'JPEG' and max(image.size) == 512
    redrawn = Image.open(BytesIO(base64.b64decode(api.prepare_image(photo(exif=True)))))
    assert not redrawn.getexif()


@pytest.mark.parametrize('image', ['not-base64!' * 20, base64.b64encode(b'x' * 200).decode(), ''])
def test_rejects_things_that_are_not_photos(setup, monkeypatch, image):
    client, db = setup
    calls = provider(monkeypatch)
    res = client.post('/api/public/block-from-photo', json={'image': image}, headers=HEADERS)
    assert res.status_code == 422 and not calls
    assert not db.exists() or turns(db) == 0


def test_rejects_huge_pictures(setup, monkeypatch):
    client, _ = setup
    calls = provider(monkeypatch)
    res = client.post('/api/public/block-from-photo', json={'image': photo((2400, 2000), 'PNG')}, headers=HEADERS)
    assert res.status_code == 422 and res.json()['detail']['code'] == 'bad_image' and not calls


@pytest.mark.parametrize('refused,code', [('person', 'refused_person'), ('logo', 'refused_logo'), ('unclear', 'refused_unclear'), ('whatever', 'refused_unclear')])
def test_person_and_logo_photos_are_refused_without_using_a_turn(setup, monkeypatch, refused, code):
    client, db = setup
    provider(monkeypatch, answer={'refused': refused})
    res = client.post('/api/public/block-from-photo', json={'image': photo()}, headers=HEADERS)
    assert res.status_code == 422 and res.json()['detail']['code'] == code
    assert turns(db) == 0


@pytest.mark.parametrize('broken', [
    {},
    {**good_answer(), 'palette': ['red']},
    {**good_answer(), 'palette': ['#000000'] * 9},
    {**good_answer(), 'rows': good_answer()['rows'][:15]},
    {**good_answer(), 'rows': ['.' * 15 + '9'] + good_answer()['rows'][1:]},
    {**good_answer(), 'rows': ['.' * 16] * 15 + ['0' * 11 + '.' * 5]},
    {**good_answer(), 'name': ' '},
    {**good_answer(), 'depth': 'x'},
])
def test_broken_model_answers_never_reach_the_web(setup, monkeypatch, broken):
    client, db = setup
    provider(monkeypatch, answer=broken)
    res = client.post('/api/public/block-from-photo', json={'image': photo()}, headers=HEADERS)
    assert res.status_code == 502 and res.json()['detail']['code'] == 'bad_model_answer'
    assert turns(db) == 0


def test_odd_thickness_falls_back_to_thin(setup, monkeypatch):
    client, _ = setup
    answer = good_answer()
    answer['depth'] = ['?' * 16] * 16
    provider(monkeypatch, answer=answer)
    block = client.post('/api/public/block-from-photo', json={'image': photo()}, headers=HEADERS).json()['block']
    assert block['size'] == [16, 16, 2]


def test_not_json_or_provider_down_gives_the_turn_back(setup, monkeypatch):
    client, db = setup
    provider(monkeypatch, raw='sorry')
    assert client.post('/api/public/block-from-photo', json={'image': photo()}, headers=HEADERS).status_code == 502
    provider(monkeypatch, fail=True)
    assert client.post('/api/public/block-from-photo', json={'image': photo()}, headers=HEADERS).status_code == 502
    assert turns(db) == 0


def test_three_a_day_per_person(setup, monkeypatch):
    client, db = setup
    provider(monkeypatch)
    left = [client.post('/api/public/block-from-photo', json={'image': photo()}, headers=HEADERS).json()['remainingToday'] for _ in range(3)]
    assert left == [2, 1, 0]
    res = client.post('/api/public/block-from-photo', json={'image': photo()}, headers=HEADERS)
    assert res.status_code == 429 and res.json()['detail']['code'] == 'daily_limit'
    assert turns(db) == 3
    assert client.get('/api/public/block-from-photo/quota', headers=HEADERS).json() == {'remainingToday': 0, 'dailyLimit': 3}
    other = {**HEADERS, 'X-Kride-User': '8'}
    assert client.get('/api/public/block-from-photo/quota', headers=other).json() == {'remainingToday': 3, 'dailyLimit': 3}
    assert client.post('/api/public/block-from-photo', json={'image': photo()}, headers=other).status_code == 200


def test_yesterdays_turns_do_not_count(setup, monkeypatch):
    client, db = setup
    provider(monkeypatch)
    for _ in range(3):
        client.post('/api/public/block-from-photo', json={'image': photo()}, headers=HEADERS)
    with sqlite3.connect(db) as con:
        con.execute("UPDATE block_photo_calls SET day='2000-01-01'")
    assert client.post('/api/public/block-from-photo', json={'image': photo()}, headers=HEADERS).json()['remainingToday'] == 2


def test_limit_can_be_changed_by_the_operator(setup, monkeypatch):
    client, _ = setup
    provider(monkeypatch)
    monkeypatch.setenv('BLOCK_PHOTO_DAILY_LIMIT', '1')
    assert client.post('/api/public/block-from-photo', json={'image': photo()}, headers=HEADERS).json()['remainingToday'] == 0
    assert client.post('/api/public/block-from-photo', json={'image': photo()}, headers=HEADERS).status_code == 429
    monkeypatch.setenv('BLOCK_PHOTO_DAILY_LIMIT', 'many')
    assert client.post('/api/public/block-from-photo', json={'image': photo()}, headers=HEADERS).status_code == 503


def test_shared_daily_money_cap_still_applies(setup, monkeypatch):
    client, db = setup
    calls = provider(monkeypatch)
    monkeypatch.setenv('ITINERARY_DAILY_USD', '0.000001')
    res = client.post('/api/public/block-from-photo', json={'image': photo()}, headers=HEADERS)
    assert res.status_code == 429 and res.json()['detail']['code'] == 'budget'
    assert not calls and turns(db) == 0


def test_usage_is_written_to_the_shared_ledger(setup, monkeypatch):
    client, db = setup
    provider(monkeypatch)
    client.post('/api/public/block-from-photo', json={'image': photo()}, headers=HEADERS)
    with sqlite3.connect(db) as con:
        assert con.execute('SELECT owner,input_tokens,output_tokens FROM reservations').fetchall() == [('7', 900, 300)]


def test_closed_until_configured_and_only_for_allowed_accounts(setup, monkeypatch):
    client, _ = setup
    calls = provider(monkeypatch)
    assert client.post('/api/public/block-from-photo', json={'image': photo()}).status_code == 401
    assert client.post('/api/public/block-from-photo', json={'image': photo()}, headers={**HEADERS, 'X-Kride-User': '99'}).status_code == 403
    assert client.get('/api/public/block-from-photo/quota').status_code == 401
    monkeypatch.delenv('KRIDE_BLOCK_VISION_MODEL')
    assert client.post('/api/public/block-from-photo', json={'image': photo()}, headers=HEADERS).status_code == 503
    assert client.get('/api/public/block-from-photo/quota', headers=HEADERS).status_code == 503
    assert not calls


def test_route_is_served_by_the_cpu_app_source():
    import pathlib
    source = pathlib.Path('src/api/cpu_app.py').read_text()
    assert 'from src.api.public_block import router as block_router' in source and 'app.include_router(block_router)' in source
