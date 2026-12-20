-- 코스 서버(src/api/public_itinerary.py)는 지역 한 곳만 받는다.
-- INTRO3 안내가 "최대 2곳"이라 두 곳을 고르면 "여행 조건을 확인해 주세요"가 떴다.
UPDATE ui_metadata
SET label_text = '한 곳을 골라 주세요'
WHERE screen_id = 'KRIDE_INTRO3'
  AND component_id = 'intro3_sub'
  AND label_text = '최대 2곳까지 선택할 수 있어요';
