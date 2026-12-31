-- V139: 아티스트 4명(감스트·혜안·숏박스·딩고뮤직)을 명단에서 지운다.
-- 민아님 결정(2026-12-31): 갈 수 있는 성지가 거의 없는 채널이라 DB에서 아예 뺀다. 감스트 이벤트 2개도 같이 지운다.
-- V104가 넣은 행이라 운영 DB만 손으로 지우면 새로 만드는 DB에 다시 생긴다. 그래서 설치 파일로 지운다(V109와 같은 방식).
-- artist 를 가리키는 외래 키(event, artist_follow, product_candidate, holy_content_artist)는 모두 '딸린 행이 있으면 거부'라
-- 딸린 행부터 지운다. saved_item 은 외래 키가 없어 번호만 남으므로 같이 지운다.
-- kpop_moderation_audit 는 기록이라 남긴다. 번호는 DB마다 다를 수 있어 slug 로 찾는다. 다시 실행해도 안전하다.

CREATE TEMP TABLE tmp_removed_artist ON COMMIT DROP AS
SELECT artist_id FROM artist WHERE slug IN ('감스트', '혜안', '숏박스', '딩고뮤직');

CREATE TEMP TABLE tmp_removed_event ON COMMIT DROP AS
SELECT event_id FROM event WHERE artist_id IN (SELECT artist_id FROM tmp_removed_artist);

CREATE TEMP TABLE tmp_removed_product ON COMMIT DROP AS
SELECT product_candidate_id FROM product_candidate
WHERE artist_id IN (SELECT artist_id FROM tmp_removed_artist)
   OR event_id IN (SELECT event_id FROM tmp_removed_event);

DELETE FROM saved_item WHERE item_type = 'ARTIST' AND item_ref IN (SELECT artist_id FROM tmp_removed_artist);
DELETE FROM saved_item WHERE item_type = 'EVENT' AND item_ref IN (SELECT event_id FROM tmp_removed_event);
DELETE FROM saved_item WHERE item_type = 'PRODUCT_CANDIDATE' AND item_ref IN (SELECT product_candidate_id FROM tmp_removed_product);

DELETE FROM kpop_analysis_candidate WHERE product_candidate_id IN (SELECT product_candidate_id FROM tmp_removed_product);
DELETE FROM product_candidate WHERE product_candidate_id IN (SELECT product_candidate_id FROM tmp_removed_product);
DELETE FROM event_bookmark WHERE event_id IN (SELECT event_id FROM tmp_removed_event);
DELETE FROM event WHERE event_id IN (SELECT event_id FROM tmp_removed_event);

DELETE FROM artist_follow WHERE artist_id IN (SELECT artist_id FROM tmp_removed_artist);
DELETE FROM artist_place_evidence WHERE artist_id IN (SELECT artist_id FROM tmp_removed_artist);
DELETE FROM holy_content_artist WHERE artist_id IN (SELECT artist_id FROM tmp_removed_artist);

DELETE FROM artist WHERE artist_id IN (SELECT artist_id FROM tmp_removed_artist);
