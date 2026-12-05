-- V136: 마인크래프트 연결 M2 — KRIDE 계정과 게임 계정을 잇는 표 (ME docs/2026-12-05/kmovement-block-souvenir-handover).
-- 기존 표는 바꾸지 않는다. 한 계정에 한 줄이다.
-- link_code 는 웹에서 받은 일회용 연결 코드다. 게임 서버가 이 코드로 확인하면 지워진다. code_expires_at 이 지나면 쓸 수 없다.
-- player_uuid 는 게임 계정의 고유 번호(마인크래프트 UUID)다. 한 게임 계정은 KRIDE 계정 하나에만 이어진다.
-- 게임 서버에는 이 표의 계정 번호를 알려 주지 않는다. 이어진 사람의 블록 목록만 준다(MinecraftLinkService).
CREATE TABLE IF NOT EXISTS user_minecraft_link (
    user_sqno BIGINT PRIMARY KEY REFERENCES users(user_sqno) ON DELETE CASCADE,
    link_code VARCHAR(12),
    code_expires_at TIMESTAMPTZ,
    player_uuid VARCHAR(36),
    player_name VARCHAR(16),
    linked_at TIMESTAMPTZ,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_user_minecraft_link_code UNIQUE (link_code),
    CONSTRAINT uk_user_minecraft_link_player UNIQUE (player_uuid)
);
