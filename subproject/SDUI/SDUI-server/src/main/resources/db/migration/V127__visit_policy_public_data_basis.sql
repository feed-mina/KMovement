-- V127: 방문 정책에 공공데이터(확인 전) 영업시간을 넣을 수 있게 한다.
-- 요금은 공공데이터에 없으므로 NULL(모름)을 허용한다. VERIFIED 는 여전히 요금·근거가 모두 있어야 한다.
-- 운영에서 같은 문장을 먼저 손으로 실행해도 다시 돌 수 있게 모두 멱등으로 쓴다.

ALTER TABLE poi_visit_policy ALTER COLUMN cost_krw DROP NOT NULL;
ALTER TABLE poi_visit_policy ALTER COLUMN cost_source_url DROP NOT NULL;
ALTER TABLE poi_visit_policy ALTER COLUMN cost_evidence DROP NOT NULL;
ALTER TABLE poi_visit_policy ADD COLUMN IF NOT EXISTS data_basis VARCHAR(30) NOT NULL DEFAULT 'MANUAL';
ALTER TABLE poi_visit_policy ADD COLUMN IF NOT EXISTS hours_note TEXT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='poi_visit_policy_data_basis_chk') THEN
    ALTER TABLE poi_visit_policy ADD CONSTRAINT poi_visit_policy_data_basis_chk
      CHECK (data_basis IN ('MANUAL','PUBLIC_DATA_2022'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='poi_visit_policy_verified_cost_chk') THEN
    ALTER TABLE poi_visit_policy ADD CONSTRAINT poi_visit_policy_verified_cost_chk
      CHECK (status <> 'VERIFIED' OR (cost_krw IS NOT NULL AND cost_source_url IS NOT NULL AND cost_evidence IS NOT NULL));
  END IF;
END $$;

-- URBAN81(2026-11-12 입력) 행은 {"mon":["08:30","19:30"]} 모양이라 코스 판정기가 읽지 못했다.
-- 판정기 형식(0=월…6=일, 분 구간, []=휴무)으로 바꾼다. 원문: 평일 08:30~19:30, 주말 휴무.
UPDATE poi_visit_policy
SET weekly_hours='{"0":[[510,1170]],"1":[[510,1170]],"2":[[510,1170]],"3":[[510,1170]],"4":[[510,1170]],"5":[],"6":[]}'::jsonb
WHERE weekly_hours ? 'mon' AND hours_source_url='https://place.map.kakao.com/274201193';
