-- V131: 여행 운영·광고 (ME docs/2026-11-30/kmovement-travel-ops-ads 1~6단계)
-- ① 저장 장소(계정 저장) ② 광고 칸 확장 ③ 예약 이동 기록 ④ 쿠폰·샘플 ⑤ 여행 기록.
-- 기존 행은 바꾸지 않는다. 새 칸은 모두 비워도 되게(NULL·기본값) 두어 기존 파트너 신청 흐름이 그대로 돈다.

-- ① 저장 장소. 탐색 카드의 contentId 는 TourAPI 번호(tour_poi 에 없는 맛집 포함)와 성지 번호가 섞여 있어
--    saved_item(item_ref BIGINT, tour_poi 번호 전제) 대신 이름·좌표를 함께 담는 표를 따로 둔다.
--    코스 순서를 정하려면 좌표가 필요하고, TourAPI 장소는 우리 DB 에 좌표가 없기 때문이다.
CREATE TABLE IF NOT EXISTS user_saved_place (
    saved_place_id BIGSERIAL PRIMARY KEY,
    user_sqno BIGINT NOT NULL REFERENCES users(user_sqno) ON DELETE CASCADE,
    place_key VARCHAR(120) NOT NULL,
    title VARCHAR(200) NOT NULL,
    addr VARCHAR(300),
    lat DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -90 AND 90),
    lng DOUBLE PRECISION NOT NULL CHECK (lng BETWEEN -180 AND 180),
    area_code VARCHAR(10),
    content_type_id VARCHAR(20),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_user_saved_place UNIQUE (user_sqno, place_key)
);
CREATE INDEX IF NOT EXISTS idx_user_saved_place_user_time ON user_saved_place(user_sqno, created_at);

-- ② 광고 칸 확장. 관리자가 직접 등록하는 광고는 파트너 계정이 없을 수 있어 partner_id 를 비울 수 있게 하고
--    광고주 이름(advertiser_name)을 둔다. 지운 광고는 deleted_at 으로 숨긴다(노출 기록 보존).
ALTER TABLE b2b_exposure_slot ALTER COLUMN partner_id DROP NOT NULL;
ALTER TABLE b2b_exposure_slot
    ADD COLUMN IF NOT EXISTS ad_type VARCHAR(20),
    ADD COLUMN IF NOT EXISTS placement VARCHAR(40),
    ADD COLUMN IF NOT EXISTS image_url VARCHAR(500),
    ADD COLUMN IF NOT EXISTS body VARCHAR(300),
    ADD COLUMN IF NOT EXISTS cta VARCHAR(40),
    ADD COLUMN IF NOT EXISTS advertiser_name VARCHAR(120),
    ADD COLUMN IF NOT EXISTS priority INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP;
ALTER TABLE b2b_exposure_slot DROP CONSTRAINT IF EXISTS ck_b2b_slot_ad_type;
ALTER TABLE b2b_exposure_slot ADD CONSTRAINT ck_b2b_slot_ad_type
    CHECK (ad_type IS NULL OR ad_type IN ('COURSE', 'BANNER', 'POPUP'));
ALTER TABLE b2b_exposure_slot DROP CONSTRAINT IF EXISTS ck_b2b_slot_placement;
ALTER TABLE b2b_exposure_slot ADD CONSTRAINT ck_b2b_slot_placement
    CHECK (placement IS NULL OR placement IN ('MAIN_TOP_BANNER', 'MAIN_POPUP', 'EXPLORE_LIST', 'POI_DETAIL_BOTTOM', 'COURSE_NEAR'));
ALTER TABLE b2b_exposure_slot DROP CONSTRAINT IF EXISTS ck_b2b_slot_owner;
ALTER TABLE b2b_exposure_slot ADD CONSTRAINT ck_b2b_slot_owner
    CHECK (partner_id IS NOT NULL OR advertiser_name IS NOT NULL);
CREATE INDEX IF NOT EXISTS idx_b2b_slot_live_placement
    ON b2b_exposure_slot(placement, priority DESC) WHERE status = 'ACTIVE' AND deleted_at IS NULL;

