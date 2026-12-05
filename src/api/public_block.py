"""블록 기념품 4단계: 사진 한 장을 16칸 블록으로 바꾼다.

그림을 이해하는 모델이 '앞에서 본 16x16 색 칸 + 칸마다 두께'로 답하고, 이 파일이 그 답을
엄격히 검사해 웹의 블록 모양({size, palette, voxels})으로 바꾼다. 모델의 답은 믿지 않는다.

- 사진은 저장하지 않는다. 받은 즉시 다시 그려(위치 정보 등 부가 정보 제거) 모델에 한 번 보내고 버린다.
- 사람이 주인공인 사진, 로고 · 캐릭터 사진은 모델이 거절하게 한다(완전히 막지는 못한다).
- 한 사람이 하루(한국 시각)에 만들 수 있는 횟수는 BLOCK_PHOTO_DAILY_LIMIT(기본 3). 실패한 요청은 세지 않는다.
- 기존 AI 코스와 같은 문지기(ai_runtime)와 하루 비용 한도(itinerary_budget)를 그대로 쓴다.
"""
import asyncio
import base64
import binascii
import json
import logging
import os
import re
import sqlite3
import warnings
from datetime import datetime
from io import BytesIO
from pathlib import Path
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, Field

from src.api import ai_runtime
from src.api.itinerary_budget import record_usage, reserve_budget

log = logging.getLogger(__name__)
router = APIRouter()

GRID = 16
MAX_DEPTH = 8
MAX_COLORS = 8
MAX_IMAGE_BYTES = 600_000
MAX_IMAGE_PIXELS = 4_000_000
SEND_SIDE = 512
MAX_OUTPUT_TOKENS = 1500
# 사진 한 장이 쓰는 입력 토큰을 넉넉히 잡은 값(비용 한도 예약용).
IMAGE_TOKEN_RESERVE = 8000
COLOR = re.compile(r'^#[0-9a-fA-F]{6}$')
REFUSALS = {
    'person': '사람이 주인공인 사진은 블록으로 만들지 않아요. 건물 · 풍경 · 사물 사진을 올려 주세요.',
    'logo': '로고나 캐릭터가 주인공인 사진은 블록으로 만들지 않아요.',
    'unclear': '사진에서 무엇을 만들지 알아보지 못했어요. 대상이 크게 보이는 사진으로 다시 시도해 주세요.',
}

SYSTEM = f"""You turn one photo into a tiny voxel souvenir, described as a front view.
Reply with one JSON object only.

If the main subject is a person or a human face, reply {{"refused":"person"}}.
If the main subject is a brand logo, a trademark or a cartoon/mascot character, reply {{"refused":"logo"}}.
If there is no clear single subject, reply {{"refused":"unclear"}}.
Never draw people, faces, logos or text, even in the background.

Otherwise reply:
{{"name": "<what it is, in Korean, at most 12 characters>",
  "palette": ["#rrggbb", ...],            // 2 to {MAX_COLORS} colors taken from the photo
  "rows": ["<{GRID} chars>", ... {GRID} strings],   // top row first; '.' is empty, a digit is a palette index
  "depth": ["<{GRID} chars>", ... {GRID} strings]}}  // same grid; digit 1-{MAX_DEPTH} = thickness of that cell, '.' where empty

Rules: draw only the main subject (a building, landmark, object, food, plant or animal), centered, filling most of
the {GRID}x{GRID} grid and standing on the bottom row. Leave the background empty. Use bold simple shapes.
Thicker cells (larger depth) for the parts that stick out toward the viewer, thinner for edges and details."""


