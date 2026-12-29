-- 그룹·출연작 장소를 아티스트에 이어 '확인 필요(PENDING)' 근거로 올린다. (2026-12-29)
-- 민아님 요청(2026-12-29): 개인→그룹, 그룹→개인으로 이어지는 장소도 리스트에 넣고,
--   뮤직비디오·방송·드라마/영화 촬영지를 먼저 넣을 것. 이어서 "네"(이 실행 파일 만들기 진행).
-- 새 장소는 만들지 않는다. 이미 있는 장소(tour_poi)와 작품(holy_content)에 아티스트만 잇는다.
-- 근거는 2023 공공데이터(data.go.kr 15111405) 기재뿐이며 공식 출처와 대조하지 않았다.
-- PENDING이라 추천 코스(verified_visit_catalog)에는 들어가지 않고 '확인 필요'로만 보인다.
-- 넣지 않은 것: 스튜디오에서 소개만 한 '놀라운 토요일' 맛집, 설명에 이름만 나온 다른 작품 장소.
-- 실행: psql -v ON_ERROR_STOP=1 -1 -f apply_artist_related_pending.sql   (단일 트랜잭션, 재실행 안전)
-- 되돌리기: 파일 맨 아래 주석.

-- slug: 아티스트, content: 작품·그룹 이름(holy_content.name), link: 어떻게 이어지는지,
-- named: 설명에 이 이름이 나오면 '본인'으로 적는다, only_named: true면 이름이 나온 장소만 올린다.
CREATE TEMP TABLE tmp_rel(slug text, content text, link text, named text, only_named boolean) ON COMMIT DROP;
INSERT INTO tmp_rel VALUES
  ('태연(Taeyeon)','소녀시대','그룹→개인','태연',false),
  ('지코(ZICO)','블락비','그룹→개인','지코',false),
  ('장원영','아이브','그룹→개인','장원영',false),
  ('장원영','아이즈원','그룹→개인','장원영',false),
  ('ive','아이즈원','개인→그룹','장원영|안유진',true),
  ('LE SSERAFIM','아이즈원','개인→그룹','김채원|사쿠라',true),
  ('차은우','아스트로','그룹→개인','차은우',false),
  ('차은우','여신강림','출연작','차은우',false),
  ('차은우','내 아이디는 강남미인','출연작','차은우',false),
  ('아이유(IU)','호텔 델루나','출연작','아이유',false),
  ('아이유(IU)','나의 아저씨','출연작','아이유',false),
  ('아이유(IU)','달의 연인 - 보보경심 려','출연작','아이유',false),
  ('아이유(IU)','보보경심 려','출연작','아이유',false),
  ('아이유(IU)','프로듀사','출연작','아이유',false),
  ('아이유(IU)','드림하이','출연작','아이유',false),
  ('유재석','런닝맨','출연작','유재석',false),
  ('유재석','무한도전','출연작','유재석',false),
  ('유재석','놀면뭐하니','출연작','유재석',false),
  ('유재석','유퀴즈온더블럭','출연작','유재석',false),
  ('유재석','식스센스','출연작','유재석',false),
  ('유재석','식스센스3','출연작','유재석',false);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM flyway_schema_history WHERE version='126' AND success) THEN
    RAISE EXCEPTION 'V126 is not applied';
  END IF;
  -- 아티스트와 작품 이름이 이 DB에서 하나씩만 찾아지는지 확인(다르면 중단).
  IF EXISTS (SELECT 1 FROM tmp_rel r WHERE (SELECT count(*) FROM artist a WHERE a.slug = r.slug AND a.approved_yn = 'Y') <> 1) THEN
    RAISE EXCEPTION 'an artist slug of tmp_rel is missing, hidden or duplicated';
  END IF;
  IF EXISTS (SELECT 1 FROM tmp_rel r WHERE (SELECT count(*) FROM holy_content c WHERE c.name = r.content) <> 1) THEN
    RAISE EXCEPTION 'a content name of tmp_rel is missing or duplicated';
  END IF;
END $$;

INSERT INTO holy_content_artist(content_sqno, artist_id, identity_basis)
SELECT c.content_sqno, a.artist_id, '2026-12-29 related group or work (' || r.link || '); no visit verification'
FROM tmp_rel r JOIN artist a ON a.slug = r.slug JOIN holy_content c ON c.name = r.content
ON CONFLICT DO NOTHING;

