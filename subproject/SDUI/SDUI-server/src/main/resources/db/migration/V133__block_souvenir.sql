-- V133: 블록 기념품 2단계 — 받은 블록 기록 (ME docs/2026-12-05/kmovement-block-souvenir-next-steps).
-- 기존 표는 바꾸지 않는다. 받은 기록은 쌓이기만 하고(지우는 기능 없음), 계정을 지우면 함께 지워진다.
-- place_key 는 저장 장소·여행 기록과 같은 장소 번호(성지는 kride-media-번호, TourAPI 장소는 그 번호)다.
-- block_id 는 웹의 블록 모양 번호(lib/blocks)다. 서버는 모양을 모르고 번호만 보관한다.
-- collected_at 은 사용자가 받은 순간이다. 기기에서 먼저 받고 나중에 올릴 수 있어 서버 시각과 따로 둔다.
CREATE TABLE IF NOT EXISTS user_block_souvenir (
    souvenir_id BIGSERIAL PRIMARY KEY,
    user_sqno BIGINT NOT NULL REFERENCES users(user_sqno) ON DELETE CASCADE,
    place_key VARCHAR(120) NOT NULL,
    block_id VARCHAR(60) NOT NULL,
    title VARCHAR(200) NOT NULL,
    collected_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_user_block_souvenir UNIQUE (user_sqno, place_key)
);
CREATE INDEX IF NOT EXISTS idx_user_block_souvenir_user_time ON user_block_souvenir(user_sqno, collected_at);