-- ③ 예약 이동 기록. 제휴 전 일반 링크도 세야 해서 광고 칸(slot_id)은 비울 수 있다.
CREATE TABLE IF NOT EXISTS booking_click (
    click_id BIGSERIAL PRIMARY KEY,
    place_key VARCHAR(120) NOT NULL,
    category VARCHAR(20) NOT NULL CHECK (category IN ('STAY', 'TOUR', 'TRANSPORT')),
    source VARCHAR(40) NOT NULL,
    slot_id BIGINT REFERENCES b2b_exposure_slot(slot_id),
    user_sqno BIGINT REFERENCES users(user_sqno) ON DELETE SET NULL,
    session_key VARCHAR(100),
    occurred_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    converted_at TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_booking_click_time ON booking_click(occurred_at);
CREATE INDEX IF NOT EXISTS idx_booking_click_slot ON booking_click(slot_id) WHERE slot_id IS NOT NULL;

-- ④ 쿠폰·샘플. 남은 수량은 "남은 수량 > 0 일 때만 1 빼기" 한 문장으로 줄인다(서비스 코드).
CREATE TABLE IF NOT EXISTS promotion (
    promotion_id BIGSERIAL PRIMARY KEY,
    kind VARCHAR(10) NOT NULL CHECK (kind IN ('COUPON', 'SAMPLE')),
    title VARCHAR(120) NOT NULL,
    partner_name VARCHAR(120) NOT NULL,
    benefit VARCHAR(40) NOT NULL,
    how_to_use VARCHAR(300) NOT NULL DEFAULT '',
    starts_at DATE NOT NULL,
    ends_at DATE NOT NULL,
    total_qty INTEGER NOT NULL CHECK (total_qty > 0),
    remaining_qty INTEGER NOT NULL CHECK (remaining_qty >= 0),
    status VARCHAR(10) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'PAUSED')),
    created_by BIGINT REFERENCES users(user_sqno),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP,
    CONSTRAINT ck_promotion_period CHECK (starts_at <= ends_at),
    CONSTRAINT ck_promotion_qty CHECK (remaining_qty <= total_qty)
);

CREATE TABLE IF NOT EXISTS promotion_claim (
    claim_id BIGSERIAL PRIMARY KEY,
    promotion_id BIGINT NOT NULL REFERENCES promotion(promotion_id),
    user_sqno BIGINT NOT NULL REFERENCES users(user_sqno) ON DELETE CASCADE,
    status VARCHAR(12) NOT NULL CHECK (status IN ('ISSUED', 'USED', 'REQUESTED', 'APPROVED', 'SHIPPED', 'REJECTED')),
    claimed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    processed_by BIGINT REFERENCES users(user_sqno),
    processed_at TIMESTAMP,
    CONSTRAINT uk_promotion_claim_user UNIQUE (promotion_id, user_sqno)
);
CREATE INDEX IF NOT EXISTS idx_promotion_claim_status ON promotion_claim(status, claimed_at);

-- ⑤ 여행 기록. REPLACED·replaced_by 가 쌓이면 7단계 "선택 비율"의 재료가 된다(장소 단위 숫자로만 보여 줄 것).
CREATE TABLE IF NOT EXISTS trip (
    trip_id BIGSERIAL PRIMARY KEY,
    user_sqno BIGINT NOT NULL REFERENCES users(user_sqno) ON DELETE CASCADE,
    title VARCHAR(120) NOT NULL,
    travel_date DATE NOT NULL,
    source VARCHAR(20) NOT NULL DEFAULT 'saved' CHECK (source IN ('saved', 'route')),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_trip_user_date ON trip(user_sqno, travel_date DESC);

CREATE TABLE IF NOT EXISTS trip_stop (
    stop_id BIGSERIAL PRIMARY KEY,
    trip_id BIGINT NOT NULL REFERENCES trip(trip_id) ON DELETE CASCADE,
    order_no INTEGER NOT NULL,
    place_key VARCHAR(120) NOT NULL,
    title VARCHAR(200) NOT NULL,
    addr VARCHAR(300),
    lat DOUBLE PRECISION NOT NULL,
    lng DOUBLE PRECISION NOT NULL,
    area_code VARCHAR(10),
    status VARCHAR(10) NOT NULL DEFAULT 'PLANNED' CHECK (status IN ('PLANNED', 'VISITED', 'SKIPPED', 'REPLACED')),
    memo VARCHAR(200),
    replaced_by VARCHAR(200),
    reason VARCHAR(10) CHECK (reason IS NULL OR reason IN ('rain', 'waiting', 'closed', 'other')),
    planned_time VARCHAR(5),
    CONSTRAINT uk_trip_stop_order UNIQUE (trip_id, order_no)
);
