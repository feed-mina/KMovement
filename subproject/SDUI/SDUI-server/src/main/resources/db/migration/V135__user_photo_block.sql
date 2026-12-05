-- V135: 사진으로 만든 블록을 계정에 보관한다 (마인크래프트 연결 M1 · ME docs/2026-12-05/kmovement-block-souvenir-handover).
-- 기존 표는 바꾸지 않는다. 지금까지 사진 블록은 만든 기기(브라우저)에만 있었다.
-- client_id 는 웹이 블록을 만들 때 붙인 번호(photo-...)다. 같은 블록을 여러 번 올려도 한 줄만 남는다.
-- model_json 은 블록 모양 {"size":[x,y,z],"palette":["#rrggbb"],"voxels":[[x,y,z,색 번호]]} 이다. 서버가 검사한 뒤 다시 적은 값만 들어간다.
-- 받은 블록(user_block_souvenir)과 달리 사용자가 지울 수 있고, 계정당 개수 한도를 넘으면 오래된 것부터 지운다(PhotoBlockService).
CREATE TABLE IF NOT EXISTS user_photo_block (
    photo_block_id BIGSERIAL PRIMARY KEY,
    user_sqno BIGINT NOT NULL REFERENCES users(user_sqno) ON DELETE CASCADE,
    client_id VARCHAR(60) NOT NULL,
    name VARCHAR(40) NOT NULL,
    model_json TEXT NOT NULL,
    made_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_user_photo_block UNIQUE (user_sqno, client_id)
);
CREATE INDEX IF NOT EXISTS idx_user_photo_block_user_time ON user_photo_block(user_sqno, made_at);
