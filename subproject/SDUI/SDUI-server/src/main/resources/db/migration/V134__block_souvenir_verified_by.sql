-- V134: 블록 기념품 3단계 — 블록을 무엇으로 확인하고 받았는지 남긴다.
-- LOCATION    = 성지 반경(150m) 안에서 기기 위치로 확인하고 받음
-- VISIT_CHECK = 위치를 쓸 수 없어 여행 기록의 방문 체크로 받음(화면에 '위치 확인 안 됨'으로 표시)
-- 3단계 전에 받은 블록은 모두 방문 체크로 받았으므로 기본값이 VISIT_CHECK 다.
-- 좌표는 저장하지 않는다. 거리 계산은 사용자의 기기 안에서만 한다.
ALTER TABLE user_block_souvenir
    ADD COLUMN IF NOT EXISTS verified_by VARCHAR(20) NOT NULL DEFAULT 'VISIT_CHECK'
    CONSTRAINT chk_user_block_souvenir_verified_by CHECK (verified_by IN ('LOCATION', 'VISIT_CHECK'));