class PhotoBlockRequest(BaseModel):
    # base64(JPEG · PNG · WEBP). 웹이 긴 변 512칸으로 줄여 보낸다.
    image: str = Field(min_length=100, max_length=MAX_IMAGE_BYTES * 4 // 3 + 8)


def daily_limit() -> int:
    try:
        limit = int(os.environ.get('BLOCK_PHOTO_DAILY_LIMIT', '3'))
    except ValueError:
        raise RuntimeError('block_limit_unconfigured') from None
    if not 1 <= limit <= 50:
        raise RuntimeError('block_limit_unconfigured')
    return limit


def vision_model() -> str:
    model = os.environ.get('KRIDE_BLOCK_VISION_MODEL', '').strip()
    if not model or not os.environ.get('GROQ_API_KEY'):
        raise RuntimeError('model_unconfigured')
    return model


def _ledger():
    path = os.environ.get('ITINERARY_BUDGET_DB', '')
    if not path:
        raise RuntimeError('budget_storage_unconfigured')
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(path, timeout=5)
    db.execute('CREATE TABLE IF NOT EXISTS block_photo_calls(id INTEGER PRIMARY KEY, day TEXT, owner TEXT)')
    return db


def _today() -> str:
    return datetime.now(ZoneInfo('Asia/Seoul')).date().isoformat()


def take_turn(identity: str) -> tuple[int, int]:
    """오늘 횟수를 하나 쓴다. (기록 번호, 남은 횟수)를 돌려준다. 다 썼으면 block_limit_reached."""
    limit = daily_limit()
    db = _ledger()
    try:
        db.execute('BEGIN IMMEDIATE')
        used = db.execute('SELECT count(*) FROM block_photo_calls WHERE day=? AND owner=?', (_today(), identity)).fetchone()[0]
        if used >= limit:
            raise RuntimeError('block_limit_reached')
        row = db.execute('INSERT INTO block_photo_calls(day,owner) VALUES(?,?)', (_today(), identity)).lastrowid
        db.commit()
        return row, limit - used - 1
    finally:
        db.close()


def return_turn(row: int) -> None:
    """블록을 만들지 못한 요청은 횟수에서 뺀다."""
    db = _ledger()
    try:
        with db:
            db.execute('DELETE FROM block_photo_calls WHERE id=?', (row,))
    finally:
        db.close()


def remaining_turns(identity: str) -> int:
    db = _ledger()
    try:
        used = db.execute('SELECT count(*) FROM block_photo_calls WHERE day=? AND owner=?', (_today(), identity)).fetchone()[0]
    finally:
        db.close()
    return max(0, daily_limit() - used)


def prepare_image(encoded: str) -> str:
    """사진을 검사하고 긴 변 512칸 JPEG로 다시 그린다. 위치 등 부가 정보는 이때 사라진다."""
    from PIL import Image, ImageOps
    try:
        data = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError):
        raise ValueError('bad_image') from None
    if not data or len(data) > MAX_IMAGE_BYTES:
        raise ValueError('bad_image')
    try:
        with warnings.catch_warnings():
            warnings.simplefilter('error', Image.DecompressionBombWarning)
            image = Image.open(BytesIO(data))
            if image.format not in {'JPEG', 'PNG', 'WEBP'} or image.width * image.height > MAX_IMAGE_PIXELS:
                raise ValueError('bad_image')
            image.load()
            image = ImageOps.exif_transpose(image).convert('RGB')
    except ValueError:
        raise
    except Exception:
        raise ValueError('bad_image') from None
    image.thumbnail((SEND_SIDE, SEND_SIDE))
    out = BytesIO()
    image.save(out, format='JPEG', quality=85)
    return base64.b64encode(out.getvalue()).decode()


def build_block(answer) -> dict:
    """모델의 답을 검사해 웹의 블록 모양으로 바꾼다. 조금이라도 어긋나면 ValueError."""
    if not isinstance(answer, dict):
        raise ValueError('bad_answer')
    name, palette, rows, depth = answer.get('name'), answer.get('palette'), answer.get('rows'), answer.get('depth')
    if not isinstance(name, str) or not name.strip():
        raise ValueError('bad_answer')
    if not isinstance(palette, list) or not 1 <= len(palette) <= MAX_COLORS or not all(isinstance(c, str) and COLOR.match(c) for c in palette):
        raise ValueError('bad_answer')
    for grid in (rows, depth):
        if not isinstance(grid, list) or len(grid) != GRID or not all(isinstance(r, str) and len(r) == GRID for r in grid):
            raise ValueError('bad_answer')
    cells = []
    for top, (row, thick) in enumerate(zip(rows, depth)):
        for x, (color, t) in enumerate(zip(row, thick)):
            if color == '.':
                continue
            if not color.isascii() or not color.isdigit() or int(color) >= len(palette):
                raise ValueError('bad_answer')
            # 두께가 빠졌거나 범위를 벗어나면 얇게(2칸) 둔다. 색 칸은 엄격히, 두께는 너그럽게 본다.
            cells.append((x, GRID - 1 - top, int(color), int(t) if t.isascii() and t.isdigit() and 1 <= int(t) <= MAX_DEPTH else 2))
    # 너무 비었으면 알아볼 수 없는 블록이다.
    if len(cells) < 12:
        raise ValueError('bad_answer')
    deep = max(t for *_, t in cells)
    voxels = []
    for x, y, color, t in cells:
        start = (deep - t) // 2
        voxels.extend([x, y, z, color] for z in range(start, start + t))
    return {'id': 'photo', 'name': name.strip()[:20], 'size': [GRID, GRID, deep], 'palette': [c.lower() for c in palette], 'voxels': voxels}


