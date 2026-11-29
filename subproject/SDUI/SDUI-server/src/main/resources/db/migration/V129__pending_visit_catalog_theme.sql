-- V129: 코스 테마(성지순례·맛집투어·자연·힐링)를 고를 수 있게 확인 필요 장소에 종류·작품 정보를 붙인다.
-- placeType(HOLY=촬영지), subCategory(restaurant/cafe/playground/stay…, 공공데이터 원본), mediaTitle(작품명), sceneNote(장면 설명).
-- 표 내용은 바꾸지 않고 V128 뷰만 다시 만든다.
CREATE OR REPLACE VIEW pending_visit_catalog AS
SELECT p.poi_sqno,
 jsonb_build_object(
  'id','poi:'||p.poi_sqno, 'name',p.title, 'address',p.addr,
  'lat',p.map_y, 'lon',p.map_x, 'artist','', 'visibility','PUBLIC',
  'visitStatus','unverified',
  'placeType',p.content_type_id,
  'subCategory',NULLIF(p.raw_json->>'sub_category',''),
  'mediaTitle',NULLIF(trim(p.artist),''),
  'sceneNote',NULLIF(trim(p.recommend_reason),''),
  'sourceUrl',v.hours_source_url,
  'openingHours',jsonb_build_object('status','unverified','sourceUrl',v.hours_source_url,
    'weekly',v.weekly_hours,'dateOverrides',v.date_overrides,'note',v.hours_note,'dataBasis',v.data_basis),
  'cost',CASE WHEN v.cost_krw IS NULL THEN jsonb_build_object('status','unknown')
    ELSE jsonb_build_object('status','unverified','sourceUrl',v.cost_source_url,'amountKrw',v.cost_krw,
      'scope','per_person_visit','evidence',v.cost_evidence) END,
  'artistEvidence',COALESCE((
    SELECT jsonb_agg(jsonb_build_object('artistId',e.artist_id,'contentId',e.content_sqno,'poiId','poi:'||e.poi_sqno,
      'action',e.action,'sourceUrl',e.source_url,'artistEvidence',e.artist_evidence,'placeEvidence',e.place_evidence,
      'actionEvidence',e.action_evidence,'locator',e.locator,'status','verified','verifiedAt',e.verified_at,'reviewBy',e.review_by)
      ORDER BY e.evidence_id)
    FROM artist_place_evidence e JOIN artist a ON a.artist_id=e.artist_id AND a.approved_yn='Y'
    WHERE e.poi_sqno=p.poi_sqno AND e.poi_name_snapshot=p.title AND e.poi_address_snapshot=p.addr AND e.poi_lat_snapshot=p.map_y AND e.poi_lon_snapshot=p.map_x AND e.status='VERIFIED' AND e.verified_at<=now() AND e.review_by>now()
  ),'[]'::jsonb)
 ) AS payload
FROM tour_poi p JOIN poi_visit_policy v ON v.poi_sqno=p.poi_sqno
WHERE p.source IN ('CRAWL','TOURAPI','SEED') AND p.review_status='APPROVED' AND p.map_y IS NOT NULL AND p.map_x IS NOT NULL
 AND v.poi_name_snapshot=p.title AND v.poi_address_snapshot=p.addr AND v.poi_lat_snapshot=p.map_y AND v.poi_lon_snapshot=p.map_x
 AND v.status='PENDING';