INSERT INTO artist_place_evidence (
  content_sqno, artist_id, poi_sqno,
  poi_name_snapshot, poi_address_snapshot, poi_lat_snapshot, poi_lon_snapshot,
  action, source_url, artist_evidence, place_evidence, action_evidence, locator, status)
SELECT DISTINCT ON (a.artist_id, p.poi_sqno)
  c.content_sqno, a.artist_id, p.poi_sqno,
  p.title, p.addr, p.map_y, p.map_x,
  CASE
    WHEN p.recommend_reason ~ '(뮤직비디오|뮤비|M/V|티저)' OR p.recommend_reason ~ '(^|[^A-Za-z])MV([^A-Za-z]|$)' THEN 'MV'
    WHEN p.recommend_reason ~ '(자켓|재킷|화보|컨셉포토|컨셉 포토)' THEN 'ALBUM_PHOTO'
    WHEN r.link <> '출연작' AND p.recommend_reason ~* '(인스타|SNS|트위터|twitter|위버스)' THEN 'SNS'
    ELSE 'CONTENT_VISIT'
  END,
  'https://www.data.go.kr/data/15111405/fileData.do',
  '[연결 2026-12-29] 2023 공공데이터 기재: ' || r.content || '. ' ||
    CASE WHEN p.recommend_reason ~ r.named THEN '설명에 ' || a.name_ko || ' 관련 이름이 나옴.'
         WHEN r.link = '출연작' THEN a.name_ko || ' 출연작의 촬영지. 이 장면에 본인이 나오는지는 확인하지 않았음.'
         ELSE r.link || ' 연결. ' || a.name_ko || ' 본인의 방문은 확인되지 않았음.' END ||
    ' 공식 채널·방송 원본과 대조하지 않았음.',
  '데이터셋의 장소명·주소를 그대로 사용. 현재 영업·상호 동일성 미확인.',
  COALESCE(NULLIF(trim(p.recommend_reason),''),'데이터셋 설명 없음'),
  'kcisa_media_2023 ' || p.content_id || COALESCE(' tmp_poi_id=' || (p.raw_json->>'tmp_poi_id'), ''),
  'PENDING'
FROM tmp_rel r
JOIN artist a ON a.slug = r.slug
JOIN holy_content c ON c.name = r.content
JOIN holy_content_poi hcp ON hcp.content_sqno = c.content_sqno
JOIN tour_poi p ON p.poi_sqno = hcp.poi_sqno
WHERE p.artist = r.content
  AND p.map_y IS NOT NULL AND p.map_x IS NOT NULL
  AND p.content_id IS NOT NULL
  AND NULLIF(trim(p.addr), '') IS NOT NULL
  AND p.review_status = 'APPROVED'
  AND (NOT r.only_named OR p.recommend_reason ~ r.named)
  AND NOT EXISTS (SELECT 1 FROM artist_place_evidence e WHERE e.poi_sqno = p.poi_sqno AND e.artist_id = a.artist_id)
ORDER BY a.artist_id, p.poi_sqno, c.content_sqno;

-- 결과 1: 이번에 올린 아티스트별 장소 수와 지역 수.
SELECT a.name_ko, count(*) AS places, count(DISTINCT p.area_code) AS regions
FROM artist_place_evidence e JOIN artist a USING (artist_id) JOIN tour_poi p USING (poi_sqno)
WHERE e.artist_evidence LIKE '[연결 2026-12-29]%'
GROUP BY 1 ORDER BY 2 DESC;
-- 결과 2: 전체 상태별 행 수.
SELECT status, count(*) FROM artist_place_evidence GROUP BY 1 ORDER BY 1;

-- 되돌리기(이번에 넣은 것만):
--   DELETE FROM artist_place_evidence WHERE status='PENDING' AND artist_evidence LIKE '[연결 2026-12-29]%';
--   DELETE FROM holy_content_artist h WHERE identity_basis LIKE '2026-12-29 related group or work%'
--     AND NOT EXISTS (SELECT 1 FROM artist_place_evidence e WHERE e.content_sqno=h.content_sqno AND e.artist_id=h.artist_id);