def ask_model(identity: str, image_b64: str):
    """모델에 한 번 묻는다. (답, 사용량)을 돌려준다. 답을 못 받으면 ({}, None)."""
    from groq import APIError, Groq

    model = vision_model()
    reservation = reserve_budget(identity, len(SYSTEM.encode()) + IMAGE_TOKEN_RESERVE, MAX_OUTPUT_TOKENS)
    client = Groq(api_key=os.environ['GROQ_API_KEY'], timeout=60, max_retries=0)
    try:
        response = client.chat.completions.create(
            model=model,
            messages=[
                {'role': 'system', 'content': SYSTEM},
                {'role': 'user', 'content': [
                    {'type': 'text', 'text': 'Make the voxel souvenir for this photo.'},
                    {'type': 'image_url', 'image_url': {'url': 'data:image/jpeg;base64,' + image_b64}},
                ]},
            ],
            max_completion_tokens=MAX_OUTPUT_TOKENS, temperature=0, response_format={'type': 'json_object'},
        )
    except APIError as exc:
        log.warning('Block vision model unavailable (%s)', type(exc).__name__)
        return {}, None
    finally:
        client.close()
    # 사용량을 알려 주지 않은 호출은 넉넉히 잡아 둔 예약을 그대로 둔다.
    usage = record_usage(reservation, response.usage) if response.usage is not None else None
    try:
        return json.loads(response.choices[0].message.content), usage
    except (AttributeError, IndexError, TypeError, ValueError):
        return {}, usage


def make_block(identity: str, image_b64: str) -> dict:
    turn, remaining = take_turn(identity)
    done = False
    try:
        answer, _usage = ask_model(identity, image_b64)
        refused = answer.get('refused') if isinstance(answer, dict) else None
        if refused is not None:
            code = refused if refused in REFUSALS else 'unclear'
            raise HTTPException(422, {'code': 'refused_' + code, 'message': REFUSALS[code]})
        try:
            block = build_block(answer)
        except ValueError:
            raise HTTPException(502, {'code': 'bad_model_answer', 'message': '블록을 만들지 못했어요. 다시 시도해 주세요. (횟수는 줄지 않았어요)'}) from None
        done = True
        return {'block': block, 'remainingToday': remaining, 'dailyLimit': daily_limit()}
    finally:
        if not done:
            return_turn(turn)


@router.post('/api/public/block-from-photo')
async def block_from_photo(req: PhotoBlockRequest, x_kride_token: str = Header(default=''), x_kride_user: str = Header(default='')):
    ai_runtime.authenticate(x_kride_token, x_kride_user)
    try:
        image = prepare_image(req.image)
    except ValueError:
        raise HTTPException(422, {'code': 'bad_image', 'message': 'JPEG · PNG · WEBP 사진만 쓸 수 있어요.'}) from None
    await ai_runtime.acquire_slot()
    task = asyncio.create_task(asyncio.to_thread(make_block, x_kride_user, image))
    task.add_done_callback(lambda finished: (ai_runtime.slots.release(), finished.exception() if not finished.cancelled() else None))
    try:
        # 연결이 끊겨도 일하는 동안에는 자리를 돌려주지 않는다.
        return await asyncio.wait_for(asyncio.shield(task), timeout=75)
    except asyncio.TimeoutError:
        raise HTTPException(504, {'code': 'timeout', 'message': '시간이 초과됐어요. 다시 시도해 주세요.'})
    except HTTPException:
        raise
    except RuntimeError as e:
        code = str(e)
        if code == 'block_limit_reached':
            raise HTTPException(429, {'code': 'daily_limit', 'message': f'오늘 만들 수 있는 횟수({daily_limit()}번)를 모두 썼어요. 내일 다시 만들 수 있어요.'})
        if code == 'budget_exhausted':
            raise HTTPException(429, {'code': 'budget', 'message': '오늘 AI 사용 한도에 도달했어요. 내일 다시 시도해 주세요.'})
        raise HTTPException(503, {'code': 'not_ready', 'message': '사진 블록 기능을 준비 중이에요.'})
    except Exception:
        raise HTTPException(502, {'code': 'failed', 'message': '블록을 만들지 못했어요. 다시 시도해 주세요.'})


@router.get('/api/public/block-from-photo/quota')
async def block_quota(x_kride_token: str = Header(default=''), x_kride_user: str = Header(default='')):
    ai_runtime.authenticate(x_kride_token, x_kride_user)
    try:
        vision_model()
        return {'remainingToday': remaining_turns(x_kride_user), 'dailyLimit': daily_limit()}
    except RuntimeError:
        raise HTTPException(503, {'code': 'not_ready', 'message': '사진 블록 기능을 준비 중이에요.'})
